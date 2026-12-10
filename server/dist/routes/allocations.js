import { Router } from 'express';
import { v4 as uuidv4 } from 'uuid';
import { z } from 'zod';
import { DEFAULT_FAIRSHARE_WEIGHTS, evaluateFairShareAllocations } from '../agents/fairShare.js';
import { getDb } from '../db/database.js';
import { requireAuth, requireRoles } from '../middleware/auth.js';
import { wsHub } from '../realtime/wsHub.js';
import { reserveAllocationAtomic } from '../services/inventoryService.js';
export const allocationsRouter = Router();
allocationsRouter.get('/', (_req, res) => {
    const db = getDb();
    const allocations = db
        .prepare(`
      SELECT sa.*, rr.request_code, rr.requester_name, rr.urgency, ar.name AS region_name, ar.zone_code,
             w.code AS warehouse_code, w.name AS warehouse_name, ri.category, ri.item_name, ri.requested_qty
      FROM supply_allocations sa
      JOIN relief_requests rr ON rr.id = sa.request_id
      JOIN affected_regions ar ON ar.id = rr.region_id
      JOIN warehouses w ON w.id = sa.warehouse_id
      JOIN relief_request_items ri ON ri.id = sa.request_item_id
      ORDER BY sa.fairshare_score DESC, sa.created_at DESC
    `)
        .all();
    res.json({ allocations });
});
allocationsRouter.post('/fairshare-compare', (req, res) => {
    const weightsSchema = z
        .object({
        severityWeight: z.number().min(0).max(50).optional(),
        populationWeight: z.number().min(0).max(50).optional(),
        categoryWeight: z.number().min(0).max(50).optional(),
        waitTimeWeight: z.number().min(0).max(50).optional(),
        accessibilityWeight: z.number().min(0).max(50).optional(),
        underservedBoostWeight: z.number().min(0).max(50).optional(),
    })
        .optional();
    const parsed = weightsSchema.safeParse(req.body?.weights);
    const weights = {
        ...DEFAULT_FAIRSHARE_WEIGHTS,
        ...(parsed.success && parsed.data ? parsed.data : {}),
    };
    const evaluations = evaluateFairShareAllocations(weights);
    res.json({ weights, evaluations });
});
allocationsRouter.post('/:id/reserve', requireAuth, requireRoles('emergency_admin', 'relief_coordinator'), (req, res) => {
    const overrideQty = typeof req.body?.overrideQty === 'number' ? req.body.overrideQty : undefined;
    try {
        const id = String(req.params.id);
        const db = getDb();
        const targetReq = db
            .prepare(`SELECT rr.is_demo FROM supply_allocations sa JOIN relief_requests rr ON rr.id = sa.request_id WHERE sa.id = ?`)
            .get(id);
        if (req.user?.isDemo && targetReq && targetReq.is_demo === 0) {
            res.status(403).json({ error: 'Demo sessions cannot modify real production allocations' });
            return;
        }
        const result = reserveAllocationAtomic({
            allocationId: id,
            reviewerId: req.user.id,
            reviewerRole: req.user.role,
            overrideQty,
        });
        // Also mark corresponding approval as approved if exists
        db.prepare(`
      UPDATE agent_approvals
      SET status = 'approved', reviewed_by = ?, reviewed_at = datetime('now'), updated_at = datetime('now')
      WHERE target_entity_id = ? AND status = 'pending'
    `).run(req.user.id, id);
        wsHub.broadcast({
            type: 'inventory_updated',
            timestamp: new Date().toISOString(),
            payload: result,
        });
        res.json({ reserved: true, ...result });
    }
    catch (err) {
        res.status(400).json({ error: err instanceof Error ? err.message : 'Reservation failed' });
    }
});
// Create a new pending allocation recommendation for manual adjustment comparison
allocationsRouter.post('/propose', requireAuth, requireRoles('emergency_admin', 'relief_coordinator'), (req, res) => {
    const schema = z.object({
        requestId: z.string().uuid(),
        requestItemId: z.string().uuid(),
        warehouseId: z.string().uuid(),
        recommendedQty: z.number().int().min(1),
        fairshareScore: z.number().min(0).max(100),
        explanation: z.string().min(5),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
        res.status(400).json({ error: 'Invalid proposal payload', details: parsed.error.flatten() });
        return;
    }
    const db = getDb();
    const item = db.prepare(`SELECT category FROM relief_request_items WHERE id = ?`).get(parsed.data.requestItemId);
    if (!item) {
        res.status(404).json({ error: 'Request item not found' });
        return;
    }
    const inv = db
        .prepare(`SELECT id, available_qty FROM inventory WHERE warehouse_id = ? AND category = ?`)
        .get(parsed.data.warehouseId, item.category);
    if (!inv || inv.available_qty < parsed.data.recommendedQty) {
        res.status(400).json({ error: 'Selected warehouse has insufficient available stock for this quantity' });
        return;
    }
    const existing = db
        .prepare(`SELECT id FROM supply_allocations WHERE request_item_id = ? AND warehouse_id = ? AND status IN ('pending', 'approved')`)
        .get(parsed.data.requestItemId, parsed.data.warehouseId);
    if (existing) {
        res.status(409).json({ error: 'An active allocation already exists for this request item and warehouse' });
        return;
    }
    const allocId = uuidv4();
    db.prepare(`
    INSERT INTO supply_allocations (id, request_id, request_item_id, warehouse_id, inventory_id, recommended_qty, approved_qty, fairshare_score, explanation, status)
    VALUES (?, ?, ?, ?, ?, ?, 0, ?, ?, 'pending')
  `).run(allocId, parsed.data.requestId, parsed.data.requestItemId, parsed.data.warehouseId, inv.id, parsed.data.recommendedQty, parsed.data.fairshareScore, parsed.data.explanation);
    res.status(201).json({ allocationId: allocId });
});
