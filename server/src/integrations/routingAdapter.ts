import { env } from '../config/env.js';

export type RouteStatusCode =
  | 'available_current_data'
  | 'restricted'
  | 'closed_verified_report'
  | 'unverified'
  | 'requires_manual_review';

export const ROUTE_STATUS_LABELS: Record<RouteStatusCode, string> = {
  available_current_data: 'Available according to current data',
  restricted: 'Restricted',
  closed_verified_report: 'Closed according to verified report',
  unverified: 'Unverified',
  requires_manual_review: 'Requires manual review',
};

export interface RouteEvaluationResult {
  distanceKm: number;
  estimatedDurationMin: number | null;
  status: RouteStatusCode;
  statusLabel: string;
  roadSource: string;
  confidence: number;
  unverifiedSections: string | null;
  safetyDisclaimer: string;
}

export interface RoutingAdapter {
  evaluateRoute(params: {
    originLat: number;
    originLng: number;
    destLat: number;
    destLng: number;
    baseDistanceKm: number;
    hasVerifiedClosure: boolean;
    rainfallMmHr: number;
    waterFordCapable: boolean;
    staleMinutes: number;
  }): Promise<RouteEvaluationResult>;
}

function haversineKm(lat1: number, lng1: number, lat2: number, lng2: number): number {
  const R = 6371;
  const dLat = ((lat2 - lat1) * Math.PI) / 180;
  const dLng = ((lng2 - lng1) * Math.PI) / 180;
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos((lat1 * Math.PI) / 180) * Math.cos((lat2 * Math.PI) / 180) * Math.sin(dLng / 2) ** 2;
  return Number((R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a)) * 1.25).toFixed(1));
}

class DemoRoutingAdapter implements RoutingAdapter {
  async evaluateRoute(params: {
    originLat: number;
    originLng: number;
    destLat: number;
    destLng: number;
    baseDistanceKm: number;
    hasVerifiedClosure: boolean;
    rainfallMmHr: number;
    waterFordCapable: boolean;
    staleMinutes: number;
  }): Promise<RouteEvaluationResult> {
    const distanceKm = params.baseDistanceKm || haversineKm(params.originLat, params.originLng, params.destLat, params.destLng);
    const disclaimer = 'Advisory only: RouteShield does not guarantee physical road safety; field verification required.';

    if (params.hasVerifiedClosure) {
      return {
        distanceKm,
        estimatedDurationMin: null,
        status: 'closed_verified_report',
        statusLabel: ROUTE_STATUS_LABELS.closed_verified_report,
        roadSource: 'Blue Horizon Field Reports + OpenStreetMap Road Graph (Demo)',
        confidence: 0.94,
        unverifiedSections: null,
        safetyDisclaimer: disclaimer,
      };
    }

    if (params.staleMinutes > 180) {
      return {
        distanceKm,
        estimatedDurationMin: null,
        status: 'unverified',
        statusLabel: ROUTE_STATUS_LABELS.unverified,
        roadSource: 'Stale Regional Telemetry (>3h old)',
        confidence: 0.42,
        unverifiedSections: 'Low-lying culvert segment lacks recent field confirmation',
        safetyDisclaimer: disclaimer,
      };
    }

    if (params.rainfallMmHr >= 65 && !params.waterFordCapable) {
      return {
        distanceKm,
        estimatedDurationMin: Math.round((distanceKm / 26) * 60),
        status: 'requires_manual_review',
        statusLabel: ROUTE_STATUS_LABELS.requires_manual_review,
        roadSource: 'OpenStreetMap Network + Weather Overlay (Demo)',
        confidence: 0.61,
        unverifiedSections: 'Secondary causeway may experience flash pooling under >65mm/hr rainfall',
        safetyDisclaimer: disclaimer,
      };
    }

    if (params.rainfallMmHr >= 45) {
      return {
        distanceKm,
        estimatedDurationMin: Math.round((distanceKm / 34) * 60),
        status: 'restricted',
        statusLabel: ROUTE_STATUS_LABELS.restricted,
        roadSource: 'OpenStreetMap Network + Weather Overlay (Demo)',
        confidence: 0.76,
        unverifiedSections: 'Speed advisory due to surface water; heavy/4x4 vehicles preferred',
        safetyDisclaimer: disclaimer,
      };
    }

    return {
      distanceKm,
      estimatedDurationMin: Math.round((distanceKm / 48) * 60),
      status: 'available_current_data',
      statusLabel: ROUTE_STATUS_LABELS.available_current_data,
      roadSource: 'OpenStreetMap Network + Verified Corridor Reports (Demo)',
      confidence: 0.87,
      unverifiedSections: null,
      safetyDisclaimer: disclaimer,
    };
  }
}

class OsrmRoutingAdapter implements RoutingAdapter {
  async evaluateRoute(params: Parameters<RoutingAdapter['evaluateRoute']>[0]): Promise<RouteEvaluationResult> {
    const demoFallback = await new DemoRoutingAdapter().evaluateRoute(params);
    if (params.hasVerifiedClosure) return demoFallback;
    try {
      const url = `https://router.project-osrm.org/route/v1/driving/${params.originLng},${params.originLat};${params.destLng},${params.destLat}?overview=false`;
      const res = await fetch(url, { signal: AbortSignal.timeout(4000) });
      if (!res.ok) throw new Error(`OSRM HTTP ${res.status}`);
      const data = (await res.json()) as { routes?: Array<{ distance: number; duration: number }> };
      const r = data.routes?.[0];
      if (!r) return demoFallback;
      return {
        ...demoFallback,
        distanceKm: Number((r.distance / 1000).toFixed(1)),
        estimatedDurationMin: Math.round(r.duration / 60),
        roadSource: 'OSRM Public Routing API + Verified Restriction Overlay',
      };
    } catch {
      return demoFallback;
    }
  }
}

export function getRoutingAdapter(): RoutingAdapter {
  if (env.routingProvider === 'osrm') {
    return new OsrmRoutingAdapter();
  }
  return new DemoRoutingAdapter();
}
