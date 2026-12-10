import { v4 as uuidv4 } from 'uuid';
import { getDb, runInTransaction, writeAuditLog } from '../db/database.js';

export interface ReserveAllocationInput {
  allocationId: string;
  reviewerId: string;
  reviewerRole: string;
  overrideQty?: number;
}

export function reserveAllocationAtomic(input: ReserveAllocationInput): {
  allocationId: string;
  orderId: string;
  orderCode: string;
  reservedQty: number;
  warehouseId: string;
} {
  const result = runInTransaction((db) => {
    const alloc = db
      .prepare(`SELECT * FROM supply_allocations WHERE id = ?`)
      .get(input.allocationId) as {
      id: string;
      request_id: string;
      request_item_id: string;
      warehouse_id: string;
      inventory_id: string;
      batch_id: string | null;
      recommended_qty: number;
      status: string;
    } | undefined;

    if (!alloc) {
      throw new Error('Allocation record not found');
    }
    if (alloc.status !== 'pending') {
      throw new Error(`Allocation already processed (status: ${alloc.status}); duplicate reservation prevented`);
    }

    const qtyToReserve = input.overrideQty ?? alloc.recommended_qty;
    if (qtyToReserve <= 0) {
      throw new Error('Reserved quantity must be positive');
    }

    const inv = db
      .prepare(`SELECT id, available_qty, reserved_qty, category FROM inventory WHERE id = ?`)
      .get(alloc.inventory_id) as { id: string; available_qty: number; reserved_qty: number; category: string } | undefined;

    if (!inv) {
      throw new Error('Inventory record not found');
    }
    if (inv.available_qty < qtyToReserve) {
      throw new Error(
        `Insufficient available stock in warehouse for ${inv.category}: requested ${qtyToReserve}, available ${inv.available_qty}`
      );
    }

    // Atomic deduction & reservation
    db.prepare(`
      UPDATE inventory
      SET available_qty = available_qty - ?,
          reserved_qty = reserved_qty + ?,
          updated_at = datetime('now')
      WHERE id = ? AND available_qty >= ?
    `).run(qtyToReserve, qtyToReserve, inv.id, qtyToReserve);

    // Create or reuse supply_order
    const orderId = uuidv4();
    const orderCode = `ORD-BH-${Math.floor(300 + Math.random() * 699)}`;
    const reqRow = db
      .prepare(`SELECT organisation_id, region_id FROM relief_requests WHERE id = ?`)
      .get(alloc.request_id) as { organisation_id: string | null; region_id: string } | undefined;

    db.prepare(`
      INSERT INTO supply_orders (id, order_code, request_id, warehouse_id, organisation_id, status, approved_by, approved_at)
      VALUES (?, ?, ?, ?, ?, 'approved', ?, datetime('now'))
    `).run(orderId, orderCode, alloc.request_id, alloc.warehouse_id, reqRow?.organisation_id ?? null, input.reviewerId);

    db.prepare(`
      UPDATE supply_allocations
      SET status = 'approved',
          approved_qty = ?,
          order_id = ?,
          reviewed_by = ?,
          reviewed_at = datetime('now'),
          updated_at = datetime('now')
      WHERE id = ?
    `).run(qtyToReserve, orderId, input.reviewerId, alloc.id);

    db.prepare(`
      UPDATE relief_request_items
      SET allocated_qty = allocated_qty + ?,
          updated_at = datetime('now')
      WHERE id = ?
    `).run(qtyToReserve, alloc.request_item_id);

    db.prepare(`
      UPDATE relief_requests
      SET status = CASE WHEN status IN ('pending', 'triaged') THEN 'allocated' ELSE status END,
          updated_at = datetime('now')
      WHERE id = ?
    `).run(alloc.request_id);

    if (alloc.batch_id) {
      db.prepare(`
        UPDATE inventory_batches
        SET stage = 'allocated', updated_at = datetime('now')
        WHERE id = ?
      `).run(alloc.batch_id);
    }

    return {
      allocationId: alloc.id,
      orderId,
      orderCode,
      reservedQty: qtyToReserve,
      warehouseId: alloc.warehouse_id,
    };
  });

  writeAuditLog({
    actorProfileId: input.reviewerId,
    actorRole: input.reviewerRole,
    action: 'INVENTORY_RESERVED_ATOMIC',
    entityType: 'supply_allocation',
    entityId: input.allocationId,
    details: result,
  });

  return result;
}

