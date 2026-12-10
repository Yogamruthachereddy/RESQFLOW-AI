import { v4 as uuidv4 } from 'uuid';
import { computeImpactSummary } from '../agents/impactIQ.js';
import { computeDemandForecast } from '../agents/needSignal.js';
import { orchestrateWorkflow } from '../agents/reliefMindOrchestrator.js';
import { getDb, writeAuditLog } from '../db/database.js';
import { seedOperationBlueHorizon } from '../db/seed.js';
import { wsHub } from '../realtime/wsHub.js';

export type SimulationScenarioType =
  | 'rainfall_increases'
  | 'new_region_affected'
  | 'warehouse_low_water'
  | 'vehicle_unavailable'
  | 'road_closure'
  | 'demand_spike'
  | 'supplier_stock_added';

export interface TwinMetrics {
  totalReliefRequests: number;
  potentiallyFulfilledRequests: number;
  unmetDemandUnits: number;
  availableInventoryUnits: number;
  vehiclesRequired: number;
  estimatedDeliveryDelayMin: number;
  regionalDistributionBalancePct: number;
}

export function captureTwinMetrics(): TwinMetrics {
  const db = getDb();
  const impact = computeImpactSummary();
  const forecast = computeDemandForecast();
  const unmet = forecast.reduce((s, f) => s + f.supplyDeficit, 0);

  const availVehicles = (
    db.prepare(`SELECT COUNT(*) AS cnt FROM vehicles WHERE status IN ('available', 'assigned', 'in_transit')`).get() as {
      cnt: number;
    }
  ).cnt;

  const delayedCount = (
    db.prepare(`SELECT COUNT(*) AS cnt FROM deliveries WHERE status IN ('delayed', 'reroute_pending')`).get() as {
      cnt: number;
    }
  ).cnt;

  const regions = db
    .prepare(`SELECT prior_assistance_count, underserved_flag FROM affected_regions`)
    .all() as Array<{ prior_assistance_count: number; underserved_flag: number }>;

  const servedCount = regions.filter((r) => r.prior_assistance_count > 0).length;
  const balancePct = regions.length > 0 ? Math.round((servedCount / regions.length) * 100) : 100;

  const potentiallyFulfilled = Math.min(
    impact.totalRequests,
    impact.fulfilledRequests + Math.floor(availVehicles * 0.8)
  );

  return {
    totalReliefRequests: impact.totalRequests,
    potentiallyFulfilledRequests: potentiallyFulfilled,
    unmetDemandUnits: unmet,
    availableInventoryUnits: impact.totalAvailableStock,
    vehiclesRequired: Math.max(1, impact.unresolvedRequests - Math.floor(availVehicles / 2) + 2),
    estimatedDeliveryDelayMin: delayedCount * 18 + 12,
    regionalDistributionBalancePct: balancePct,
  };
}

const SCENARIO_TITLES: Record<SimulationScenarioType, string> = {
  rainfall_increases: 'Rainfall Intensifies (+28 mm/hr Squall)',
  new_region_affected: 'New Zone Escalation (Marigold Coastal Surge)',
  warehouse_low_water: 'WH-CENTRAL Drinking Water Depletion (-1,800 Jerrycans)',
  vehicle_unavailable: 'Vehicle Mechanical Breakdown (VEH-4X4-02 Offline)',
  road_closure: 'Reported Road Closure (River Embankment Rd)',
  demand_spike: 'Sudden Evacuation Demand Spike (+900 Affected)',
  supplier_stock_added: 'Emergency Supplier Resupply (+1,400 Water, +500 Meds)',
};

