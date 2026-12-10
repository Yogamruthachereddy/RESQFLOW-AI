import { v4 as uuidv4 } from 'uuid';
import { getDb } from '../db/database.js';
import { ROUTE_STATUS_LABELS, type RouteStatusCode } from '../integrations/routingAdapter.js';
import type { AgentContext, AgentResult } from './types.js';

export function runRouteShield(ctx: AgentContext): AgentResult {
  const db = getDb();
  const taskId = uuidv4();

  const routes = db
    .prepare(`
      SELECT rt.*, w.code AS warehouse_code, w.name AS warehouse_name, r.name AS region_name, r.zone_code
      FROM delivery_routes rt
      JOIN warehouses w ON w.id = rt.origin_warehouse_id
      JOIN affected_regions r ON r.id = rt.destination_region_id
    `)
    .all() as Array<{
    id: string;
    route_code: string;
    route_name: string;
    destination_region_id: string;
    region_name: string;
    zone_code: string;
    distance_km: number;
    estimated_duration_min: number | null;
    road_source: string;
    status: RouteStatusCode;
    known_restrictions: string | null;
    weather_warning: string | null;
    unverified_sections: string | null;
    confidence: number;
    last_verified_at: string;
  }>;

  const affectedDeliveries = db
    .prepare(`
      SELECT d.id, d.delivery_code, d.status AS delivery_status, d.route_id,
             rt.route_code, rt.route_name, rt.status AS route_status, rt.destination_region_id
      FROM deliveries d
      JOIN delivery_routes rt ON rt.id = d.route_id
      WHERE d.status NOT IN ('delivered', 'cancelled')
        AND rt.status IN ('closed_verified_report', 'requires_manual_review', 'unverified')
    `)
    .all() as Array<{
    id: string;
    delivery_code: string;
    delivery_status: string;
    route_id: string;
    route_code: string;
    route_name: string;
    route_status: RouteStatusCode;
    destination_region_id: string;
  }>;

  const rerouteProposals = affectedDeliveries.map((del) => {
    const alt = routes.find(
      (r) =>
        r.destination_region_id === del.destination_region_id &&
        r.id !== del.route_id &&
        r.status !== 'closed_verified_report'
    );
    return {
      deliveryId: del.id,
      deliveryCode: del.delivery_code,
      impactedRouteCode: del.route_code,
      impactedStatusLabel: ROUTE_STATUS_LABELS[del.route_status],
      recommendedRouteId: alt?.id ?? null,
      recommendedRouteCode: alt?.route_code ?? null,
      recommendedRouteName: alt?.route_name ?? 'Requires manual boat/air dispatch review',
      recommendedStatusLabel: alt ? ROUTE_STATUS_LABELS[alt.status] : 'Requires manual review',
      etaMinutes: alt?.estimated_duration_min ?? null,
      safetyNote: 'Advisory only: route is NOT guaranteed safe; coordinator review required.',
    };
  });

  const closedCount = routes.filter((r) => r.status === 'closed_verified_report').length;
  const reviewCount = routes.filter((r) => r.status === 'requires_manual_review' || r.status === 'unverified').length;

  const reasoningSummary =
    rerouteProposals.length > 0
      ? `RouteShield flagged ${closedCount} verified road closure(s) and ${reviewCount} unverified/review routes impacting ${rerouteProposals.length} active delivery (${rerouteProposals.map((p) => p.deliveryCode).join(', ')}).`
      : `RouteShield audited ${routes.length} corridors (${closedCount} closed, ${reviewCount} requiring review); no active queued deliveries are currently blocked.`;

  return {
    agentId: 'route_shield',
    taskId,
    workflowId: ctx.workflowId,
    eventId: ctx.eventId,
    inputReferences: ['delivery_routes', 'deliveries', 'weather_observations'],
    output: {
      routeSummary: routes.map((r) => ({
        routeCode: r.route_code,
        status: r.status,
        statusLabel: ROUTE_STATUS_LABELS[r.status],
        distanceKm: r.distance_km,
        estimatedDurationMin: r.estimated_duration_min,
        confidence: r.confidence,
        unverifiedSections: r.unverified_sections,
        lastVerifiedAt: r.last_verified_at,
      })),
      rerouteProposals,
      safetyPolicy: 'RouteShield never declares an unverified route safe.',
    },
    reasoningSummary,
    confidence: 0.87,
    status: rerouteProposals.length > 0 ? 'awaiting_approval' : 'completed',
    timestamp: new Date().toISOString(),
    approvalRequired: rerouteProposals.length > 0,
  };
}
