import { v4 as uuidv4 } from 'uuid';
import { getDb } from '../db/database.js';
import type { AgentContext, AgentResult } from './types.js';

export interface FairShareWeights {
  severityWeight: number;
  populationWeight: number;
  categoryWeight: number;
  waitTimeWeight: number;
  accessibilityWeight: number;
  underservedBoostWeight: number;
}

export const DEFAULT_FAIRSHARE_WEIGHTS: FairShareWeights = {
  severityWeight: 25,
  populationWeight: 20,
  categoryWeight: 18,
  waitTimeWeight: 15,
  accessibilityWeight: 10,
  underservedBoostWeight: 18,
};

export interface FairShareEvaluation {
  requestId: string;
  requestCode: string;
  regionName: string;
  zoneCode: string;
  urgency: string;
  affectedPeople: number;
  waitHours: number;
  underservedFlag: boolean;
  priorAssistanceCount: number;
  fairshareScore: number;
  scoreBreakdown: Record<string, number>;
  explanation: string;
  recommendations: Array<{
    requestItemId: string;
    category: string;
    itemName: string;
    unallocatedQty: number;
    recommendedQty: number;
    remainingUnmetQty: number;
    selectedWarehouseId: string | null;
    selectedWarehouseCode: string | null;
    selectedInventoryId: string | null;
    availableAtWarehouse: number;
  }>;
}