export function executeSimulationOrJudgeTrigger(params: {
  scenarioType: SimulationScenarioType;
  applyToLiveDemoState: boolean;
  actorId?: string | null;
  actorRole?: string;
}) {
  const db = getDb();
  const baseline = captureTwinMetrics();
  const simulationId = uuidv4();
  const name = SCENARIO_TITLES[params.scenarioType];

  if (params.applyToLiveDemoState) {
    // Mutate live demo records cleanly so judges see every dashboard, map, and agent react!
    switch (params.scenarioType) {
      case 'rainfall_increases': {
        db.prepare(`
          UPDATE weather_observations
          SET rainfall_mm_hr = ROUND(rainfall_mm_hr + 28.5, 1),
              wind_speed_kmh = ROUND(wind_speed_kmh + 14.0, 1),
              forecast_summary = 'SIMULATED ESCALATION: Heavy squall band intensified rainfall by +28.5 mm/hr.',
              observed_at = datetime('now')
        `).run();
        db.prepare(`
          UPDATE affected_regions SET flood_depth_m = ROUND(flood_depth_m + 0.45, 2), severity = 'critical'
          WHERE zone_code IN ('Z1-KAV', 'Z2-IND')
        `).run();
        break;
      }
      case 'new_region_affected': {
        db.prepare(`
          UPDATE affected_regions
          SET severity = 'critical',
              population_affected = population_affected + 3400,
              flood_depth_m = ROUND(flood_depth_m + 0.7, 2),
              underserved_flag = 1
          WHERE zone_code = 'Z4-MAR'
        `).run();
        break;
      }
      case 'warehouse_low_water': {
        db.prepare(`
          UPDATE inventory
          SET available_qty = MAX(120, available_qty - 1800),
              updated_at = datetime('now')
          WHERE category = 'drinking_water'
            AND warehouse_id = (SELECT id FROM warehouses WHERE code = 'WH-CENTRAL')
        `).run();
        db.prepare(`UPDATE warehouses SET status = 'low_stock' WHERE code = 'WH-CENTRAL'`).run();
        break;
      }
      case 'vehicle_unavailable': {
        const targetVeh = db
          .prepare(`SELECT id FROM vehicles WHERE status IN ('available', 'in_transit') ORDER BY vehicle_code ASC LIMIT 1`)
          .get() as { id: string } | undefined;
        if (targetVeh) {
          db.prepare(`UPDATE vehicles SET status = 'unavailable' WHERE id = ?`).run(targetVeh.id);
          db.prepare(`
            UPDATE deliveries SET status = 'delayed', eta_minutes = COALESCE(eta_minutes, 25) + 35
            WHERE vehicle_id = ? AND status NOT IN ('delivered', 'cancelled')
          `).run(targetVeh.id);
        }
        break;
      }
      case 'road_closure': {
        db.prepare(`
          UPDATE delivery_routes
          SET status = 'closed_verified_report',
              known_restrictions = 'SIMULATED CLOSURE: Embankment culvert washout reported by field unit.',
              estimated_duration_min = NULL,
              last_verified_at = datetime('now')
          WHERE route_code = 'RTE-WH1-Z2-EMB'
        `).run();
        db.prepare(`
          UPDATE deliveries
          SET status = 'reroute_pending'
          WHERE route_id = (SELECT id FROM delivery_routes WHERE route_code = 'RTE-WH1-Z2-EMB')
            AND status NOT IN ('delivered', 'cancelled')
        `).run();
        break;
      }
      case 'demand_spike': {
        const zone = db.prepare(`SELECT id FROM affected_regions WHERE zone_code = 'Z2-IND'`).get() as { id: string };
        const inc = db.prepare(`SELECT id FROM disaster_incidents LIMIT 1`).get() as { id: string };
        const reqId = uuidv4();
        const code = `REQ-SIM-${Math.floor(400 + Math.random() * 599)}`;
        db.prepare(`
          INSERT INTO relief_requests (id, request_code, incident_id, region_id, requester_name, location_label, lat, lng, affected_people, urgency, status, preferred_language, notes, priority_score, priority_explanation)
          VALUES (?, ?, ?, ?, 'Simulated Surge Camp', 'Indra Nagar Surge Sector', 17.033, 81.844, 900, 'critical', 'pending', 'en', 'Simulated demand surge triggered by live scenario.', 97.5, 'Surge priority 97.5 due to sudden displacement.')
        `).run(reqId, code, inc.id, zone.id);
        db.prepare(`
          INSERT INTO relief_request_items (id, request_id, category, item_name, unit, requested_qty)
          VALUES (?, ?, 'drinking_water', 'Drinking Water (10L Jerrycan)', 'jerrycans', 500)
        `).run(uuidv4(), reqId);
        break;
      }
      case 'supplier_stock_added': {
        db.prepare(`
          UPDATE inventory
          SET available_qty = available_qty + 1400, updated_at = datetime('now')
          WHERE category = 'drinking_water' AND warehouse_id = (SELECT id FROM warehouses WHERE code = 'WH-EAST')
        `).run();
        db.prepare(`
          UPDATE inventory
          SET available_qty = available_qty + 500, updated_at = datetime('now')
          WHERE category = 'essential_medicines' AND warehouse_id = (SELECT id FROM warehouses WHERE code = 'WH-NORTH')
        `).run();
        db.prepare(`UPDATE warehouses SET status = 'operational' WHERE code IN ('WH-EAST', 'WH-NORTH')`).run();
        break;
      }
    }
  }

  // Trigger ReliefMind Multi-Agent Orchestrator
  const workflowResult = orchestrateWorkflow({
    triggerType: 'JUDGE_SIMULATION_TRIGGER',
    payload: { scenarioType: params.scenarioType, isSimulation: true },
    actorId: params.actorId,
    actorRole: params.actorRole,
  });

  const projected = params.applyToLiveDemoState
    ? captureTwinMetrics()
    : computeVirtualProjection(baseline, params.scenarioType);

  db.prepare(`
    INSERT INTO simulations (id, name, scenario_type, is_simulation, baseline_metrics, projected_metrics, created_by)
    VALUES (?, ?, ?, 1, ?, ?, ?)
  `).run(simulationId, name, params.scenarioType, JSON.stringify(baseline), JSON.stringify(projected), params.actorId ?? null);

  // Build 8-step interactive timeline for ReliefTwin time slider replay
  const insertSimEvt = db.prepare(`
    INSERT INTO simulation_events (id, simulation_id, step_order, agent_id, event_title, event_detail, metrics_snapshot, simulated_timestamp)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?)
  `);

  const baseTime = Date.now();
  workflowResult.results.forEach((res, idx) => {
    const progress = (idx + 1) / workflowResult.results.length;
    const interpolated: TwinMetrics = {
      totalReliefRequests: Math.round(baseline.totalReliefRequests + (projected.totalReliefRequests - baseline.totalReliefRequests) * progress),
      potentiallyFulfilledRequests: Math.round(baseline.potentiallyFulfilledRequests + (projected.potentiallyFulfilledRequests - baseline.potentiallyFulfilledRequests) * progress),
      unmetDemandUnits: Math.round(baseline.unmetDemandUnits + (projected.unmetDemandUnits - baseline.unmetDemandUnits) * progress),
      availableInventoryUnits: Math.round(baseline.availableInventoryUnits + (projected.availableInventoryUnits - baseline.availableInventoryUnits) * progress),
      vehiclesRequired: Math.round(baseline.vehiclesRequired + (projected.vehiclesRequired - baseline.vehiclesRequired) * progress),
      estimatedDeliveryDelayMin: Math.round(baseline.estimatedDeliveryDelayMin + (projected.estimatedDeliveryDelayMin - baseline.estimatedDeliveryDelayMin) * progress),
      regionalDistributionBalancePct: Math.round(baseline.regionalDistributionBalancePct + (projected.regionalDistributionBalancePct - baseline.regionalDistributionBalancePct) * progress),
    };
    insertSimEvt.run(
      uuidv4(),
      simulationId,
      idx + 1,
      res.agentId,
      `[SIMULATION] ${res.agentId.toUpperCase()} Reaction`,
      res.reasoningSummary,
      JSON.stringify(interpolated),
      new Date(baseTime + idx * 15 * 60000).toISOString()
    );
  });

  writeAuditLog({
    actorProfileId: params.actorId ?? null,
    actorRole: params.actorRole ?? 'simulation_engine',
    action: 'SIMULATION_EXECUTED',
    entityType: 'simulation',
    entityId: simulationId,
    details: { scenarioType: params.scenarioType, applyToLiveDemoState: params.applyToLiveDemoState, baseline, projected },
  });

  wsHub.broadcast({
    type: 'simulation_executed',
    timestamp: new Date().toISOString(),
    payload: { simulationId, scenarioType: params.scenarioType, name, baseline, projected, workflowId: workflowResult.workflowId },
  });

  return {
    simulationId,
    name,
    scenarioType: params.scenarioType,
    isSimulation: true,
    disclaimer: 'SIMULATION OUTPUT ONLY — Not an actual live weather forecast or physical road guarantee.',
    baseline,
    projected,
    workflow: workflowResult,
  };
}

