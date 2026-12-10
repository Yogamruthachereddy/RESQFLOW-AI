import { Router } from 'express';
import { v4 as uuidv4 } from 'uuid';
import { z } from 'zod';
import { evaluateFairShareAllocations } from '../agents/fairShare.js';
import { orchestrateWorkflow } from '../agents/reliefMindOrchestrator.js';
import { getDb, runInTransaction, writeAuditLog } from '../db/database.js';
import { SUPPLY_CATEGORIES } from '../db/seed.js';
import { translateSummary } from '../integrations/notificationAdapter.js';
import { maskContactValue, optionalAuth, requireAuth } from '../middleware/auth.js';

export const requestsRouter = Router();

requestsRouter.get('/', optionalAuth, (req, res) => {
  const db = getDb();
  const role = req.user?.role;
  const userId = req.user?.id;
  const { regionId, urgency, status, category } = req.query;

  const isDemoSession = req.user ? req.user.isDemo : true;
  let sql = `
    SELECT rr.*, ar.name AS region_name, ar.zone_code, ar.underserved_flag, ar.prior_assistance_count
    FROM relief_requests rr
    JOIN affected_regions ar ON ar.id = rr.region_id
    WHERE 1=1
  `;
  const params: string[] = [];

  if (isDemoSession) {
    // Demo sessions can NEVER read real production requests
    sql += ` AND rr.is_demo = 1`;
  } else if (role === 'public_requester' && userId) {
    sql += ` AND rr.is_demo = 0 AND rr.requester_profile_id = ?`;
    params.push(userId);
  } else {
    // Real operational staff see production requests (is_demo = 0)
    sql += ` AND rr.is_demo = 0`;
  }

  if (typeof regionId === 'string' && regionId !== 'all') {
    sql += ` AND rr.region_id = ?`;
    params.push(regionId);
  }
  if (typeof urgency === 'string' && urgency !== 'all') {
    sql += ` AND rr.urgency = ?`;
    params.push(urgency);
  }
  if (typeof status === 'string' && status !== 'all') {
    sql += ` AND rr.status = ?`;
    params.push(status);
  }

  sql += ` ORDER BY rr.priority_score DESC, rr.submitted_at ASC`;
  const rows = db.prepare(sql).all(...params) as Array<Record<string, unknown>>;

  const itemsStmt = db.prepare(`SELECT * FROM relief_request_items WHERE request_id = ?`);
  const canSeePrivateContact = role === 'emergency_admin' || role === 'relief_coordinator';

  let enriched = rows.map((r) => {
    const items = itemsStmt.all(r.id as string) as Array<Record<string, unknown>>;
    const isOwner = userId && r.requester_profile_id === userId;
    const waitHours = Number(((Date.now() - new Date(String(r.submitted_at)).getTime()) / 3600000).toFixed(1));
    return {
      ...r,
      contact_phone_masked: canSeePrivateContact || isOwner ? r.contact_phone_masked : 'Restricted',
      contact_email_masked: canSeePrivateContact || isOwner ? r.contact_email_masked : 'Restricted',
      waitHours,
      items,
      translatedSummary:
        r.preferred_language && r.preferred_language !== 'en'
          ? translateSummary(String(r.priority_explanation ?? r.notes ?? ''), r.preferred_language as 'te' | 'hi')
          : null,
    };
  });

  if (typeof category === 'string' && category !== 'all') {
    enriched = enriched.filter((r) => r.items.some((it) => it.category === category));
  }

  res.json({ requests: enriched });
});

const createRequestSchema = z.object({
  regionId: z.string().uuid(),
  requesterName: z.string().min(2),
  contactPhone: z.string().optional(),
  contactEmail: z.string().email().optional().or(z.literal('')),
  locationLabel: z.string().min(2),
  lat: z.number().min(-90).max(90).optional(),
  lng: z.number().min(-180).max(180).optional(),
  affectedPeople: z.number().int().min(1).max(200000),
  urgency: z.enum(['low', 'moderate', 'high', 'critical']),
  preferredLanguage: z.enum(['en', 'te', 'hi']).default('en'),
  notes: z.string().optional(),
  isOfflineDraft: z.boolean().optional(),
  items: z
    .array(
      z.object({
        category: z.string().min(2),
        requestedQty: z.number().int().min(1).max(50000),
      })
    )
    .min(1),
});

