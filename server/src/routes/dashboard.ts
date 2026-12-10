import { Router } from 'express';
import { computeImpactSummary } from '../agents/impactIQ.js';
import { computeDemandForecast } from '../agents/needSignal.js';
import { getDb } from '../db/database.js';
import { GPS_SOURCE_LABELS, type GpsSourceType } from '../integrations/gpsAdapter.js';
import { ROUTE_STATUS_LABELS, type RouteStatusCode } from '../integrations/routingAdapter.js';
import { optionalAuth } from '../middleware/auth.js';

export const dashboardRouter = Router();

dashboardRouter.get('/overview', optionalAuth, (req, res) => {
  const db = getDb();
  const regionFilter = typeof req.query.regionId === 'string' && req.query.regionId !== 'all' ? req.query.regionId : null;

  const incidents = db.prepare(`SELECT * FROM disaster_incidents ORDER BY started_at DESC`).all();
  const impact = computeImpactSummary();

  const activeIncidentsCount = (
    db.prepare(`SELECT COUNT(*) AS cnt FROM disaster_incidents WHERE status = 'active'`).get() as { cnt: number }
  ).cnt;

  const activeVehiclesCount = (
    db.prepare(`SELECT COUNT(*) AS cnt FROM vehicles WHERE status IN ('available', 'assigned', 'in_transit')`).get() as {
      cnt: number;
    }
  ).cnt;

  const pendingApprovalsCount = (
    db.prepare(`SELECT COUNT(*) AS cnt FROM agent_approvals WHERE status = 'pending'`).get() as { cnt: number }
  ).cnt;

  const criticalRequestsCount = regionFilter
    ? (
        db
          .prepare(`SELECT COUNT(*) AS cnt FROM relief_requests WHERE urgency = 'critical' AND status != 'fulfilled' AND region_id = ?`)
          .get(regionFilter) as { cnt: number }
      ).cnt
    : impact.openCriticalRequests;

  const alerts = db
    .prepare(`
      SELECT a.*, r.name AS zone_name, r.zone_code
      FROM disaster_alerts a
      LEFT JOIN affected_regions r ON r.id = a.region_id
      ${regionFilter ? 'WHERE a.region_id = ?' : ''}
      ORDER BY a.created_at DESC LIMIT 8
    `)
    .all(...(regionFilter ? [regionFilter] : []));

  const agents = db.prepare(`SELECT * FROM ai_agents ORDER BY codename ASC`).all();

  const urgentRequests = db
    .prepare(`
      SELECT rr.id, rr.request_code, rr.requester_name, rr.location_label, rr.affected_people, rr.urgency, rr.status,
             rr.priority_score, rr.priority_explanation, rr.submitted_at, ar.name AS region_name, ar.zone_code, ar.underserved_flag
      FROM relief_requests rr
      JOIN affected_regions ar ON ar.id = rr.region_id
      WHERE rr.status != 'fulfilled' ${regionFilter ? 'AND rr.region_id = ?' : ''}
      ORDER BY rr.priority_score DESC LIMIT 6
    `)
    .all(...(regionFilter ? [regionFilter] : []));

  const deliveries = db
    .prepare(`
      SELECT d.*, o.order_code, v.vehicle_code, v.name AS vehicle_name, dr.full_name AS driver_name,
             rt.route_code, rt.route_name, rt.status AS route_status, ar.name AS region_name
      FROM deliveries d
      JOIN supply_orders o ON o.id = d.order_id
      JOIN relief_requests rr ON rr.id = o.request_id
      JOIN affected_regions ar ON ar.id = rr.region_id
      LEFT JOIN vehicles v ON v.id = d.vehicle_id
      LEFT JOIN drivers dr ON dr.id = d.driver_id
      LEFT JOIN delivery_routes rt ON rt.id = d.route_id
      ORDER BY d.updated_at DESC LIMIT 8
    `)
    .all();

  const recentTimeline = db
    .prepare(`
      SELECT id, actor_role, action, entity_type, entity_id, details, created_at
      FROM audit_logs
      ORDER BY created_at DESC LIMIT 12
    `)
    .all();

  const demandOverview = computeDemandForecast().slice(0, 6);

  res.json({
    metrics: {
      activeIncidents: activeIncidentsCount,
      criticalRequests: criticalRequestsCount,
      availableSupplies: impact.totalAvailableStock,
      activeVehicles: activeVehiclesCount,
      pendingApprovals: pendingApprovalsCount,
      deliveriesCompleted: impact.completedDeliveries,
    },
    incidents,
    alerts,
    agents,
    urgentRequests,
    deliveries,
    demandOverview,
    recentTimeline,
    impact,
    lastUpdated: new Date().toISOString(),
  });
});

dashboardRouter.get('/map-state', (_req, res) => {
  const db = getDb();

  const regions = db.prepare(`SELECT * FROM affected_regions ORDER BY zone_code ASC`).all();
  const warehouses = db
    .prepare(`
      SELECT w.*, COALESCE(SUM(i.available_qty), 0) AS total_available,
             SUM(CASE WHEN i.available_qty <= i.reorder_threshold THEN 1 ELSE 0 END) AS shortage_categories
      FROM warehouses w
      LEFT JOIN inventory i ON i.warehouse_id = w.id
      GROUP BY w.id
    `)
    .all();

  const requests = db
    .prepare(`
      SELECT rr.id, rr.request_code, rr.requester_name, rr.location_label, rr.lat, rr.lng,
             rr.affected_people, rr.urgency, rr.status, rr.priority_score, ar.zone_code
      FROM relief_requests rr
      JOIN affected_regions ar ON ar.id = rr.region_id
      WHERE rr.status != 'cancelled'
    `)
    .all();

  const vehicles = db
    .prepare(`
      SELECT v.id, v.vehicle_code, v.name, v.vehicle_type, v.capacity_units, v.status, v.water_ford_capable,
             d.full_name AS driver_name, vl.lat, vl.lng, vl.speed_kmh, vl.location_source, vl.recorded_at
      FROM vehicles v
      LEFT JOIN drivers d ON d.assigned_vehicle_id = v.id
      LEFT JOIN vehicle_locations vl ON vl.id = (
        SELECT id FROM vehicle_locations WHERE vehicle_id = v.id ORDER BY recorded_at DESC LIMIT 1
      )
    `)
    .all() as Array<Record<string, unknown>>;

  const routes = db
    .prepare(`SELECT * FROM delivery_routes`)
    .all() as Array<Record<string, unknown>>;

  res.json({
    regions,
    warehouses,
    requests,
    vehicles: vehicles.map((v) => ({
      ...v,
      locationSourceLabel: GPS_SOURCE_LABELS[(v.location_source as GpsSourceType) ?? 'last_known'],
    })),
    routes: routes.map((r) => ({
      ...r,
      waypoints: JSON.parse(String(r.waypoints_json)),
      statusLabel: ROUTE_STATUS_LABELS[(r.status as RouteStatusCode) ?? 'unverified'],
    })),
  });
});

dashboardRouter.get('/notifications', optionalAuth, (req, res) => {
  const db = getDb();
  const role = req.user?.role;
  const rows = role
    ? db
        .prepare(`SELECT * FROM notifications WHERE recipient_role IS NULL OR recipient_role = ? ORDER BY created_at DESC LIMIT 20`)
        .all(role)
    : db.prepare(`SELECT * FROM notifications ORDER BY created_at DESC LIMIT 15`).all();
  res.json({ notifications: rows });
});
