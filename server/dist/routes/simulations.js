import { Router } from 'express';
import { z } from 'zod';
import { getDb } from '../db/database.js';
import { requireAuth, requireRoles } from '../middleware/auth.js';
import { captureTwinMetrics, executeSimulationOrJudgeTrigger, resetOperationBlueHorizon, } from '../services/simulationService.js';
export const simulationsRouter = Router();
simulationsRouter.get('/', (_req, res) => {
    const db = getDb();
    const simulations = db.prepare(`SELECT * FROM simulations ORDER BY created_at DESC LIMIT 12`).all();
    const eventsStmt = db.prepare(`SELECT * FROM simulation_events WHERE simulation_id = ? ORDER BY step_order ASC`);
    const currentMetrics = captureTwinMetrics();
    res.json({
        isSimulationNotice: 'ReliefTwin outputs are simulated projections, not actual live forecasts.',
        currentMetrics,
        simulations: simulations.map((s) => ({
            ...s,
            baseline: JSON.parse(String(s.baseline_metrics)),
            projected: JSON.parse(String(s.projected_metrics)),
            events: eventsStmt.all(s.id).map((ev) => ({
                ...ev,
                metrics: JSON.parse(String(ev.metrics_snapshot)),
            })),
        })),
    });
});
simulationsRouter.post('/run', requireAuth, requireRoles('emergency_admin', 'relief_coordinator'), (req, res) => {
    const schema = z.object({
        scenarioType: z.enum([
            'rainfall_increases',
            'new_region_affected',
            'warehouse_low_water',
            'vehicle_unavailable',
            'road_closure',
            'demand_spike',
            'supplier_stock_added',
        ]),
        applyToLiveDemoState: z.boolean().default(true),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
        res.status(400).json({ error: 'Invalid simulation scenario', details: parsed.error.flatten() });
        return;
    }
    const outcome = executeSimulationOrJudgeTrigger({
        scenarioType: parsed.data.scenarioType,
        applyToLiveDemoState: parsed.data.applyToLiveDemoState,
        actorId: req.user.id,
        actorRole: req.user.role,
    });
    res.status(201).json(outcome);
});
simulationsRouter.post('/reset', requireAuth, requireRoles('emergency_admin', 'relief_coordinator'), (req, res) => {
    const out = resetOperationBlueHorizon(req.user.id, req.user.role);
    res.json(out);
});
