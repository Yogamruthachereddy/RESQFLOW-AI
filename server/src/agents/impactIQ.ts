import { v4 as uuidv4 } from 'uuid';
import { getDb } from '../db/database.js';
import type { AgentContext, AgentResult } from './types.js';

export function computeImpactSummary() {
  const db = getDb();

  const reqStats = db
    .prepare(`
      SELECT
        COUNT(*) AS total_requests,
        SUM(CASE WHEN status = 'fulfilled' THEN 1 ELSE 0 END) AS fulfilled_requests,
        SUM(CASE WHEN status IN ('pending', 'triaged') THEN 1 ELSE 0 END) AS unresolved_requests,
        SUM(CASE WHEN urgency = 'critical' AND status != 'fulfilled' THEN 1 ELSE 0 END) AS open_critical_requests
      FROM relief_requests
    `)
    .get() as {
    total_requests: number;
    fulfilled_requests: number;
    unresolved_requests: number;
    open_critical_requests: number;
  };

  const delStats = db
    .prepare(`
      SELECT
        COUNT(*) AS total_deliveries,
        SUM(CASE WHEN status = 'delivered' THEN 1 ELSE 0 END) AS completed_deliveries,
        SUM(CASE WHEN status IN ('delayed', 'reroute_pending') THEN 1 ELSE 0 END) AS disrupted_deliveries
      FROM deliveries
    `)
    .get() as {
    total_deliveries: number;
    completed_deliveries: number;
    disrupted_deliveries: number;
  };

  const invStats = db
    .prepare(`
      SELECT
        SUM(available_qty) AS total_available,
        SUM(reserved_qty) AS total_reserved,
        SUM(dispatched_qty) AS total_dispatched
      FROM inventory
    `)
    .get() as {
    total_available: number;
    total_reserved: number;
    total_dispatched: number;
  };

  const underservedCount = (
    db.prepare(`SELECT COUNT(*) AS cnt FROM affected_regions WHERE underserved_flag = 1`).get() as { cnt: number }
  ).cnt;

  const totalUnitsPool = (invStats.total_available ?? 0) + (invStats.total_reserved ?? 0) + (invStats.total_dispatched ?? 0);
  const utilizationPct = totalUnitsPool > 0 ? Math.round((((invStats.total_reserved ?? 0) + (invStats.total_dispatched ?? 0)) / totalUnitsPool) * 100) : 0;

  return {
    totalRequests: reqStats.total_requests ?? 0,
    fulfilledRequests: reqStats.fulfilled_requests ?? 0,
    unresolvedRequests: reqStats.unresolved_requests ?? 0,
    openCriticalRequests: reqStats.open_critical_requests ?? 0,
    totalDeliveries: delStats.total_deliveries ?? 0,
    completedDeliveries: delStats.completed_deliveries ?? 0,
    disruptedDeliveries: delStats.disrupted_deliveries ?? 0,
    totalAvailableStock: invStats.total_available ?? 0,
    totalReservedStock: invStats.total_reserved ?? 0,
    totalDispatchedStock: invStats.total_dispatched ?? 0,
    resourceUtilizationPct: utilizationPct,
    underservedZonesCount: underservedCount,
  };
}

export function runImpactIQ(ctx: AgentContext): AgentResult {
  const taskId = uuidv4();
  const summary = computeImpactSummary();

  const reasoningSummary = `ImpactIQ recorded ${summary.completedDeliveries}/${summary.totalDeliveries} verified deliveries, ${summary.fulfilledRequests}/${summary.totalRequests} fulfilled requests, ${summary.resourceUtilizationPct}% inventory utilization, and ${summary.underservedZonesCount} underserved zones requiring priority coverage.`;

  return {
    agentId: 'impact_iq',
    taskId,
    workflowId: ctx.workflowId,
    eventId: ctx.eventId,
    inputReferences: ['relief_requests', 'deliveries', 'inventory', 'distribution_records'],
    output: summary,
    reasoningSummary,
    confidence: 0.92,
    status: 'completed',
    timestamp: new Date().toISOString(),
    approvalRequired: false,
  };
}
