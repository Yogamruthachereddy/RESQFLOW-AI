import { Router } from 'express';
import { v4 as uuidv4 } from 'uuid';
import { z } from 'zod';
import { orchestrateWorkflow } from '../agents/reliefMindOrchestrator.js';
import { getDb, writeAuditLog } from '../db/database.js';
import { GPS_SOURCE_LABELS, type GpsSourceType } from '../integrations/gpsAdapter.js';
import { ROUTE_STATUS_LABELS, type RouteStatusCode } from '../integrations/routingAdapter.js';
import { requireAuth, requireRoles } from '../middleware/auth.js';
import { wsHub } from '../realtime/wsHub.js';
import { confirmDeliveryProofAtomic } from '../services/inventoryService.js';

export const fleetRouter = Router();

fleetRouter.get('/', (_req, res) => {
  const db = getDb();

  const vehicles = db
    .prepare(`
      SELECT v.*, o.name AS organisation_name, d.id AS driver_id, d.full_name AS driver_name,
             d.phone AS driver_phone, d.availability_status AS driver_status,
             vl.lat, vl.lng, vl.speed_kmh, vl.location_source, vl.recorded_at
      FROM vehicles v
      JOIN organisations o ON o.id = v.organisation_id
      LEFT JOIN drivers d ON d.assigned_vehicle_id = v.id
      LEFT JOIN vehicle_locations vl ON vl.id = (
        SELECT id FROM vehicle_locations WHERE vehicle_id = v.id ORDER BY recorded_at DESC LIMIT 1
      )
      ORDER BY v.vehicle_code ASC
    `)
    .all() as Array<Record<string, unknown>>;

  const deliveries = db
    .prepare(`
      SELECT del.*, o.order_code, o.status AS order_status, o.warehouse_id,
             w.code AS warehouse_code, w.name AS warehouse_name,
             rr.request_code, rr.requester_name, rr.location_label, ar.name AS region_name, ar.zone_code,
             v.vehicle_code, v.name AS vehicle_name, dr.full_name AS driver_name,
             rt.route_code, rt.route_name, rt.status AS route_status, rt.distance_km
      FROM deliveries del
      JOIN supply_orders o ON o.id = del.order_id
      JOIN warehouses w ON w.id = o.warehouse_id
      JOIN relief_requests rr ON rr.id = o.request_id
      JOIN affected_regions ar ON ar.id = rr.region_id
      LEFT JOIN vehicles v ON v.id = del.vehicle_id
      LEFT JOIN drivers dr ON dr.id = del.driver_id
      LEFT JOIN delivery_routes rt ON rt.id = del.route_id
      ORDER BY del.updated_at DESC
    `)
    .all() as Array<Record<string, unknown>>;

  const pendingOrders = db
    .prepare(`
      SELECT o.*, rr.request_code, rr.location_label, ar.name AS region_name, w.code AS warehouse_code
      FROM supply_orders o
      JOIN relief_requests rr ON rr.id = o.request_id
      JOIN affected_regions ar ON ar.id = rr.region_id
      JOIN warehouses w ON w.id = o.warehouse_id
      WHERE o.id NOT IN (SELECT order_id FROM deliveries)
        AND o.status = 'approved'
    `)
    .all();

  const eventsStmt = db.prepare(`SELECT * FROM delivery_events WHERE delivery_id = ? ORDER BY created_at ASC`);

  res.json({
    vehicles: vehicles.map((v) => ({
      ...v,
      locationSourceLabel: GPS_SOURCE_LABELS[(v.location_source as GpsSourceType) ?? 'last_known'],
    })),
    deliveries: deliveries.map((d) => ({
      ...d,
      routeStatusLabel: d.route_status ? ROUTE_STATUS_LABELS[d.route_status as RouteStatusCode] : 'Unassigned',
      events: eventsStmt.all(d.id as string),
    })),
    pendingOrders,
  });
});

