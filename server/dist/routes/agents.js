import { Router } from 'express';
import { z } from 'zod';
import { answerAskReliefMind } from '../agents/askReliefMind.js';
import { orchestrateWorkflow, resolveAgentApproval } from '../agents/reliefMindOrchestrator.js';
import { getDb } from '../db/database.js';
import { requireAuth, requireRoles } from '../middleware/auth.js';
export const agentsRouter = Router();
agentsRouter.get('/', (_req, res) => {
    const db = getDb();
    const agents = db.prepare(`SELECT * FROM ai_agents ORDER BY codename ASC`).all();
    const tasks = db
        .prepare(`
      SELECT t.*, a.name AS agent_name
      FROM agent_tasks t
      JOIN ai_agents a ON a.id = t.agent_id
      ORDER BY t.created_at DESC LIMIT 30
    `)
        .all();
    const events = db.prepare(`SELECT * FROM agent_events ORDER BY created_at DESC LIMIT 20`).all();
    const messages = db
        .prepare(`
      SELECT m.*, fa.name AS from_agent_name, ta.name AS to_agent_name
      FROM agent_messages m
      JOIN ai_agents fa ON fa.id = m.from_agent_id
      JOIN ai_agents ta ON ta.id = m.to_agent_id
      ORDER BY m.created_at DESC LIMIT 30
    `)
        .all();
    const approvals = db
        .prepare(`
      SELECT ap.*, a.name AS agent_name
      FROM agent_approvals ap
      JOIN ai_agents a ON a.id = ap.agent_id
      ORDER BY CASE WHEN ap.status = 'pending' THEN 0 ELSE 1 END, ap.created_at DESC
    `)
        .all();
    res.json({ agents, tasks, events, messages, approvals });
});
agentsRouter.post('/run-workflow', requireAuth, requireRoles('emergency_admin', 'relief_coordinator'), (req, res) => {
    const schema = z.object({
        triggerType: z.enum([
            'WORKFLOW_A_DISASTER_DETECTION',
            'WORKFLOW_B_RELIEF_REQUEST',
            'WORKFLOW_C_DELIVERY_COORDINATION',
            'WORKFLOW_D_CONDITIONS_CHANGED',
        ]),
        payload: z.record(z.unknown()).optional(),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
        res.status(400).json({ error: 'Invalid workflow trigger', details: parsed.error.flatten() });
        return;
    }
    const result = orchestrateWorkflow({
        triggerType: parsed.data.triggerType,
        payload: parsed.data.payload ?? { manualTrigger: true },
        actorId: req.user.id,
        actorRole: req.user.role,
    });
    res.json(result);
});
agentsRouter.post('/approvals/:id/decide', requireAuth, requireRoles('emergency_admin', 'relief_coordinator'), (req, res) => {
    const schema = z.object({
        decision: z.enum(['approved', 'rejected']),
        reviewNotes: z.string().optional(),
        overrideQty: z.number().int().positive().optional(),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
        res.status(400).json({ error: 'Invalid decision payload', details: parsed.error.flatten() });
        return;
    }
    try {
        const result = resolveAgentApproval({
            approvalId: String(req.params.id),
            decision: parsed.data.decision,
            reviewerId: req.user.id,
            reviewerRole: req.user.role,
            reviewNotes: parsed.data.reviewNotes,
            overrideQty: parsed.data.overrideQty,
        });
        res.json(result);
    }
    catch (err) {
        res.status(400).json({ error: err instanceof Error ? err.message : 'Approval resolution failed' });
    }
});
agentsRouter.post('/ask', async (req, res) => {
    const q = z.string().min(2).max(500).safeParse(req.body?.question);
    if (!q.success) {
        res.status(400).json({ error: 'Please provide a question for ReliefMind' });
        return;
    }
    const response = await answerAskReliefMind(q.data);
    res.json(response);
});
