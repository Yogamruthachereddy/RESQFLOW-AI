import { v4 as uuidv4 } from 'uuid';
import { getDb } from '../db/database.js';
import { buildMultilingualNotification } from '../integrations/notificationAdapter.js';
import type { AgentContext, AgentResult } from './types.js';

export function runConnectAI(ctx: AgentContext): AgentResult {
  const db = getDb();
  const taskId = uuidv4();

  const pendingApprovals = (
    db.prepare(`SELECT COUNT(*) AS cnt FROM agent_approvals WHERE status = 'pending'`).get() as { cnt: number }
  ).cnt;

  const templateKey =
    ctx.triggerType.includes('ROUTE') || ctx.triggerType.includes('CLOSURE')
      ? 'route_reroute'
      : ctx.triggerType.includes('STOCK') || ctx.triggerType.includes('SHORTAGE')
      ? 'shortage_alert'
      : pendingApprovals > 0
      ? 'approval_reminder'
      : 'order_approved';

  const msg = buildMultilingualNotification(
    templateKey,
    `(${pendingApprovals} pending coordinator approval(s))`,
    `(${pendingApprovals} పెండింగ్ ఆమోదాలు)`,
    `(${pendingApprovals} लंबित अनुमोदन)`
  );

  // Persist notification in DB so coordinators see it immediately
  db.prepare(`
    INSERT INTO notifications (id, recipient_role, channel, language, title, message, severity)
    VALUES (?, 'relief_coordinator', 'in_app', 'en', ?, ?, ?)
  `).run(
    uuidv4(),
    `ConnectAI Dispatch (${ctx.triggerType})`,
    msg.en,
    pendingApprovals > 0 ? 'high' : 'moderate'
  );

  const reasoningSummary = `ConnectAI generated EN / TE / HI multilingual alerts for ${ctx.triggerType} and reminded coordinators of ${pendingApprovals} pending approval(s).`;

  return {
    agentId: 'connect_ai',
    taskId,
    workflowId: ctx.workflowId,
    eventId: ctx.eventId,
    inputReferences: ['agent_approvals', 'notifications'],
    output: {
      languagesSupported: ['en', 'te', 'hi'],
      messages: msg,
      pendingApprovalsCount: pendingApprovals,
    },
    reasoningSummary,
    confidence: 0.94,
    status: 'completed',
    timestamp: new Date().toISOString(),
    approvalRequired: false,
  };
}