// Workflow C: Assign vehicle & route and dispatch approved order (Coordinator / Admin only)
fleetRouter.post('/dispatch', requireAuth, requireRoles('emergency_admin', 'relief_coordinator'), (req, res) => {
  const schema = z.object({
    orderId: z.string().uuid(),
    vehicleId: z.string().uuid(),
    routeId: z.string().uuid(),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid dispatch payload', details: parsed.error.flatten() });
    return;
  }

  const db = getDb();
  const order = db.prepare(`SELECT * FROM supply_orders WHERE id = ?`).get(parsed.data.orderId) as
    | { id: string; order_code: string; request_id: string; status: string }
    | undefined;
  if (!order) {
    res.status(404).json({ error: 'Supply order not found' });
    return;
  }

  const vehicle = db.prepare(`SELECT * FROM vehicles WHERE id = ?`).get(parsed.data.vehicleId) as
    | { id: string; vehicle_code: string; status: string }
    | undefined;
  if (!vehicle || vehicle.status === 'unavailable' || vehicle.status === 'maintenance') {
    res.status(400).json({ error: 'Selected vehicle is unavailable for dispatch' });
    return;
  }

  const route = db.prepare(`SELECT * FROM delivery_routes WHERE id = ?`).get(parsed.data.routeId) as
    | { id: string; status: string; estimated_duration_min: number | null; route_name: string }
    | undefined;
  if (!route) {
    res.status(404).json({ error: 'Route not found' });
    return;
  }
  if (route.status === 'closed_verified_report') {
    res.status(400).json({ error: 'Cannot dispatch along a route closed by verified engineering report' });
    return;
  }

  const driver = db.prepare(`SELECT id FROM drivers WHERE assigned_vehicle_id = ?`).get(vehicle.id) as { id: string } | undefined;
  const deliveryId = uuidv4();
  const deliveryCode = `DEL-BH-${Math.floor(400 + Math.random() * 599)}`;

  db.prepare(`
    INSERT INTO deliveries (id, delivery_code, order_id, vehicle_id, driver_id, route_id, status, eta_minutes, dispatched_at)
    VALUES (?, ?, ?, ?, ?, ?, 'in_transit', ?, datetime('now'))
  `).run(deliveryId, deliveryCode, order.id, vehicle.id, driver?.id ?? null, route.id, route.estimated_duration_min ?? 35);

  db.prepare(`UPDATE supply_orders SET status = 'dispatched', updated_at = datetime('now') WHERE id = ?`).run(order.id);
  db.prepare(`UPDATE relief_requests SET status = 'dispatched', updated_at = datetime('now') WHERE id = ?`).run(order.request_id);
  db.prepare(`UPDATE vehicles SET status = 'in_transit', updated_at = datetime('now') WHERE id = ?`).run(vehicle.id);
  if (driver) {
    db.prepare(`UPDATE drivers SET availability_status = 'on_route', updated_at = datetime('now') WHERE id = ?`).run(driver.id);
  }

  db.prepare(`
    INSERT INTO delivery_events (id, delivery_id, stage, description, actor_profile_id)
    VALUES (?, ?, 'dispatch', ?, ?)
  `).run(uuidv4(), deliveryId, `Dispatched ${vehicle.vehicle_code} via ${route.route_name}.`, req.user!.id);

  writeAuditLog({
    actorProfileId: req.user!.id,
    actorRole: req.user!.role,
    action: 'DELIVERY_DISPATCHED',
    entityType: 'delivery',
    entityId: deliveryId,
    details: { deliveryCode, orderCode: order.order_code, vehicleCode: vehicle.vehicle_code },
  });

  const workflow = orchestrateWorkflow({
    triggerType: 'WORKFLOW_C_DELIVERY_COORDINATION',
    payload: { deliveryId, deliveryCode, vehicleCode: vehicle.vehicle_code },
    actorId: req.user!.id,
    actorRole: req.user!.role,
  });

  wsHub.broadcast({
    type: 'delivery_updated',
    timestamp: new Date().toISOString(),
    payload: { deliveryId, deliveryCode, status: 'in_transit' },
  });

  res.status(201).json({ deliveryId, deliveryCode, workflow });
});

fleetRouter.post('/deliveries/:id/status', requireAuth, requireRoles('emergency_admin', 'relief_coordinator', 'driver'), (req, res) => {
  const schema = z.object({
    status: z.enum(['in_transit', 'delayed', 'arrived']),
    notes: z.string().optional(),
    lat: z.number().optional(),
    lng: z.number().optional(),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid status update', details: parsed.error.flatten() });
    return;
  }

  const db = getDb();
  const del = db.prepare(`SELECT * FROM deliveries WHERE id = ?`).get(String(req.params.id)) as
    | { id: string; delivery_code: string; vehicle_id: string | null }
    | undefined;
  if (!del) {
    res.status(404).json({ error: 'Delivery not found' });
    return;
  }

  db.prepare(`
    UPDATE deliveries
    SET status = ?,
        eta_minutes = CASE WHEN ? = 'arrived' THEN 0 WHEN ? = 'delayed' THEN COALESCE(eta_minutes, 30) + 20 ELSE eta_minutes END,
        updated_at = datetime('now')
    WHERE id = ?
  `).run(parsed.data.status, parsed.data.status, parsed.data.status, del.id);

  if (del.vehicle_id && typeof parsed.data.lat === 'number' && typeof parsed.data.lng === 'number') {
    db.prepare(`
      INSERT INTO vehicle_locations (id, vehicle_id, lat, lng, speed_kmh, location_source)
      VALUES (?, ?, ?, ?, ?, 'real_gps')
    `).run(uuidv4(), del.vehicle_id, parsed.data.lat, parsed.data.lng, parsed.data.status === 'arrived' ? 0 : 28);
  }

  db.prepare(`
    INSERT INTO delivery_events (id, delivery_id, stage, description, actor_profile_id, lat, lng)
    VALUES (?, ?, ?, ?, ?, ?, ?)
  `).run(
    uuidv4(),
    del.id,
    `driver_${parsed.data.status}`,
    parsed.data.notes ?? `Driver updated status to ${parsed.data.status}`,
    req.user!.id,
    parsed.data.lat ?? null,
    parsed.data.lng ?? null
  );

  wsHub.broadcast({
    type: 'delivery_updated',
    timestamp: new Date().toISOString(),
    payload: { deliveryId: del.id, deliveryCode: del.delivery_code, status: parsed.data.status },
  });

  res.json({ updated: true, deliveryId: del.id, status: parsed.data.status });
});

fleetRouter.post('/deliveries/:id/confirm-proof', requireAuth, requireRoles('emergency_admin', 'relief_coordinator', 'driver', 'volunteer', 'warehouse_manager'), (req, res) => {
  const schema = z.object({
    recipientName: z.string().min(2),
    notes: z.string().optional(),
    qrCode: z.string().optional(),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Recipient name required for Proof of Relief', details: parsed.error.flatten() });
    return;
  }

  try {
    const result = confirmDeliveryProofAtomic({
      deliveryId: String(req.params.id),
      recipientName: parsed.data.recipientName,
      notes: parsed.data.notes,
      qrCode: parsed.data.qrCode,
      actorId: req.user!.id,
      actorRole: req.user!.role,
    });

    // Update ImpactIQ & ConnectAI after confirmed delivery
    orchestrateWorkflow({
      triggerType: 'WORKFLOW_C_DELIVERY_COORDINATION',
      payload: { ...result, completed: true },
      actorId: req.user!.id,
      actorRole: req.user!.role,
    });

    wsHub.broadcast({
      type: 'delivery_updated',
      timestamp: new Date().toISOString(),
      payload: { ...result, status: 'delivered' },
    });

    res.json({ confirmed: true, ...result });
  } catch (err) {
    res.status(400).json({ error: err instanceof Error ? err.message : 'Confirmation failed' });
  }
});
