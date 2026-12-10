import { v4 as uuidv4 } from 'uuid';
import { getDb, writeAuditLog } from '../db/database.js';
import { wsHub } from '../realtime/wsHub.js';
import { reserveAllocationAtomic } from '../services/inventoryService.js';
import { runConnectAI } from './connectAI.js';
import { runDisasterPulse } from './disasterPulse.js';
import { evaluateFairShareAllocations, runFairShare } from './fairShare.js';
import { runFleetSync } from './fleetSync.js';
import { runImpactIQ } from './impactIQ.js';
import { runNeedSignal } from './needSignal.js';
import { runRouteShield } from './routeShield.js';
import { runStockWise } from './stockWise.js';
import type { AgentContext, AgentId, AgentResult } from './types.js';

export type WorkflowTriggerType =
  | 'WORKFLOW_A_DISASTER_DETECTION'
  | 'WORKFLOW_B_RELIEF_REQUEST'
  | 'WORKFLOW_C_DELIVERY_COORDINATION'
  | 'WORKFLOW_D_CONDITIONS_CHANGED'
  | 'JUDGE_SIMULATION_TRIGGER';

const AGENT_RUNNERS: Record<AgentId, (ctx: AgentContext) => AgentResult> = {
  disaster_pulse: runDisasterPulse,
  need_signal: runNeedSignal,
  stock_wise: runStockWise,
  route_shield: runRouteShield,
  fleet_sync: runFleetSync,
  fair_share: runFairShare,
  connect_ai: runConnectAI,
  impact_iq: runImpactIQ,
};

function selectAgentsForWorkflow(trigger: WorkflowTriggerType): AgentId[] {
  switch (trigger) {
    case 'WORKFLOW_A_DISASTER_DETECTION':
      return ['disaster_pulse', 'need_signal', 'stock_wise', 'fair_share', 'route_shield', 'connect_ai', 'impact_iq'];
    case 'WORKFLOW_B_RELIEF_REQUEST':
      return ['need_signal', 'stock_wise', 'fair_share', 'connect_ai'];
    case 'WORKFLOW_C_DELIVERY_COORDINATION':
      return ['fleet_sync', 'route_shield', 'connect_ai', 'impact_iq'];
    case 'WORKFLOW_D_CONDITIONS_CHANGED':
      return ['disaster_pulse', 'route_shield', 'fleet_sync', 'stock_wise', 'fair_share', 'connect_ai', 'impact_iq'];
    case 'JUDGE_SIMULATION_TRIGGER':
    default:
      return ['disaster_pulse', 'need_signal', 'stock_wise', 'fair_share', 'route_shield', 'fleet_sync', 'connect_ai', 'impact_iq'];
  }
}

function executeWithRetry(agentId: AgentId, ctx: AgentContext, maxRetries = 2): AgentResult {
  let attempt = 0;
  let lastErr: unknown = null;
  while (attempt <= maxRetries) {
    try {
      const res = AGENT_RUNNERS[agentId](ctx);
      res.retryCount = attempt;
      return res;
    } catch (err) {
      lastErr = err;
      attempt += 1;
    }
  }
  return {
    agentId,
    taskId: uuidv4(),
    workflowId: ctx.workflowId,
    eventId: ctx.eventId,
    inputReferences: [],
    output: {},
    reasoningSummary: `Agent ${agentId} failed after ${maxRetries} retries: ${lastErr instanceof Error ? lastErr.message : 'Unknown error'}`,
    confidence: 0,
    status: 'failed',
    timestamp: new Date().toISOString(),
    approvalRequired: false,
    retryCount: maxRetries,
    errorState: lastErr instanceof Error ? lastErr.message : 'Unknown error',
  };
}