requestsRouter.post('/', requireAuth, (req, res) => {
  const parsed = createRequestSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid relief request data', details: parsed.error.flatten() });
    return;
  }

  const db = getDb();
  const region = db
    .prepare(`SELECT id, incident_id, name, center_lat, center_lng, underserved_flag FROM affected_regions WHERE id = ?`)
    .get(parsed.data.regionId) as
    | { id: string; incident_id: string; name: string; center_lat: number; center_lng: number; underserved_flag: number }
    | undefined;

  if (!region) {
    res.status(404).json({ error: 'Selected disaster region not found' });
    return;
  }

  const requestId = uuidv4();
  const requestCode = `REQ-BH-${Math.floor(200 + Math.random() * 799)}`;

  runInTransaction((tx) => {
    tx.prepare(`
      INSERT INTO relief_requests (
        id, request_code, incident_id, region_id, requester_profile_id, organisation_id,
        requester_name, contact_phone_masked, contact_email_masked, location_label,
        lat, lng, affected_people, urgency, status, preferred_language, notes,
        priority_score, priority_explanation, is_offline_draft, is_demo
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'pending', ?, ?, 0, 'Queued for FairShare scoring', ?, ?)
    `).run(
      requestId,
      requestCode,
      region.incident_id,
      region.id,
      req.user?.id ?? null,
      req.user?.organisationIds[0] ?? null,
      parsed.data.requesterName,
      maskContactValue(parsed.data.contactPhone),
      maskContactValue(parsed.data.contactEmail),
      parsed.data.locationLabel,
      parsed.data.lat ?? region.center_lat,
      parsed.data.lng ?? region.center_lng,
      parsed.data.affectedPeople,
      parsed.data.urgency,
      parsed.data.preferredLanguage,
      parsed.data.notes ?? null,
      parsed.data.isOfflineDraft ? 1 : 0,
      req.user?.isDemo ? 1 : 0
    );

    const insertItem = tx.prepare(`
      INSERT INTO relief_request_items (id, request_id, category, item_name, unit, requested_qty)
      VALUES (?, ?, ?, ?, ?, ?)
    `);
    for (const item of parsed.data.items) {
      const catMeta = SUPPLY_CATEGORIES.find((c) => c.category === item.category);
      insertItem.run(
        uuidv4(),
        requestId,
        item.category,
        catMeta?.itemName ?? item.category,
        catMeta?.unit ?? 'units',
        item.requestedQty
      );
    }
  });

  // Compute FairShare score & persist explanation on request
  const scoredList = evaluateFairShareAllocations();
  const scored = scoredList.find((s) => s.requestId === requestId);
  if (scored) {
    db.prepare(`UPDATE relief_requests SET priority_score = ?, priority_explanation = ?, status = 'triaged' WHERE id = ?`).run(
      scored.fairshareScore,
      scored.explanation,
      requestId
    );
  }

  writeAuditLog({
    actorProfileId: req.user?.id,
    actorRole: req.user?.role ?? 'public_requester',
    action: 'RELIEF_REQUEST_SUBMITTED',
    entityType: 'relief_request',
    entityId: requestId,
    details: { requestCode, region: region.name, urgency: parsed.data.urgency, isDemo: req.user?.isDemo ?? false, fairshareScore: scored?.fairshareScore },
  });

  // Workflow B: NeedSignal -> StockWise -> FairShare -> ConnectAI
  const workflow = orchestrateWorkflow({
    triggerType: 'WORKFLOW_B_RELIEF_REQUEST',
    payload: { requestId, requestCode, regionId: region.id, urgency: parsed.data.urgency },
    actorId: req.user?.id,
    actorRole: req.user?.role,
  });

  res.status(201).json({
    requestId,
    requestCode,
    isDemo: req.user?.isDemo ?? false,
    priorityScore: scored?.fairshareScore ?? 50,
    priorityExplanation: scored?.explanation ?? 'Triaged by ReliefMind',
    workflow,
  });
});

requestsRouter.get('/:id', requireAuth, (req, res) => {
  const db = getDb();
  const row = db
    .prepare(`
      SELECT rr.*, ar.name AS region_name, ar.zone_code
      FROM relief_requests rr
      JOIN affected_regions ar ON ar.id = rr.region_id
      WHERE rr.id = ? OR rr.request_code = ?
    `)
    .get(String(req.params.id), String(req.params.id)) as Record<string, unknown> | undefined;

  if (!row) {
    res.status(404).json({ error: 'Relief request not found' });
    return;
  }
  if (req.user?.isDemo && Number(row.is_demo) === 0) {
    res.status(403).json({ error: 'Demo sessions cannot access real production records' });
    return;
  }
  if (!req.user?.isDemo && req.user?.role === 'public_requester' && row.requester_profile_id !== req.user.id) {
    res.status(403).json({ error: 'Access denied to another user request' });
    return;
  }
  const items = db.prepare(`SELECT * FROM relief_request_items WHERE request_id = ?`).all(row.id as string);
  const orders = db.prepare(`SELECT * FROM supply_orders WHERE request_id = ?`).all(row.id as string);
  res.json({ request: { ...row, items, orders } });
});
