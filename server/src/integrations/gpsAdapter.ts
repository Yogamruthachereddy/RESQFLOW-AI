import { env } from '../config/env.js';

export type GpsSourceType = 'real_gps' | 'simulated_demo' | 'last_known';

export interface VehicleTelemetry {
  vehicleId: string;
  lat: number;
  lng: number;
  speedKmh: number;
  headingDeg: number;
  locationSource: GpsSourceType;
  recordedAt: string;
  sourceLabel: string;
}

export const GPS_SOURCE_LABELS: Record<GpsSourceType, string> = {
  real_gps: 'Real GPS Telemetry',
  simulated_demo: 'Simulated Demo Position',
  last_known: 'Last Known Position (Cached)',
};

export interface GpsAdapter {
  getSourceLabel(source: GpsSourceType): string;
  providerMode(): string;
}

class StandardGpsAdapter implements GpsAdapter {
  getSourceLabel(source: GpsSourceType): string {
    return GPS_SOURCE_LABELS[source];
  }
  providerMode(): string {
    return env.gpsProvider === 'traccar' ? 'Traccar Live GPS Adapter' : 'Demo Telemetry Provider (Explicitly Labeled)';
  }
}

export function getGpsAdapter(): GpsAdapter {
  return new StandardGpsAdapter();
}
