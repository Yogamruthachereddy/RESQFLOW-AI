import { v4 as uuidv4 } from 'uuid';
import { getDb } from '../db/database.js';
import { GPS_SOURCE_LABELS, type GpsSourceType } from '../integrations/gpsAdapter.js';
import type { AgentContext, AgentResult } from './types.js';

export function runFleetSync(ctx: AgentContext): AgentResult {
  const db = getDb();
  const taskId = uuidv4();

  const vehicles = db
    .prepare(`
      SELECT v.*, d.id AS driver_id, d.full_name AS driver_name, d.availability_status,
             vl.lat, vl.lng, vl.speed_kmh, vl.location_source, vl.recorded_at
      FROM vehicles v
      LEFT JOIN drivers d ON d.assigned_vehicle_id = v.id
      LEFT JOIN vehicle_locations vl ON vl.id = (
        SELECT id FROM vehicle_locations WHERE vehicle_id = v.id ORDER BY recorded_at DESC LIMIT 1
      )
    `)
    .all() as Array<{
    id: string;
    vehicle_code: string;
    name: string;
    vehicle_type: string;
    capacity_units: number;
    status: string;
    fuel_pct: number;
    water_ford_capable: number;
    driver_id: string | null;
    driver_name: string | null;
    location_source: GpsSourceType | null;
    recorded_at: string | null;
  }>;

  const available = vehicles.filter((v) => v.status === 'available' && v.driver_id);
  const delayedDeliveries = db
    .prepare(`SELECT delivery_code, status, eta_minutes FROM deliveries WHERE status IN ('delayed', 'reroute_pending')`)
    .all() as Array<{ delivery_code: string; status: string; eta_minutes: number | null }>;

  const telemetryBreakdown = {
    real_gps: vehicles.filter((v) => v.location_source === 'real_gps').length,
    simulated_demo: vehicles.filter((v) => v.location_source === 'simulated_demo').length,
    last_known: vehicles.filter((v) => v.location_source === 'last_known').length,
  };

  const recommendations = available
    .sort((a, b) => b.water_ford_capable - a.water_ford_capable || b.capacity_units - a.capacity_units)
    .slice(0, 3)
    .map((v) => ({
      vehicleId: v.id,
      vehicleCode: v.vehicle_code,
      name: v.name,
      capacityUnits: v.capacity_units,
      waterFordCapable: Boolean(v.water_ford_capable),
      driverName: v.driver_name,
      locationSource: v.location_source ?? 'last_known',
      locationSourceLabel: GPS_SOURCE_LABELS[v.location_source ?? 'last_known'],
    }));

  const reasoningSummary = `FleetSync tracking ${vehicles.length} vehicles (${available.length} available, ${delayedDeliveries.length} delayed/reroute-pending). Telemetry sources: ${telemetryBreakdown.real_gps} Real GPS, ${telemetryBreakdown.simulated_demo} Simulated Demo, ${telemetryBreakdown.last_known} Last Known.`;

  return {
    agentId: 'fleet_sync',
    taskId,
    workflowId: ctx.workflowId,
    eventId: ctx.eventId,
    inputReferences: ['vehicles', 'drivers', 'vehicle_locations', 'deliveries'],
    output: {
      totalVehicles: vehicles.length,
      availableVehicles: available.length,
      delayedDeliveries,
      telemetryBreakdown,
      recommendedVehicles: recommendations,
    },
    reasoningSummary,
    confidence: 0.91,
    status: 'completed',
    timestamp: new Date().toISOString(),
    approvalRequired: false,
  };
}