export function addInventoryBatch(params: {
  warehouseId: string;
  category: string;
  itemName: string;
  unit: string;
  quantity: number;
  supplierName: string;
  expiryDate?: string | null;
  actorId: string;
  actorRole: string;
}) {
  if (params.quantity <= 0) {
    throw new Error('Batch quantity must be greater than zero');
  }
  const batchInfo = runInTransaction((db) => {
    const wh = db.prepare(`SELECT id, code FROM warehouses WHERE id = ?`).get(params.warehouseId) as
      | { id: string; code: string }
      | undefined;
    if (!wh) throw new Error('Warehouse not found');

    let inv = db
      .prepare(`SELECT id FROM inventory WHERE warehouse_id = ? AND category = ?`)
      .get(params.warehouseId, params.category) as { id: string } | undefined;

    if (!inv) {
      const invId = uuidv4();
      db.prepare(`
        INSERT INTO inventory (id, warehouse_id, category, item_name, unit, available_qty, reserved_qty, dispatched_qty, reorder_threshold)
        VALUES (?, ?, ?, ?, ?, ?, 0, 0, 150)
      `).run(invId, params.warehouseId, params.category, params.itemName, params.unit, params.quantity);
      inv = { id: invId };
    } else {
      db.prepare(`
        UPDATE inventory SET available_qty = available_qty + ?, updated_at = datetime('now') WHERE id = ?
      `).run(params.quantity, inv.id);
    }

    const batchId = uuidv4();
    const supplyId = `SUP-BH-${Math.floor(2000 + Math.random() * 7999)}`;
    const qrPayload = JSON.stringify({
      supplyId,
      warehouse: wh.code,
      category: params.category,
      qty: params.quantity,
      batchId,
    });

    db.prepare(`
      INSERT INTO inventory_batches (id, supply_id, inventory_id, warehouse_id, supplier_name, category, quantity_initial, quantity_remaining, expiry_date, qr_payload, stage)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'warehouse')
    `).run(
      batchId,
      supplyId,
      inv.id,
      params.warehouseId,
      params.supplierName,
      params.category,
      params.quantity,
      params.quantity,
      params.expiryDate ?? null,
      qrPayload
    );

    return { batchId, supplyId, inventoryId: inv.id, warehouseCode: wh.code, qrPayload };
  });

  writeAuditLog({
    actorProfileId: params.actorId,
    actorRole: params.actorRole,
    action: 'INVENTORY_BATCH_ADDED',
    entityType: 'inventory_batch',
    entityId: batchInfo.batchId,
    details: batchInfo,
  });

  return batchInfo;
}

