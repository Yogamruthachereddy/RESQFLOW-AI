import { Router } from 'express';
import { v4 as uuidv4 } from 'uuid';
import { z } from 'zod';
import { orchestrateWorkflow } from '../agents/reliefMindOrchestrator.js';
import { getDb, writeAuditLog } from '../db/database.js';
import { getWeatherAdapter } from '../integrations/weatherAdapter.js';
import { requireAuth, requireRoles } from '../middleware/auth.js';
import { wsHub } from '../realtime/wsHub.js';

export const disastersRouter = Router();

disastersRouter.get('/', (_req, res) => {
  const db = getDb();
  const incidents = db.prepare(`SELECT * FROM disaster_incidents ORDER BY started_at DESC`).all();
  const regions = db.prepare(`SELECT * FROM affected_regions ORDER BY zone_code ASC`).all();
  const weather = db
    .prepare(`
      SELECT w.*, r.name AS zone_name, r.zone_code
      FROM weather_observations w
      LEFT JOIN affected_regions r ON r.id = w.region_id
      ORDER BY w.observed_at DESC LIMIT 15
    `)
    .all();
  const alerts = db
    .prepare(`
      SELECT a.*, r.name AS zone_name, r.zone_code
      FROM disaster_alerts a
      LEFT JOIN affected_regions r ON r.id = a.region_id
      ORDER BY a.created_at DESC LIMIT 20
    `)
    .all();

  res.json({ incidents, regions, weather, alerts });
});

disastersRouter.post('/refresh-weather', requireAuth, requireRoles('emergency_admin', 'relief_coordinator'), async (req, res) => {
  const db = getDb();
  const adapter = getWeatherAdapter();
  const regions = db.prepare(`SELECT * FROM affected_regions`).all() as Array<{
    id: string;
    incident_id: string;
    name: string;
    center_lat: number;
    center_lng: number;
  }>;

  const inserted: Array<Record<string, unknown>> = [];
  for (const reg of regions.slice(0, 2)) {
    const obs = await adapter.getObservation(reg.center_lat, reg.center_lng, reg.name);
    const id = uuidv4();
    db.prepare(`
      INSERT INTO weather_observations (id, incident_id, region_id, rainfall_mm_hr, wind_speed_kmh, temperature_c, humidity_pct, forecast_summary, source_name, is_simulated, observed_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      id,
      reg.incident_id,
      reg.id,
      obs.rainfallMmHr,
      obs.windSpeedKmh,
      obs.temperatureC,
      obs.humidityPct,
      obs.forecastSummary,
      obs.sourceName,
      obs.isSimulated ? 1 : 0,
      obs.observedAt
    );
    inserted.push({ id, zone: reg.name, ...obs });
  }

  const workflow = orchestrateWorkflow({
    triggerType: 'WORKFLOW_A_DISASTER_DETECTION',
    payload: { weatherUpdates: inserted.length },
    actorId: req.user?.id,
    actorRole: req.user?.role,
  });

  res.json({ observations: inserted, workflow });
});

const createAlertSchema = z.object({
  regionId: z.string().uuid(),
  title: z.string().min(4),
  severity: z.enum(['low', 'moderate', 'high', 'critical']),
  alertType: z.string().min(2),
  message: z.string().min(6),
});

disastersRouter.post('/alerts', requireAuth, requireRoles('emergency_admin', 'relief_coordinator'), (req, res) => {
  const parsed = createAlertSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid alert payload', details: parsed.error.flatten() });
    return;
  }
  const db = getDb();
  const region = db.prepare(`SELECT id, incident_id, name FROM affected_regions WHERE id = ?`).get(parsed.data.regionId) as
    | { id: string; incident_id: string; name: string }
    | undefined;
  if (!region) {
    res.status(404).json({ error: 'Affected region not found' });
    return;
  }

  const alertId = uuidv4();
  db.prepare(`
    INSERT INTO disaster_alerts (id, incident_id, region_id, title, severity, alert_type, message, source_name, confidence)
    VALUES (?, ?, ?, ?, ?, ?, ?, 'Emergency Coordinator Report', 0.92)
  `).run(alertId, region.incident_id, region.id, parsed.data.title, parsed.data.severity, parsed.data.alertType, parsed.data.message);

  if (parsed.data.severity === 'critical') {
    db.prepare(`UPDATE affected_regions SET severity = 'critical', updated_at = datetime('now') WHERE id = ?`).run(region.id);
  }

  writeAuditLog({
    actorProfileId: req.user?.id,
    actorRole: req.user?.role ?? 'relief_coordinator',
    action: 'DISASTER_ALERT_CREATED',
    entityType: 'disaster_alert',
    entityId: alertId,
    details: { title: parsed.data.title, region: region.name, severity: parsed.data.severity },
  });

  wsHub.broadcast({
    type: 'alert_created',
    timestamp: new Date().toISOString(),
    payload: { alertId, title: parsed.data.title, severity: parsed.data.severity, zone: region.name },
  });

  const workflow = orchestrateWorkflow({
    triggerType: 'WORKFLOW_A_DISASTER_DETECTION',
    payload: { alertId, regionId: region.id, severity: parsed.data.severity },
    actorId: req.user?.id,
    actorRole: req.user?.role,
  });

  res.status(201).json({ alertId, workflow });
});