function computeVirtualProjection(baseline: TwinMetrics, scenario: SimulationScenarioType): TwinMetrics {
  const next = { ...baseline };
  switch (scenario) {
    case 'rainfall_increases':
      next.unmetDemandUnits += 420;
      next.estimatedDeliveryDelayMin += 24;
      next.vehiclesRequired += 2;
      break;
    case 'new_region_affected':
      next.totalReliefRequests += 2;
      next.unmetDemandUnits += 650;
      next.regionalDistributionBalancePct = Math.max(20, next.regionalDistributionBalancePct - 15);
      next.vehiclesRequired += 2;
      break;
    case 'warehouse_low_water':
      next.availableInventoryUnits = Math.max(0, next.availableInventoryUnits - 1800);
      next.unmetDemandUnits += 750;
      break;
    case 'vehicle_unavailable':
      next.vehiclesRequired += 1;
      next.estimatedDeliveryDelayMin += 30;
      next.potentiallyFulfilledRequests = Math.max(0, next.potentiallyFulfilledRequests - 1);
      break;
    case 'road_closure':
      next.estimatedDeliveryDelayMin += 26;
      break;
    case 'demand_spike':
      next.totalReliefRequests += 1;
      next.unmetDemandUnits += 500;
      break;
    case 'supplier_stock_added':
      next.availableInventoryUnits += 1900;
      next.unmetDemandUnits = Math.max(0, next.unmetDemandUnits - 900);
      next.potentiallyFulfilledRequests += 2;
      break;
  }
  return next;
}

export function resetOperationBlueHorizon(actorId?: string | null, actorRole?: string) {
  seedOperationBlueHorizon(true);
  writeAuditLog({
    actorProfileId: actorId ?? null,
    actorRole: actorRole ?? 'emergency_admin',
    action: 'DEMO_RESET_BLUE_HORIZON',
    entityType: 'disaster_incident',
    entityId: 'INC-BH-2026',
    details: { message: 'Operation Blue Horizon reset to clean baseline.' },
  });
  wsHub.broadcast({
    type: 'simulation_executed',
    timestamp: new Date().toISOString(),
    payload: { reset: true },
  });
  return { reset: true };
}