export function confirmDeliveryProofAtomic(params: {
  deliveryId: string;
  recipientName: string;
  notes?: string;
  qrCode?: string;
  actorId: string;
  actorRole: string;
}) {
  const result = runInTransaction((db) => {
    const del = db
      .prepare(`
        SELECT d.*, o.request_id, o.warehouse_id, r.region_id
        FROM deliveries d
        JOIN supply_orders o ON o.id = d.order_id
        JOIN relief_requests r ON r.id = o.request_id
        WHERE d.id = ?
      `)
      .get(params.deliveryId) as {
      id: string;
      delivery_code: string;
      order_id: string;
      vehicle_id: string | null;
      driver_id: string | null;
      status: string;
      request_id: string;
      warehouse_id: string;
      region_id: string;
    } | undefined;

    if (!del) throw new Error('Delivery not found');
    if (del.status === 'delivered') {
      throw new Error('Delivery already confirmed');
    }

    const receiptCode = `POR-${del.delivery_code}-${Math.floor(100 + Math.random() * 899)}`;
    const qrToken = params.qrCode || receiptCode;

    db.prepare(`
      UPDATE deliveries
      SET status = 'delivered',
          eta_minutes = 0,
          delivered_at = datetime('now'),
          proof_qr_code = ?,
          proof_recipient_name = ?,
          proof_notes = ?,
          updated_at = datetime('now')
      WHERE id = ?
    `).run(qrToken, params.recipientName, params.notes ?? 'Confirmed at distribution point.', del.id);

    db.prepare(`UPDATE supply_orders SET status = 'delivered', updated_at = datetime('now') WHERE id = ?`).run(del.order_id);

    // Move allocations from reserved -> dispatched & update request items fulfilled_qty
    const allocs = db
      .prepare(`SELECT * FROM supply_allocations WHERE order_id = ? AND status = 'approved'`)
      .all(del.order_id) as Array<{
      id: string;
      inventory_id: string;
      batch_id: string | null;
      request_item_id: string;
      approved_qty: number;
    }>;

    for (const a of allocs) {
      const qty = a.approved_qty;
      db.prepare(`
        UPDATE inventory
        SET reserved_qty = MAX(0, reserved_qty - ?),
            dispatched_qty = dispatched_qty + ?,
            updated_at = datetime('now')
        WHERE id = ?
      `).run(qty, qty, a.inventory_id);

      db.prepare(`
        UPDATE relief_request_items
        SET fulfilled_qty = fulfilled_qty + ?, updated_at = datetime('now')
        WHERE id = ?
      `).run(qty, a.request_item_id);

      const invRow = db.prepare(`SELECT category FROM inventory WHERE id = ?`).get(a.inventory_id) as { category: string };
      let batchId = a.batch_id;
      if (!batchId) {
        const b = db.prepare(`SELECT id FROM inventory_batches WHERE inventory_id = ? LIMIT 1`).get(a.inventory_id) as { id: string } | undefined;
        batchId = b?.id ?? null;
      }

      if (batchId) {
        db.prepare(`
          UPDATE inventory_batches
          SET quantity_remaining = MAX(0, quantity_remaining - ?),
              stage = 'delivered',
              updated_at = datetime('now')
          WHERE id = ?
        `).run(qty, batchId);

        db.prepare(`
          INSERT INTO distribution_records (id, delivery_id, batch_id, region_id, category, quantity_delivered, receipt_code, verified_by_name)
          VALUES (?, ?, ?, ?, ?, ?, ?, ?)
        `).run(uuidv4(), del.id, batchId, del.region_id, invRow.category, qty, receiptCode, params.recipientName);
      }

      db.prepare(`
        INSERT INTO delivery_events (id, delivery_id, batch_id, stage, description, actor_profile_id)
        VALUES (?, ?, ?, 'delivery_confirmation', ?, ?)
      `).run(
        uuidv4(),
        del.id,
        batchId,
        `Proof of Relief confirmed by ${params.recipientName} (Receipt: ${receiptCode}).`,
        params.actorId
      );
    }

    // Update relief request status & region prior assistance count
    db.prepare(`UPDATE relief_requests SET status = 'fulfilled', updated_at = datetime('now') WHERE id = ?`).run(del.request_id);
    db.prepare(`
      UPDATE affected_regions
      SET prior_assistance_count = prior_assistance_count + 1,
          underserved_flag = CASE WHEN prior_assistance_count + 1 >= 2 THEN 0 ELSE underserved_flag END,
          updated_at = datetime('now')
      WHERE id = ?
    `).run(del.region_id);

    // Free vehicle & driver
    if (del.vehicle_id) {
      db.prepare(`UPDATE vehicles SET status = 'available', updated_at = datetime('now') WHERE id = ?`).run(del.vehicle_id);
    }
    if (del.driver_id) {
      db.prepare(`UPDATE drivers SET availability_status = 'on_duty', updated_at = datetime('now') WHERE id = ?`).run(del.driver_id);
    }

    return { deliveryId: del.id, deliveryCode: del.delivery_code, receiptCode, qrToken };
  });

  writeAuditLog({
    actorProfileId: params.actorId,
    actorRole: params.actorRole,
    action: 'DELIVERY_CONFIRMED_PROOF_OF_RELIEF',
    entityType: 'delivery',
    entityId: params.deliveryId,
    details: result,
  });

  return result;
}
