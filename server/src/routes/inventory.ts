import { Router } from 'express';
import { z } from 'zod';
import { getDb, writeAuditLog } from '../db/database.js';
import { requireAuth, requireRoles } from '../middleware/auth.js';
import { wsHub } from '../realtime/wsHub.js';
import { addInventoryBatch } from '../services/inventoryService.js';

export const inventoryRouter = Router();

inventoryRouter.get('/', (_req, res) => {
  const db = getDb();
  const warehouses = db
    .prepare(`
      SELECT w.*, o.name AS organisation_name
      FROM warehouses w
      JOIN organisations o ON o.id = w.organisation_id
      ORDER BY w.code ASC
    `)
    .all();

  const items = db
    .prepare(`
      SELECT i.*, w.code AS warehouse_code, w.name AS warehouse_name
      FROM inventory i
      JOIN warehouses w ON w.id = i.warehouse_id
      ORDER BY w.code ASC, i.category ASC
    `)
    .all();

  const batches = db
    .prepare(`
      SELECT b.*, w.code AS warehouse_code, w.name AS warehouse_name
      FROM inventory_batches b
      JOIN warehouses w ON w.id = b.warehouse_id
      ORDER BY b.created_at DESC
    `)
    .all();

  const lowStockAlerts = db
    .prepare(`
      SELECT i.*, w.code AS warehouse_code, w.name AS warehouse_name
      FROM inventory i
      JOIN warehouses w ON w.id = i.warehouse_id
      WHERE i.available_qty <= i.reorder_threshold
    `)
    .all();

  const expiryAlerts = db
    .prepare(`
      SELECT b.*, w.code AS warehouse_code, w.name AS warehouse_name
      FROM inventory_batches b
      JOIN warehouses w ON w.id = b.warehouse_id
      WHERE b.expiry_date IS NOT NULL AND date(b.expiry_date) <= date('now', '+21 days') AND b.quantity_remaining > 0
      ORDER BY date(b.expiry_date) ASC
    `)
    .all();

  const offers = db
    .prepare(`
      SELECT so.*, s.name AS supplier_name, o.name AS organisation_name, w.code AS target_warehouse_code
      FROM supply_offers so
      JOIN suppliers s ON s.id = so.supplier_id
      JOIN organisations o ON o.id = so.organisation_id
      LEFT JOIN warehouses w ON w.id = so.target_warehouse_id
      ORDER BY so.created_at DESC
    `)
    .all();

  res.json({ warehouses, items, batches, lowStockAlerts, expiryAlerts, offers });
});

const addBatchSchema = z.object({
  warehouseId: z.string().uuid(),
  category: z.string().min(2),
  itemName: z.string().min(2),
  unit: z.string().min(1),
  quantity: z.number().int().min(1).max(100000),
  supplierName: z.string().min(2),
  expiryDate: z.string().optional().nullable(),
});

inventoryRouter.post('/batches', requireAuth, requireRoles('emergency_admin', 'relief_coordinator', 'warehouse_manager', 'ngo_supplier'), (req, res) => {
  const parsed = addBatchSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid batch payload', details: parsed.error.flatten() });
    return;
  }

  try {
    const batch = addInventoryBatch({
      ...parsed.data,
      actorId: req.user!.id,
      actorRole: req.user!.role,
    });
    wsHub.broadcast({
      type: 'inventory_updated',
      timestamp: new Date().toISOString(),
      payload: batch,
    });
    res.status(201).json({ batch });
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : 'Failed to add batch' });
  }
});

// Proof of Relief QR Scan & Full Traceability Journey
inventoryRouter.get('/batches/scan/:supplyId', (req, res) => {
  const db = getDb();
  const supplyId = req.params.supplyId.trim();
  const batch = db
    .prepare(`
      SELECT b.*, w.code AS warehouse_code, w.name AS warehouse_name, w.region_name, i.item_name, i.unit
      FROM inventory_batches b
      JOIN warehouses w ON w.id = b.warehouse_id
      JOIN inventory i ON i.id = b.inventory_id
      WHERE b.supply_id = ? OR b.id = ?
    `)
    .get(supplyId, supplyId) as Record<string, unknown> | undefined;

  if (!batch) {
    res.status(404).json({ error: `Supply batch ${supplyId} not found` });
    return;
  }

  const events = db
    .prepare(`
      SELECT de.*, d.delivery_code, d.status AS delivery_status, d.proof_recipient_name, d.proof_qr_code
      FROM delivery_events de
      JOIN deliveries d ON d.id = de.delivery_id
      WHERE de.batch_id = ?
      ORDER BY de.created_at ASC
    `)
    .all(batch.id as string);

  const distributions = db
    .prepare(`
      SELECT dr.*, ar.name AS region_name, ar.zone_code
      FROM distribution_records dr
      JOIN affected_regions ar ON ar.id = dr.region_id
      WHERE dr.batch_id = ?
    `)
    .all(batch.id as string);

  const allocations = db
    .prepare(`
      SELECT sa.*, rr.request_code, rr.requester_name
      FROM supply_allocations sa
      JOIN relief_requests rr ON rr.id = sa.request_id
      WHERE sa.batch_id = ?
    `)
    .all(batch.id as string);

  res.json({
    batch,
    journey: {
      stages: ['supplier', 'warehouse', 'allocated', 'dispatched', 'distribution_centre', 'delivered'],
      currentStage: batch.stage,
      events,
      allocations,
      distributions,
    },
  });
});

inventoryRouter.post('/offers/:id/accept', requireAuth, requireRoles('emergency_admin', 'relief_coordinator', 'warehouse_manager'), (req, res) => {
  const db = getDb();
  const offer = db.prepare(`SELECT * FROM supply_offers WHERE id = ?`).get(String(req.params.id)) as
    | {
        id: string;
        category: string;
        item_name: string;
        quantity: number;
        unit: string;
        target_warehouse_id: string | null;
        status: string;
        supplier_id: string;
      }
    | undefined;

  if (!offer) {
    res.status(404).json({ error: 'Supply offer not found' });
    return;
  }
  if (offer.status === 'received') {
    res.status(400).json({ error: 'Supply offer already received into warehouse inventory' });
    return;
  }

  const whId =
    offer.target_warehouse_id ??
    (db.prepare(`SELECT id FROM warehouses ORDER BY code ASC LIMIT 1`).get() as { id: string }).id;

  const supplier = db.prepare(`SELECT name FROM suppliers WHERE id = ?`).get(offer.supplier_id) as { name: string };
  const batch = addInventoryBatch({
    warehouseId: whId,
    category: offer.category,
    itemName: offer.item_name,
    unit: offer.unit,
    quantity: offer.quantity,
    supplierName: supplier?.name ?? 'Partner Supplier',
    actorId: req.user!.id,
    actorRole: req.user!.role,
  });

  db.prepare(`UPDATE supply_offers SET status = 'received', updated_at = datetime('now') WHERE id = ?`).run(offer.id);

  writeAuditLog({
    actorProfileId: req.user!.id,
    actorRole: req.user!.role,
    action: 'SUPPLY_OFFER_ACCEPTED_INTO_STOCK',
    entityType: 'supply_offer',
    entityId: offer.id,
    details: { batchId: batch.batchId, supplyId: batch.supplyId, quantity: offer.quantity },
  });

  res.json({ status: 'received', batch });
});
