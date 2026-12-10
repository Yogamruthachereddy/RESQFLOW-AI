import { Router } from 'express';
import { v4 as uuidv4 } from 'uuid';
import { z } from 'zod';
import { orchestrateWorkflow } from '../agents/reliefMindOrchestrator.js';
import { getDb, writeAuditLog } from '../db/database.js';
import { getRoutingAdapter, ROUTE_STATUS_LABELS, type RouteStatusCode } from '../integrations/routingAdapter.js';
import { requireAuth, requireRoles } from '../middleware/auth.js';
import { wsHub } from '../realtime/wsHub.js';

export const routesRouter = Router();

routesRouter.get('/', (_req, res) => {
  const db = getDb();
  const routes = db
    .prepare(`
      SELECT rt.*, w.code AS warehouse_code, w.name AS warehouse_name, w.lat AS origin_lat, w.lng AS origin_lng,
             ar.zone_code, ar.name AS region_name, ar.center_lat AS dest_lat, ar.center_lng AS dest_lng
      FROM delivery_routes rt
      JOIN warehouses w ON w.id = rt.origin_warehouse_id
      JOIN affected_regions ar ON ar.id = rt.destination_region_id
      ORDER BY rt.route_code ASC
    `)
    .all() as Array<Record<string, unknown>>;

  res.json({
    routes: routes.map((r) => ({
      ...r,
      waypoints: JSON.parse(String(r.waypoints_json)),
      statusLabel: ROUTE_STATUS_LABELS[(r.status as RouteStatusCode) ?? 'unverified'],
      safetyDisclaimer: 'Advisory only: RouteShield does not guarantee physical road safety.',
    })),
  });
});

// Workflow D: Report road closure / restriction & trigger RouteShield + ReliefMind
routesRouter.post('/report-closure', requireAuth, requireRoles('emergency_admin', 'relief_coordinator', 'driver'), async (req, res) => {
  const schema = z.object({
    routeId: z.string().uuid(),
    status: z.enum(['closed_verified_report', 'restricted', 'requires_manual_review']).default('closed_verified_report'),
    reason: z.string().min(5),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid closure report', details: parsed.error.flatten() });
    return;
  }

  const db = getDb();
  const route = db.prepare(`SELECT * FROM delivery_routes WHERE id = ?`).get(parsed.data.routeId) as
    | { id: string; route_code: string; route_name: string }
    | undefined;
  if (!route) {
    res.status(404).json({ error: 'Route not found' });
    return;
  }

  db.prepare(`
    UPDATE delivery_routes
    SET status = ?,
        known_restrictions = ?,
        estimated_duration_min = CASE WHEN ? = 'closed_verified_report' THEN NULL ELSE estimated_duration_min END,
        last_verified_at = datetime('now'),
        updated_at = datetime('now')
    WHERE id = ?
  `).run(parsed.data.status, parsed.data.reason, parsed.data.status, route.id);

  // Flag active deliveries using this route
  const impacted = db
    .prepare(`SELECT id, delivery_code FROM deliveries WHERE route_id = ? AND status NOT IN ('delivered', 'cancelled')`)
    .all(route.id) as Array<{ id: string; delivery_code: string }>;

  for (const d of impacted) {
    db.prepare(`UPDATE deliveries SET status = 'reroute_pending', updated_at = datetime('now') WHERE id = ?`).run(d.id);
    db.prepare(`
      INSERT INTO delivery_events (id, delivery_id, stage, description, actor_profile_id)
      VALUES (?, ?, 'route_disruption', ?, ?)
    `).run(uuidv4(), d.id, `RouteShield flagged ${route.route_code}: ${parsed.data.reason}`, req.user!.id);
  }

  writeAuditLog({
    actorProfileId: req.user!.id,
    actorRole: req.user!.role,
    action: 'ROAD_DISRUPTION_REPORTED',
    entityType: 'delivery_route',
    entityId: route.id,
    details: { routeCode: route.route_code, status: parsed.data.status, impactedDeliveries: impacted.map((i) => i.delivery_code) },
  });

  const workflow = orchestrateWorkflow({
    triggerType: 'WORKFLOW_D_CONDITIONS_CHANGED',
    payload: { routeId: route.id, routeCode: route.route_code, reason: parsed.data.reason },
    actorId: req.user!.id,
    actorRole: req.user!.role,
  });

  wsHub.broadcast({
    type: 'delivery_updated',
    timestamp: new Date().toISOString(),
    payload: { routeCode: route.route_code, status: parsed.data.status, impacted },
  });

  res.json({
    routeCode: route.route_code,
    newStatus: parsed.data.status,
    statusLabel: ROUTE_STATUS_LABELS[parsed.data.status],
    impactedDeliveries: impacted,
    workflow,
  });
});

routesRouter.post('/:id/evaluate', requireAuth, async (req, res) => {
  const db = getDb();
  const route = db
    .prepare(`
      SELECT rt.*, w.lat AS origin_lat, w.lng AS origin_lng, ar.center_lat AS dest_lat, ar.center_lng AS dest_lng
      FROM delivery_routes rt
      JOIN warehouses w ON w.id = rt.origin_warehouse_id
      JOIN affected_regions ar ON ar.id = rt.destination_region_id
      WHERE rt.id = ?
    `)
    .get(String(req.params.id)) as
    | {
        id: string;
        origin_lat: number;
        origin_lng: number;
        dest_lat: number;
        dest_lng: number;
        distance_km: number;
        status: RouteStatusCode;
        destination_region_id: string;
        last_verified_at: string;
      }
    | undefined;

  if (!route) {
    res.status(404).json({ error: 'Route not found' });
    return;
  }

  const weather = db
    .prepare(`SELECT rainfall_mm_hr FROM weather_observations WHERE region_id = ? ORDER BY observed_at DESC LIMIT 1`)
    .get(route.destination_region_id) as { rainfall_mm_hr: number } | undefined;

  const staleMinutes = (Date.now() - new Date(route.last_verified_at).getTime()) / 60000;
  const evaluation = await getRoutingAdapter().evaluateRoute({
    originLat: route.origin_lat,
    originLng: route.origin_lng,
    destLat: route.dest_lat,
    destLng: route.dest_lng,
    baseDistanceKm: route.distance_km,
    hasVerifiedClosure: route.status === 'closed_verified_report',
    rainfallMmHr: weather?.rainfall_mm_hr ?? 50,
    waterFordCapable: Boolean(req.body?.waterFordCapable),
    staleMinutes,
  });

  res.json({ routeId: route.id, evaluation });
});
