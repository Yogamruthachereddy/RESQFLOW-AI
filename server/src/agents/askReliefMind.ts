import { getDb } from '../db/database.js';
import { generateReasoningSummary } from '../integrations/llmAdapter.js';
import { evaluateFairShareAllocations } from './fairShare.js';
import { computeImpactSummary } from './impactIQ.js';
import { computeDemandForecast } from './needSignal.js';

export async function answerAskReliefMind(question: string): Promise<{
  answer: string;
  citations: string[];
  recommendedAction: string;
  provider: string;
}> {
  const db = getDb();
  const q = question.toLowerCase();

  const forecast = computeDemandForecast();
  const fairShare = evaluateFairShareAllocations();
  const impact = computeImpactSummary();

  const closedRoutes = db
    .prepare(`SELECT route_code, route_name, known_restrictions FROM delivery_routes WHERE status = 'closed_verified_report'`)
    .all() as Array<{ route_code: string; route_name: string; known_restrictions: string | null }>;

  const rerouteDeliveries = db
    .prepare(`SELECT delivery_code, status FROM deliveries WHERE status IN ('reroute_pending', 'delayed')`)
    .all() as Array<{ delivery_code: string; status: string }>;

  const underserved = db
    .prepare(`SELECT zone_code, name, population_affected, prior_assistance_count FROM affected_regions WHERE underserved_flag = 1 OR prior_assistance_count = 0`)
    .all() as Array<{ zone_code: string; name: string; population_affected: number; prior_assistance_count: number }>;

  const vehicles = db
    .prepare(`SELECT vehicle_code, name, capacity_units, status, water_ford_capable FROM vehicles`)
    .all() as Array<{ vehicle_code: string; name: string; capacity_units: number; status: string; water_ford_capable: number }>;

  const whStock = db
    .prepare(`
      SELECT w.code, w.name, i.category, i.item_name, i.available_qty, i.unit
      FROM inventory i JOIN warehouses w ON w.id = i.warehouse_id
      ORDER BY i.available_qty DESC
    `)
    .all() as Array<{ code: string; name: string; category: string; item_name: string; available_qty: number; unit: string }>;

  let deterministic = '';
  let citations: string[] = [];
  let recommendedAction = 'Review pending approvals in the Agent Collaboration Center.';

  if (q.includes('shortage') || q.includes('urgent supply')) {
    const top = forecast[0];
    const lowStock = whStock.filter((w) => w.available_qty < 200).slice(0, 3);
    deterministic = `Most urgent projected supply gap: ${top.itemName} — projected requirement ${top.totalProjectedRequirement} ${top.unit} (${top.submittedDemandQty} submitted + ${top.aiEstimatedDemandQty} AI-estimated) vs ${top.availableStockQty} available, leaving a deficit of ${top.supplyDeficit} ${top.unit} (${top.coveragePct}% coverage). Warehouse-level shortages: ${lowStock.map((l) => `${l.code} (${l.item_name}: ${l.available_qty} ${l.unit})`).join('; ') || 'None under 200 units'}.`;
    citations = ['NeedSignal Demand Forecast', 'StockWise Warehouse Ledger'];
    recommendedAction = `Accept incoming supplier offer or approve cross-warehouse dispatch from WH-HIGHLAND / WH-CENTRAL.`;
  } else if (q.includes('priorit') || q.includes('why')) {
    const topReq = fairShare[0];
    deterministic = topReq
      ? `Top prioritized request is ${topReq.requestCode} in ${topReq.regionName} with FairShare Score ${topReq.fairshareScore}/100. Breakdown: ${topReq.explanation}`
      : 'All critical requests are currently allocated or fulfilled.';
    citations = ['FairShare Allocation Engine', 'Relief Requests Queue'];
    recommendedAction = topReq ? `Approve pending allocation for ${topReq.requestCode} to reserve stock transactionally.` : 'Monitor incoming requests.';
  } else if (q.includes('warehouse') || q.includes('fulfil') || q.includes('fulfill')) {
    const topReq = fairShare[0];
    const rec = topReq?.recommendations[0];
    deterministic = rec && rec.selectedWarehouseCode
      ? `For ${topReq.requestCode} (${rec.itemName}, ${rec.unallocatedQty} needed), ${rec.selectedWarehouseCode} is best positioned with ${rec.availableAtWarehouse} units available, enabling a ${rec.recommendedQty}-unit reservation without dropping into negative stock.`
      : `WH-CENTRAL and WH-HIGHLAND hold the highest multi-category reserves across the basin.`;
    citations = ['StockWise Warehouse Inventory', 'FairShare Selector'];
    recommendedAction = `Reserve stock from ${rec?.selectedWarehouseCode ?? 'WH-HIGHLAND'} via coordinator approval.`;
  } else if (q.includes('road') || q.includes('closure') || q.includes('route') || q.includes('affected')) {
    deterministic = `Verified closed route(s): ${closedRoutes.map((r) => `${r.route_code} (${r.known_restrictions ?? 'closed'})`).join('; ') || 'None'}. Impacted delivery orders: ${rerouteDeliveries.map((d) => `${d.delivery_code} (${d.status})`).join(', ') || 'None'}. RouteShield recommends the Highland Bypass (27.6 km, Restricted) with a 4x4 vehicle, subject to manual coordinator approval.`;
    citations = ['RouteShield Corridor Audit', 'Active Deliveries'];
    recommendedAction = `Review and approve RouteShield reroute proposal for ${rerouteDeliveries[0]?.delivery_code ?? 'pending deliveries'}.`;
  } else if (q.includes('vehicle') || q.includes('unavailable') || q.includes('fleet')) {
    const avail = vehicles.filter((v) => v.status === 'available');
    const fordCapable = avail.filter((v) => v.water_ford_capable === 1);
    deterministic = `Currently ${avail.length} of ${vehicles.length} fleet vehicles are available (${fordCapable.length} water-ford capable: ${fordCapable.map((v) => `${v.vehicle_code} [${v.capacity_units} cap]`).join(', ')}). If one vehicle becomes unavailable, FleetSync shifts assignments to ${avail[0]?.vehicle_code ?? 'partner NGO transport'} with an estimated 15–25 min staging delay.`;
    citations = ['FleetSync Vehicle Registry', 'Delivery Queue'];
    recommendedAction = `Keep ${fordCapable[0]?.vehicle_code ?? 'VEH-4X4-07'} reserved for flooded Kaveri & Indra Nagar corridors.`;
  } else if (q.includes('underserved') || q.includes('neglect') || q.includes('region')) {
    deterministic = `${underserved.length} region(s) remain flagged as underserved: ${underserved.map((u) => `${u.name} (${u.zone_code}, ${u.population_affected.toLocaleString()} affected, ${u.prior_assistance_count} prior dispatches)`).join('; ') || 'None'}. Overall fulfillment: ${impact.fulfilledRequests}/${impact.totalRequests} requests fulfilled.`;
    citations = ['ImpactIQ Equity Tracker', 'FairShare Underserved Safeguard'];
    recommendedAction = `Prioritize pending allocations for ${underserved[0]?.name ?? 'Indra Nagar Riverbank'} to maintain regional fairness.`;
  } else {
    const topReq = fairShare[0];
    deterministic = `Operation Blue Horizon status: ${impact.openCriticalRequests} open critical requests, ${impact.completedDeliveries}/${impact.totalDeliveries} deliveries verified, ${impact.underservedZonesCount} underserved zones. Top priority is ${topReq?.requestCode ?? 'all clear'} (${topReq?.regionName ?? 'basin-wide'}). Top shortage is ${forecast[0]?.itemName} (${forecast[0]?.supplyDeficit} ${forecast[0]?.unit} deficit).`;
    citations = ['DisasterPulse', 'NeedSignal', 'StockWise', 'FairShare', 'ImpactIQ'];
  }

  const llmRes = await generateReasoningSummary({
    systemPrompt:
      'You are ReliefMind, the collaborative multi-agent coordinator for RESQFLOW AI. Answer concisely using ONLY the provided grounded operational facts. Never invent stock numbers or declare unverified routes safe.',
    userPrompt: `Question: ${question}\nGrounded Facts: ${deterministic}`,
    deterministicFallback: deterministic,
  });

  return {
    answer: llmRes.text,
    citations,
    recommendedAction,
    provider: llmRes.provider,
  };
}
