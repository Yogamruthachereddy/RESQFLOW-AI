import { v4 as uuidv4 } from 'uuid';
import { getDb } from '../db/database.js';
import type { AgentContext, AgentResult } from './types.js';

export function runDisasterPulse(ctx: AgentContext): AgentResult {
  const db = getDb();
  const taskId = uuidv4();

  const incident = db.prepare(`SELECT * FROM disaster_incidents WHERE status = 'active' LIMIT 1`).get() as {
    id: string;
    code: string;
    title: string;
    disaster_type: string;
    severity: string;
    region_name: string;
  } | undefined;

  const zones = db
    .prepare(`SELECT id, zone_code, name, severity, population_affected, flood_depth_m FROM affected_regions`)
    .all() as Array<{
    id: string;
    zone_code: string;
    name: string;
    severity: string;
    population_affected: number;
    flood_depth_m: number;
  }>;

  const weather = db
    .prepare(`
      SELECT w.*, r.name AS zone_name, r.zone_code
      FROM weather_observations w
      LEFT JOIN affected_regions r ON r.id = w.region_id
      ORDER BY w.observed_at DESC LIMIT 5
    `)
    .all() as Array<{
    rainfall_mm_hr: number;
    wind_speed_kmh: number;
    temperature_c: number;
    forecast_summary: string;
    source_name: string;
    is_simulated: number;
    observed_at: string;
    zone_name: string | null;
  }>;

  const maxRain = Math.max(0, ...weather.map((w) => w.rainfall_mm_hr));
  const criticalZones = zones.filter((z) => z.severity === 'critical');
  const totalAffected = zones.reduce((acc, z) => acc + z.population_affected, 0);

  const recommendedActions = [
    criticalZones.length > 0
      ? `Prioritize medical & clean water dispatches to ${criticalZones.map((z) => z.name).join(', ')}.`
      : 'Maintain standard monitoring across active zones.',
    maxRain >= 65
      ? `Peak rainfall ${maxRain.toFixed(1)} mm/hr triggers RouteShield waterlogging advisory for non-4x4 vehicles.`
      : `Peak rainfall ${maxRain.toFixed(1)} mm/hr within controllable corridor thresholds.`,
  ];

  const reasoningSummary = `DisasterPulse analyzed ${zones.length} operational zones (${totalAffected.toLocaleString()} people affected). Peak rainfall is ${maxRain.toFixed(1)} mm/hr; ${criticalZones.length} zones are at CRITICAL severity.`;

  return {
    agentId: 'disaster_pulse',
    taskId,
    workflowId: ctx.workflowId,
    eventId: ctx.eventId,
    inputReferences: [incident?.code ?? 'INC-BH-2026', ...zones.map((z) => z.zone_code)],
    output: {
      region: incident?.region_name ?? 'Blue Horizon Basin',
      disasterType: incident?.disaster_type ?? 'flood',
      severity: incident?.severity ?? 'critical',
      peakRainfallMmHr: maxRain,
      criticalZones: criticalZones.map((z) => z.name),
      weatherObservations: weather.slice(0, 3),
      dataTimestamp: weather[0]?.observed_at ?? new Date().toISOString(),
      source: weather[0]?.source_name ?? 'Operation Blue Horizon Demo Telemetry',
      isSimulated: Boolean(weather[0]?.is_simulated ?? 1),
      recommendedActions,
    },
    reasoningSummary,
    confidence: 0.91,
    status: 'completed',
    timestamp: new Date().toISOString(),
    approvalRequired: false,
  };
}