export function evaluateFairShareAllocations(weights: FairShareWeights = DEFAULT_FAIRSHARE_WEIGHTS): FairShareEvaluation[] {
  const db = getDb();

  const openRequests = db
    .prepare(`
      SELECT rr.*, ar.name AS region_name, ar.zone_code, ar.severity AS zone_severity,
             ar.accessibility_score, ar.prior_assistance_count, ar.underserved_flag
      FROM relief_requests rr
      JOIN affected_regions ar ON ar.id = rr.region_id
      WHERE rr.status IN ('pending', 'triaged', 'partially_fulfilled')
      ORDER BY rr.submitted_at ASC
    `)
    .all() as Array<{
    id: string;
    request_code: string;
    region_id: string;
    region_name: string;
    zone_code: string;
    zone_severity: string;
    urgency: string;
    affected_people: number;
    accessibility_score: number;
    prior_assistance_count: number;
    underserved_flag: number;
    submitted_at: string;
  }>;

  const sevFactorMap: Record<string, number> = { critical: 1.0, high: 0.78, moderate: 0.5, low: 0.25 };
  const criticalCats = new Set(['essential_medicines', 'drinking_water', 'first_aid_kits', 'food_packets', 'baby_care']);

  const results: FairShareEvaluation[] = [];

  for (const req of openRequests) {
    const items = db
      .prepare(`SELECT * FROM relief_request_items WHERE request_id = ?`)
      .all(req.id) as Array<{
      id: string;
      category: string;
      item_name: string;
      requested_qty: number;
      allocated_qty: number;
    }>;

    const openItems = items.filter((it) => it.requested_qty - it.allocated_qty > 0);
    if (openItems.length === 0) continue;

    const waitHours = Math.max(0.5, (Date.now() - new Date(req.submitted_at).getTime()) / 3600000);
    const sevPoints = Number(((sevFactorMap[req.urgency] ?? 0.5) * weights.severityWeight).toFixed(1));
    const popPoints = Number((Math.min(1, req.affected_people / 1500) * weights.populationWeight).toFixed(1));
    const hasCriticalCat = openItems.some((it) => criticalCats.has(it.category));
    const catPoints = Number(((hasCriticalCat ? 1 : 0.6) * weights.categoryWeight).toFixed(1));
    const waitPoints = Number((Math.min(1, waitHours / 6) * weights.waitTimeWeight).toFixed(1));
    const accessPoints = Number(((1 - req.accessibility_score) * weights.accessibilityWeight).toFixed(1));
    const underservedPoints = req.underserved_flag || req.prior_assistance_count === 0 ? weights.underservedBoostWeight : Math.max(0, 6 - req.prior_assistance_count * 2);

    const fairshareScore = Number(
      Math.min(100, sevPoints + popPoints + catPoints + waitPoints + accessPoints + underservedPoints).toFixed(1)
    );

    const recommendations = openItems.map((it) => {
      const unallocated = it.requested_qty - it.allocated_qty;
      const bestStock = db
        .prepare(`
          SELECT i.id AS inventory_id, i.available_qty, w.id AS warehouse_id, w.code AS warehouse_code
          FROM inventory i
          JOIN warehouses w ON w.id = i.warehouse_id
          WHERE i.category = ? AND i.available_qty > 0 AND w.status != 'offline'
          ORDER BY i.available_qty DESC
          LIMIT 1
        `)
        .get(it.category) as
        | { inventory_id: string; available_qty: number; warehouse_id: string; warehouse_code: string }
        | undefined;

      const recommendedQty = bestStock ? Math.min(unallocated, bestStock.available_qty) : 0;
      const remainingUnmetQty = Math.max(0, unallocated - recommendedQty);

      return {
        requestItemId: it.id,
        category: it.category,
        itemName: it.item_name,
        unallocatedQty: unallocated,
        recommendedQty,
        remainingUnmetQty,
        selectedWarehouseId: bestStock?.warehouse_id ?? null,
        selectedWarehouseCode: bestStock?.warehouse_code ?? null,
        selectedInventoryId: bestStock?.inventory_id ?? null,
        availableAtWarehouse: bestStock?.available_qty ?? 0,
      };
    });

    const equityNote =
      req.underserved_flag || req.prior_assistance_count === 0
        ? `Includes +${underservedPoints} equity safeguard boost because ${req.region_name} has ${req.prior_assistance_count} prior deliveries.`
        : `Balanced against ${req.prior_assistance_count} prior deliveries to prevent regional neglect.`;

    const explanation = `FairShare Score ${fairshareScore}/100 (Severity ${sevPoints}, Population ${popPoints}, Criticality ${catPoints}, Wait ${waitPoints}, Access Challenge ${accessPoints}, Equity ${underservedPoints}). ${equityNote}`;

    results.push({
      requestId: req.id,
      requestCode: req.request_code,
      regionName: req.region_name,
      zoneCode: req.zone_code,
      urgency: req.urgency,
      affectedPeople: req.affected_people,
      waitHours: Number(waitHours.toFixed(1)),
      underservedFlag: Boolean(req.underserved_flag),
      priorAssistanceCount: req.prior_assistance_count,
      fairshareScore,
      scoreBreakdown: {
        severity: sevPoints,
        population: popPoints,
        criticality: catPoints,
        waitTime: waitPoints,
        accessibility: accessPoints,
        equitySafeguard: underservedPoints,
      },
      explanation,
      recommendations,
    });
  }

  return results.sort((a, b) => b.fairshareScore - a.fairshareScore);
}

export function runFairShare(ctx: AgentContext): AgentResult {
  const taskId = uuidv4();
  const evaluations = evaluateFairShareAllocations();
  const top = evaluations[0];

  const reasoningSummary = top
    ? `FairShare scored ${evaluations.length} open relief requests using equity-weighted criteria (zero protected attributes). Top priority: ${top.requestCode} in ${top.regionName} (Score ${top.fairshareScore}/100).`
    : `FairShare evaluated request queue: all current requests are allocated or fulfilled.`;

  return {
    agentId: 'fair_share',
    taskId,
    workflowId: ctx.workflowId,
    eventId: ctx.eventId,
    inputReferences: ['relief_requests', 'affected_regions', 'inventory'],
    output: {
      evaluatedCount: evaluations.length,
      topPriority: top ?? null,
      evaluations: evaluations.slice(0, 6),
      fairnessPolicy: 'Deterministic multi-criteria scoring; no protected personal characteristics used.',
    },
    reasoningSummary,
    confidence: 0.93,
    status: evaluations.length > 0 ? 'awaiting_approval' : 'completed',
    timestamp: new Date().toISOString(),
    approvalRequired: evaluations.length > 0,
  };
}