export function orchestrateWorkflow(params: {
  triggerType: WorkflowTriggerType;
  payload: Record<string, unknown>;
  actorId?: string | null;
  actorRole?: string;
}): {
  workflowId: string;
  eventId: string;
  results: AgentResult[];
  createdApprovals: Array<{ id: string; title: string; actionType: string }>;
  conflictsDetected: string[];
} {
  const db = getDb();
  const workflowId = uuidv4();
  const eventId = uuidv4();
  const agents = selectAgentsForWorkflow(params.triggerType);

  db.prepare(`
    INSERT INTO agent_events (id, workflow_id, event_type, source_agent_id, payload_json)
    VALUES (?, ?, ?, ?, ?)
  `).run(eventId, workflowId, params.triggerType, agents[0] ?? 'disaster_pulse', JSON.stringify(params.payload));

  const ctx: AgentContext = {
    workflowId,
    eventId,
    triggerType: params.triggerType,
    payload: params.payload,
  };

  const results: AgentResult[] = [];
  const createdApprovals: Array<{ id: string; title: string; actionType: string }> = [];
  const conflictsDetected: string[] = [];

  for (let i = 0; i < agents.length; i++) {
    const agentId = agents[i];
    const res = executeWithRetry(agentId, ctx);
    results.push(res);

    // Persist task
    db.prepare(`
      INSERT INTO agent_tasks (id, workflow_id, event_id, agent_id, input_references, output_json, reasoning_summary, confidence, status, retry_count, error_state, approval_required)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      res.taskId,
      workflowId,
      eventId,
      agentId,
      JSON.stringify(res.inputReferences),
      JSON.stringify(res.output),
      res.reasoningSummary,
      res.confidence,
      res.status,
      res.retryCount ?? 0,
      res.errorState ?? null,
      res.approvalRequired ? 1 : 0
    );

    // Update live ai_agents card state
    db.prepare(`
      UPDATE ai_agents
      SET status = ?,
          current_task = ?,
          last_execution_at = ?,
          last_output_summary = ?,
          confidence = ?,
          updated_at = datetime('now')
      WHERE id = ?
    `).run(
      res.approvalRequired ? 'awaiting_approval' : res.status === 'failed' ? 'error' : 'completed',
      `${params.triggerType}: Step ${i + 1}/${agents.length}`,
      res.timestamp,
      res.reasoningSummary,
      res.confidence,
      agentId
    );

    // Record structured inter-agent handoff message
    if (i > 0) {
      const prevAgent = agents[i - 1];
      db.prepare(`
        INSERT INTO agent_messages (id, workflow_id, from_agent_id, to_agent_id, message_type, summary, payload_json)
        VALUES (?, ?, ?, ?, ?, ?, ?)
      `).run(
        uuidv4(),
        workflowId,
        prevAgent,
        agentId,
        'HANDOFF',
        `${prevAgent} -> ${agentId}: ${res.reasoningSummary.slice(0, 140)}`,
        JSON.stringify({ eventId, taskId: res.taskId })
      );
    }

    // Create pending human approvals for FairShare allocations if not already pending
    if (agentId === 'fair_share' && params.triggerType !== 'WORKFLOW_C_DELIVERY_COORDINATION') {
      const evaluations = evaluateFairShareAllocations();
      for (const ev of evaluations.slice(0, 2)) {
        for (const rec of ev.recommendations) {
          if (rec.recommendedQty <= 0 || !rec.selectedWarehouseId || !rec.selectedInventoryId) continue;
          const existingAlloc = db
            .prepare(
              `SELECT id FROM supply_allocations WHERE request_item_id = ? AND warehouse_id = ? AND status IN ('pending', 'approved')`
            )
            .get(rec.requestItemId, rec.selectedWarehouseId) as { id: string } | undefined;

          if (!existingAlloc) {
            const allocId = uuidv4();
            db.prepare(`
              INSERT INTO supply_allocations (id, request_id, request_item_id, warehouse_id, inventory_id, recommended_qty, approved_qty, fairshare_score, explanation, status)
              VALUES (?, ?, ?, ?, ?, ?, 0, ?, ?, 'pending')
            `).run(
              allocId,
              ev.requestId,
              rec.requestItemId,
              rec.selectedWarehouseId,
              rec.selectedInventoryId,
              rec.recommendedQty,
              ev.fairshareScore,
              ev.explanation
            );

            const approvalId = uuidv4();
            const title = `Approve ${rec.recommendedQty} ${rec.itemName} for ${ev.requestCode} (${ev.regionName})`;
            db.prepare(`
              INSERT INTO agent_approvals (id, workflow_id, task_id, agent_id, action_type, target_entity_type, target_entity_id, title, explanation, recommended_payload, status)
              VALUES (?, ?, ?, 'fair_share', 'inventory_allocation', 'supply_allocation', ?, ?, ?, ?, 'pending')
            `).run(
              approvalId,
              workflowId,
              res.taskId,
              allocId,
              title,
              ev.explanation,
              JSON.stringify({
                allocationId: allocId,
                requestId: ev.requestId,
                requestItemId: rec.requestItemId,
                warehouseId: rec.selectedWarehouseId,
                inventoryId: rec.selectedInventoryId,
                qty: rec.recommendedQty,
              })
            );
            createdApprovals.push({ id: approvalId, title, actionType: 'inventory_allocation' });
          }
        }
      }
    }

    // Create pending human approvals for RouteShield reroute proposals if not already pending
    if (agentId === 'route_shield') {
      const proposals = (res.output as { rerouteProposals?: Array<Record<string, unknown>> }).rerouteProposals ?? [];
      for (const prop of proposals) {
        const delId = String(prop.deliveryId);
        const existingApp = db
          .prepare(`SELECT id FROM agent_approvals WHERE target_entity_id = ? AND action_type = 'route_reroute' AND status = 'pending'`)
          .get(delId) as { id: string } | undefined;
        if (!existingApp && prop.recommendedRouteId) {
          const approvalId = uuidv4();
          const title = `Approve RouteShield Reroute for ${String(prop.deliveryCode)}`;
          const explanation = `Corridor ${String(prop.impactedRouteCode)} is ${String(prop.impactedStatusLabel)}. Recommended bypass: ${String(prop.recommendedRouteName)} (${String(prop.recommendedStatusLabel)}). Advisory only — requires coordinator approval.`;
          db.prepare(`
            INSERT INTO agent_approvals (id, workflow_id, task_id, agent_id, action_type, target_entity_type, target_entity_id, title, explanation, recommended_payload, status)
            VALUES (?, ?, ?, 'route_shield', 'route_reroute', 'delivery', ?, ?, ?, ?, 'pending')
          `).run(
            approvalId,
            workflowId,
            res.taskId,
            delId,
            title,
            explanation,
            JSON.stringify(prop)
          );
          createdApprovals.push({ id: approvalId, title, actionType: 'route_reroute' });
        }
      }
    }
  }

  // Conflict validation: warn if a pending allocation uses a warehouse whose route to destination is closed
  const closedOriginPairs = db
    .prepare(`SELECT origin_warehouse_id, destination_region_id, route_code FROM delivery_routes WHERE status = 'closed_verified_report'`)
    .all() as Array<{ origin_warehouse_id: string; destination_region_id: string; route_code: string }>;

  const pendingAllocs = db
    .prepare(`
      SELECT sa.id, sa.warehouse_id, rr.region_id, rr.request_code
      FROM supply_allocations sa
      JOIN relief_requests rr ON rr.id = sa.request_id
      WHERE sa.status = 'pending'
    `)
    .all() as Array<{ id: string; warehouse_id: string; region_id: string; request_code: string }>;

  for (const pa of pendingAllocs) {
    const clash = closedOriginPairs.find(
      (c) => c.origin_warehouse_id === pa.warehouse_id && c.destination_region_id === pa.region_id
    );
    if (clash) {
      conflictsDetected.push(
        `Conflict: Pending allocation for ${pa.request_code} uses a warehouse connected via closed route ${clash.route_code}; RouteShield bypass or alternate depot advised.`
      );
    }
  }

  writeAuditLog({
    actorProfileId: params.actorId ?? null,
    actorRole: params.actorRole ?? 'relief_mind_orchestrator',
    action: `WORKFLOW_${params.triggerType}`,
    entityType: 'workflow',
    entityId: workflowId,
    details: { eventId, agentsExecuted: agents, createdApprovals: createdApprovals.length, conflictsDetected },
  });

  wsHub.broadcast({
    type: 'workflow_completed',
    timestamp: new Date().toISOString(),
    payload: {
      workflowId,
      triggerType: params.triggerType,
      agentsExecuted: agents,
      createdApprovals,
      conflictsDetected,
    },
  });

  return { workflowId, eventId, results, createdApprovals, conflictsDetected };
}

export function resolveAgentApproval(params: {
  approvalId: string;
  decision: 'approved' | 'rejected';
  reviewerId: string;
  reviewerRole: string;
  reviewNotes?: string;
  overrideQty?: number;
}) {
  const db = getDb();
  const app = db.prepare(`SELECT * FROM agent_approvals WHERE id = ?`).get(params.approvalId) as
    | {
        id: string;
        workflow_id: string;
        action_type: string;
        target_entity_type: string;
        target_entity_id: string;
        recommended_payload: string;
        status: string;
        title: string;
      }
    | undefined;

  if (!app) throw new Error('Approval record not found');
  if (app.status !== 'pending') {
    throw new Error(`Approval already ${app.status}`);
  }

  const payload = JSON.parse(app.recommended_payload) as Record<string, unknown>;
  let executionResult: Record<string, unknown> = {};

  if (params.decision === 'approved') {
    if (app.action_type === 'inventory_allocation') {
      executionResult = reserveAllocationAtomic({
        allocationId: String(payload.allocationId ?? app.target_entity_id),
        reviewerId: params.reviewerId,
        reviewerRole: params.reviewerRole,
        overrideQty: params.overrideQty,
      });
    } else if (app.action_type === 'route_reroute') {
      const deliveryId = String(payload.deliveryId ?? app.target_entity_id);
      const newRouteId = String(payload.newRouteId);
      const newVehicleId = payload.newVehicleId ? String(payload.newVehicleId) : null;
      const newDriverId = payload.newDriverId ? String(payload.newDriverId) : null;
      const eta = payload.etaMinutes ? Number(payload.etaMinutes) : 45;

      db.prepare(`
        UPDATE deliveries
        SET route_id = ?,
            vehicle_id = COALESCE(?, vehicle_id),
            driver_id = COALESCE(?, driver_id),
            status = 'in_transit',
            eta_minutes = ?,
            dispatched_at = COALESCE(dispatched_at, datetime('now')),
            updated_at = datetime('now')
        WHERE id = ?
      `).run(newRouteId, newVehicleId, newDriverId, eta, deliveryId);

      if (newVehicleId) {
        db.prepare(`UPDATE vehicles SET status = 'in_transit', updated_at = datetime('now') WHERE id = ?`).run(newVehicleId);
      }

      db.prepare(`
        INSERT INTO delivery_events (id, delivery_id, stage, description, actor_profile_id)
        VALUES (?, ?, 'route_reroute_approved', ?, ?)
      `).run(
        uuidv4(),
        deliveryId,
        `Coordinator approved RouteShield bypass to ${String(payload.recommendedRouteName ?? 'alternate route')}. Driver notified.`,
        params.reviewerId
      );

      executionResult = { deliveryId, newRouteId, status: 'in_transit', etaMinutes: eta };
    } else if (app.action_type === 'vehicle_dispatch') {
      const deliveryId = String(payload.deliveryId ?? app.target_entity_id);
      db.prepare(`
        UPDATE deliveries
        SET status = 'in_transit', dispatched_at = datetime('now'), updated_at = datetime('now')
        WHERE id = ?
      `).run(deliveryId);
      executionResult = { deliveryId, status: 'in_transit' };
    }
  } else {
    if (app.action_type === 'inventory_allocation') {
      db.prepare(`
        UPDATE supply_allocations
        SET status = 'rejected', reviewed_by = ?, reviewed_at = datetime('now'), updated_at = datetime('now')
        WHERE id = ? AND status = 'pending'
      `).run(params.reviewerId, String(payload.allocationId ?? app.target_entity_id));
    }
  }

  db.prepare(`
    UPDATE agent_approvals
    SET status = ?,
        reviewed_by = ?,
        review_notes = ?,
        reviewed_at = datetime('now'),
        updated_at = datetime('now')
    WHERE id = ?
  `).run(params.decision, params.reviewerId, params.reviewNotes ?? null, app.id);

  writeAuditLog({
    actorProfileId: params.reviewerId,
    actorRole: params.reviewerRole,
    action: `APPROVAL_${params.decision.toUpperCase()}`,
    entityType: 'agent_approval',
    entityId: app.id,
    details: { title: app.title, actionType: app.action_type, executionResult },
  });

  wsHub.broadcast({
    type: 'approval_resolved',
    timestamp: new Date().toISOString(),
    payload: { approvalId: app.id, decision: params.decision, actionType: app.action_type, executionResult },
  });

  return { approvalId: app.id, decision: params.decision, executionResult };
}
