import { Router } from 'express';
import { v4 as uuidv4 } from 'uuid';
import { z } from 'zod';
import { evaluateFairShareAllocations } from '../agents/fairShare.js';
import { orchestrateWorkflow } from '../agents/reliefMindOrchestrator.js';
import { getDb, runInTransaction, writeAuditLog } from '../db/database.js';
import { SUPPLY_CATEGORIES } from '../db/seed.js';
import { maskContactValue, requireAuth } from '../middleware/auth.js';

export const syncRouter = Router();

const offlineQueueItemSchema = z.object({
  clientQueueId: z.string().min(1),
  type: z.enum(['relief_request', 'driver_status']),
  createdAtOffline: z.string(),
  payload: z.record(z.unknown()),
});

syncRouter.post('/offline-queue', requireAuth, (req, res) => {
  const schema = z.object({
    items: z.array(offlineQueueItemSchema).min(1),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid offline sync queue', details: parsed.error.flatten() });
    return;
  }

  const db = getDb();
  const synced: Array<{ clientQueueId: string; status: 'synced' | 'conflict'; message: string; entityId?: string }> = [];

  for (const item of parsed.data.items) {
    if (item.type === 'relief_request') {
      const p = item.payload as {
        regionId?: string;
        requesterName?: string;
        locationLabel?: string;
        affectedPeople?: number;
        urgency?: string;
        category?: string;
        requestedQty?: number;
        preferredLanguage?: string;
      };

      const region = db
        .prepare(`SELECT id, incident_id, center_lat, center_lng FROM affected_regions WHERE id = ?`)
        .get(p.regionId ?? '') as { id: string; incident_id: string; center_lat: number; center_lng: number } | undefined;

      if (!region) {
        synced.push({
          clientQueueId: item.clientQueueId,
          status: 'conflict',
          message: 'Target region no longer exists; manual reconciliation needed.',
        });
        continue;
      }

      // Duplicate draft detection within same location + requester
      const dup = db
        .prepare(`SELECT id, request_code FROM relief_requests WHERE requester_name = ? AND location_label = ? AND is_offline_draft = 1`)
        .get(p.requesterName ?? 'Offline Reporter', p.locationLabel ?? 'Offline Sector') as
        | { id: string; request_code: string }
        | undefined;

      if (dup) {
        synced.push({
          clientQueueId: item.clientQueueId,
          status: 'conflict',
          message: `Conflict detected: Offline draft already synced as ${dup.request_code}.`,
          entityId: dup.id,
        });
        continue;
      }

      const reqId = uuidv4();
      const reqCode = `REQ-OFF-${Math.floor(100 + Math.random() * 899)}`;
      const cat = p.category ?? 'drinking_water';
      const catMeta = SUPPLY_CATEGORIES.find((c) => c.category === cat);

      runInTransaction((tx) => {
        tx.prepare(`
          INSERT INTO relief_requests (id, request_code, incident_id, region_id, requester_profile_id, requester_name, contact_phone_masked, location_label, lat, lng, affected_people, urgency, status, preferred_language, notes, is_offline_draft, is_demo, submitted_at)
          VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'pending', ?, ?, 1, ?, ?)
        `).run(
          reqId,
          reqCode,
          region.incident_id,
          region.id,
          req.user!.id,
          p.requesterName ?? req.user!.fullName,
          maskContactValue('+91-90000-00000'),
          p.locationLabel ?? 'Offline Field Location',
          region.center_lat,
          region.center_lng,
          Math.max(1, Number(p.affectedPeople ?? 50)),
          ['low', 'moderate', 'high', 'critical'].includes(String(p.urgency)) ? String(p.urgency) : 'high',
          ['en', 'te', 'hi'].includes(String(p.preferredLanguage)) ? String(p.preferredLanguage) : 'en',
          `Synced from OfflineFirst queue (created offline at ${item.createdAtOffline})`,
          req.user!.isDemo ? 1 : 0,
          item.createdAtOffline
        );

        tx.prepare(`
          INSERT INTO relief_request_items (id, request_id, category, item_name, unit, requested_qty)
          VALUES (?, ?, ?, ?, ?, ?)
        `).run(uuidv4(), reqId, cat, catMeta?.itemName ?? cat, catMeta?.unit ?? 'units', Math.max(1, Number(p.requestedQty ?? 50)));
      });

      const scored = evaluateFairShareAllocations().find((s) => s.requestId === reqId);
      if (scored) {
        db.prepare(`UPDATE relief_requests SET priority_score = ?, priority_explanation = ?, status = 'triaged' WHERE id = ?`).run(
          scored.fairshareScore,
          scored.explanation,
          reqId
        );
      }

      orchestrateWorkflow({
        triggerType: 'WORKFLOW_B_RELIEF_REQUEST',
        payload: { requestId: reqId, requestCode: reqCode, offlineSynced: true },
        actorId: req.user!.id,
        actorRole: req.user!.role,
      });

      synced.push({
        clientQueueId: item.clientQueueId,
        status: 'synced',
        message: `Synced offline request as ${reqCode}`,
        entityId: reqId,
      });
    } else {
      const p = item.payload as { deliveryId?: string; status?: string; notes?: string };
      if (!p.deliveryId) {
        synced.push({ clientQueueId: item.clientQueueId, status: 'conflict', message: 'Missing deliveryId in offline record' });
        continue;
      }
      const del = db.prepare(`SELECT status FROM deliveries WHERE id = ?`).get(p.deliveryId) as { status: string } | undefined;
      if (!del || del.status === 'delivered') {
        synced.push({
          clientQueueId: item.clientQueueId,
          status: 'conflict',
          message: 'Delivery already finalized on server; offline status skipped to protect integrity.',
        });
        continue;
      }
      db.prepare(`
        INSERT INTO delivery_events (id, delivery_id, stage, description, actor_profile_id)
        VALUES (?, ?, 'offline_sync_update', ?, ?)
      `).run(uuidv4(), p.deliveryId, p.notes ?? `Offline status note (${p.status ?? 'update'})`, req.user!.id);
      synced.push({ clientQueueId: item.clientQueueId, status: 'synced', message: 'Offline delivery update appended' });
    }
  }

  writeAuditLog({
    actorProfileId: req.user!.id,
    actorRole: req.user!.role,
    action: 'OFFLINE_QUEUE_SYNCHRONIZED',
    entityType: 'sync_batch',
    entityId: uuidv4(),
    details: { count: synced.length, synced },
  });

  res.json({ syncedAt: new Date().toISOString(), results: synced });
});
