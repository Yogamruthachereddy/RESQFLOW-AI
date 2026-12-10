import { Router } from 'express';
import { computeImpactSummary } from '../agents/impactIQ.js';
import { computeDemandForecast } from '../agents/needSignal.js';
import { getDb } from '../db/database.js';
import { optionalAuth } from '../middleware/auth.js';
export const analyticsRouter = Router();
analyticsRouter.get('/impact', (_req, res) => {
    const db = getDb();
    const impact = computeImpactSummary();
    const regionalBreakdown = db
        .prepare(`
      SELECT ar.id, ar.zone_code, ar.name, ar.severity, ar.population_affected,
             ar.prior_assistance_count, ar.underserved_flag,
             COUNT(DISTINCT rr.id) AS request_count,
             COALESCE(SUM(ri.requested_qty), 0) AS total_requested_units,
             COALESCE(SUM(ri.allocated_qty), 0) AS total_allocated_units,
             COALESCE(SUM(ri.fulfilled_qty), 0) AS total_fulfilled_units
      FROM affected_regions ar
      LEFT JOIN relief_requests rr ON rr.region_id = ar.id
      LEFT JOIN relief_request_items ri ON ri.request_id = rr.id
      GROUP BY ar.id
      ORDER BY ar.underserved_flag DESC, ar.population_affected DESC
    `)
        .all();
    const warehouseEfficiency = db
        .prepare(`
      SELECT w.code, w.name, w.capacity_units,
             COALESCE(SUM(i.available_qty), 0) AS available_units,
             COALESCE(SUM(i.reserved_qty), 0) AS reserved_units,
             COALESCE(SUM(i.dispatched_qty), 0) AS dispatched_units
      FROM warehouses w
      LEFT JOIN inventory i ON i.warehouse_id = w.id
      GROUP BY w.id
      ORDER BY w.code ASC
    `)
        .all();
    const orgContributions = db
        .prepare(`
      SELECT o.name, o.type, COUNT(DISTINCT so.id) AS orders_supported,
             COUNT(DISTINCT off.id) AS supply_offers_count
      FROM organisations o
      LEFT JOIN supply_orders so ON so.organisation_id = o.id
      LEFT JOIN supply_offers off ON off.organisation_id = o.id
      GROUP BY o.id
      ORDER BY orders_supported DESC, supply_offers_count DESC
    `)
        .all();
    const distributionRecords = db
        .prepare(`
      SELECT dr.*, ar.name AS region_name, ar.zone_code, b.supply_id
      FROM distribution_records dr
      JOIN affected_regions ar ON ar.id = dr.region_id
      JOIN inventory_batches b ON b.id = dr.batch_id
      ORDER BY dr.verified_at DESC
    `)
        .all();
    res.json({
        impact,
        regionalBreakdown,
        warehouseEfficiency,
        orgContributions,
        distributionRecords,
        generatedAt: new Date().toISOString(),
    });
});
analyticsRouter.get('/shortage-radar', (_req, res) => {
    const forecast = computeDemandForecast();
    res.json({
        radar: forecast,
        dataFreshness: new Date().toISOString(),
        methodology: 'Explainable forecast blending open submitted relief requests and severity-weighted regional population need.',
    });
});
analyticsRouter.get('/audit-logs', optionalAuth, (_req, res) => {
    const db = getDb();
    const logs = db.prepare(`SELECT * FROM audit_logs ORDER BY created_at DESC LIMIT 60`).all();
    res.json({ auditLogs: logs });
});
analyticsRouter.get('/export-csv', (_req, res) => {
    const db = getDb();
    const rows = db
        .prepare(`
      SELECT rr.request_code, ar.zone_code, ar.name AS region_name, rr.urgency, rr.status,
             rr.affected_people, rr.priority_score, ri.category, ri.requested_qty, ri.allocated_qty, ri.fulfilled_qty
      FROM relief_requests rr
      JOIN affected_regions ar ON ar.id = rr.region_id
      JOIN relief_request_items ri ON ri.request_id = rr.id
      ORDER BY rr.priority_score DESC
    `)
        .all();
    const header = 'request_code,zone_code,region_name,urgency,status,affected_people,priority_score,category,requested_qty,allocated_qty,fulfilled_qty';
    const lines = rows.map((r) => [
        r.request_code,
        r.zone_code,
        `"${String(r.region_name).replace(/"/g, '""')}"`,
        r.urgency,
        r.status,
        r.affected_people,
        r.priority_score,
        r.category,
        r.requested_qty,
        r.allocated_qty,
        r.fulfilled_qty,
    ].join(','));
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', 'attachment; filename="resqflow-impact-report.csv"');
    res.send([header, ...lines].join('\n'));
});
