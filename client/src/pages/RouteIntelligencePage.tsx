import { AlertTriangle, Route, ShieldAlert } from 'lucide-react';
import React, { useEffect, useState } from 'react';
import { AppShell } from '../components/layout/AppShell';
import { OperationsMap, type MapRegion, type MapRoute, type MapWarehouse } from '../components/maps/OperationsMap';
import { RouteStatusBadge } from '../components/shared/StatusBadge';
import { useAuth } from '../context/AuthContext';
import { apiFetch } from '../lib/api';

interface RouteRow extends MapRoute {
  warehouse_code: string;
  warehouse_name: string;
  zone_code: string;
  region_name: string;
  estimated_duration_min: number | null;
  road_source: string;
  weather_warning: string | null;
  unverified_sections: string | null;
  confidence: number;
  last_verified_at: string;
}

export function RouteIntelligencePage() {
  const { hasRole } = useAuth();
  const [routes, setRoutes] = useState<RouteRow[]>([]);
  const [mapState, setMapState] = useState<{ regions: MapRegion[]; warehouses: MapWarehouse[] }>({ regions: [], warehouses: [] });
  const [selectedRouteId, setSelectedRouteId] = useState('');
  const [reportStatus, setReportStatus] = useState<'closed_verified_report' | 'restricted' | 'requires_manual_review'>('closed_verified_report');
  const [reason, setReason] = useState('');
  const [msg, setMsg] = useState<string | null>(null);

  async function load() {
    const [rt, mp] = await Promise.all([
      apiFetch<{ routes: RouteRow[] }>('/api/routes'),
      apiFetch<{ regions: MapRegion[]; warehouses: MapWarehouse[] }>('/api/dashboard/map-state'),
    ]);
    setRoutes(rt.routes);
    setMapState(mp);
    if (!selectedRouteId && rt.routes.length > 0) setSelectedRouteId(rt.routes[0].id);
  }

  useEffect(() => {
    load().catch(() => undefined);
  }, []);

  async function handleReportClosure(e: React.FormEvent) {
    e.preventDefault();
    setMsg(null);
    try {
      const res = await apiFetch<{ routeCode: string; statusLabel: string; impactedDeliveries: Array<{ delivery_code: string }> }>(
        '/api/routes/report-closure',
        {
          method: 'POST',
          body: JSON.stringify({ routeId: selectedRouteId, status: reportStatus, reason }),
        }
      );
      setReason('');
      setMsg(
        `Updated ${res.routeCode} to "${res.statusLabel}". Impacted deliveries: ${res.impactedDeliveries.map((d) => d.delivery_code).join(', ') || 'None'}. RouteShield Workflow D triggered.`
      );
      await load();
    } catch (err) {
      setMsg(err instanceof Error ? err.message : 'Report failed');
    }
  }

  const canReport = hasRole('emergency_admin', 'relief_coordinator', 'driver');

  return (
    <AppShell
      title="RouteShield — Adaptive Route Intelligence Center"
      subtitle="Explicit Safety Statuses • Road Closures • Unverified Section Warnings • Workflow D Rerouting"
    >
      <div className="rounded-xl border border-amber-500/35 bg-amber-500/10 px-4 py-2.5 text-xs text-amber-200 flex items-center gap-2">
        <ShieldAlert className="h-4 w-4 shrink-0" />
        RouteShield provides advisory route intelligence only and NEVER declares unverified or flood-affected roads physically safe.
      </div>

      {msg && <div className="rounded-xl border border-cyan-500/40 bg-cyan-500/15 px-4 py-2 text-xs text-cyan-200">{msg}</div>}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        <div className="lg:col-span-8">
          <OperationsMap
            regions={mapState.regions}
            warehouses={mapState.warehouses}
            routes={routes}
            showRequests={false}
            showVehicles={false}
            heightClass="h-[360px]"
          />
        </div>

        <form onSubmit={handleReportClosure} className="lg:col-span-4 rounded-xl border border-slate-800 bg-[#111F33] p-5 space-y-3">
          <h2 className="text-sm font-semibold text-white flex items-center gap-2">
            <AlertTriangle className="h-4 w-4 text-red-400" /> Report Road Restriction (Workflow D)
          </h2>
          <div>
            <label className="block text-xs text-slate-400 mb-1">Corridor</label>
            <select value={selectedRouteId} onChange={(e) => setSelectedRouteId(e.target.value)} className="w-full rounded-lg border border-slate-700 bg-[#080F1D] px-3 py-2 text-xs text-white">
              {routes.map((r) => <option key={r.id} value={r.id}>{r.route_code} — {r.region_name}</option>)}
            </select>
          </div>
          <div>
            <label className="block text-xs text-slate-400 mb-1">Verified Status</label>
            <select value={reportStatus} onChange={(e) => setReportStatus(e.target.value as typeof reportStatus)} className="w-full rounded-lg border border-slate-700 bg-[#080F1D] px-3 py-2 text-xs text-white">
              <option value="closed_verified_report">Closed according to verified report</option>
              <option value="restricted">Restricted</option>
              <option value="requires_manual_review">Requires manual review</option>
            </select>
          </div>
          <div>
            <label className="block text-xs text-slate-400 mb-1">Field Observation</label>
            <textarea
              required
              rows={3}
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              placeholder="e.g., Bridge approach flooded 0.8m; patrol halted civilian trucks."
              className="w-full rounded-lg border border-slate-700 bg-[#080F1D] px-3 py-2 text-xs text-white"
            />
          </div>
          <button
            disabled={!canReport}
            type="submit"
            className="w-full rounded-lg bg-red-600 py-2 text-xs font-semibold text-white hover:bg-red-500 disabled:opacity-40 cursor-pointer"
          >
            {canReport ? 'Submit Report & Trigger RouteShield' : 'Driver / Coordinator Role Required'}
          </button>
        </form>
      </div>

      {/* Corridor Comparison Cards */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {routes.map((rt) => (
          <div key={rt.id} className="rounded-xl border border-slate-800 bg-[#111F33] p-4 space-y-2.5 text-xs">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Route className="h-4 w-4 text-cyan-400" />
                <span className="font-mono font-bold text-cyan-300">{rt.route_code}</span>
              </div>
              <RouteStatusBadge status={rt.status} label={rt.statusLabel} />
            </div>

            <div className="text-sm font-semibold text-white">{rt.route_name}</div>

            <div className="grid grid-cols-3 gap-2 rounded-lg bg-[#0D1728] p-2.5 text-[11px]">
              <div><span className="text-slate-400">Distance:</span> <strong className="text-white">{rt.distance_km} km</strong></div>
              <div><span className="text-slate-400">Duration:</span> <strong className="text-white">{rt.estimated_duration_min ? `${rt.estimated_duration_min} min` : 'Unavailable'}</strong></div>
              <div><span className="text-slate-400">Confidence:</span> <strong className="text-cyan-300">{Math.round(rt.confidence * 100)}%</strong></div>
            </div>

            {rt.known_restrictions && (
              <div className="rounded border border-red-500/30 bg-red-500/10 p-2 text-red-200">{rt.known_restrictions}</div>
            )}
            {rt.weather_warning && (
              <div className="rounded border border-amber-500/30 bg-amber-500/10 p-2 text-amber-200">Weather: {rt.weather_warning}</div>
            )}
            {rt.unverified_sections && (
              <div className="rounded border border-violet-500/30 bg-violet-500/10 p-2 text-violet-200">
                Unverified Section: {rt.unverified_sections}
              </div>
            )}

            <div className="flex items-center justify-between text-[10px] text-slate-500 pt-1">
              <span>Source: {rt.road_source}</span>
              <span>Updated: {new Date(rt.last_verified_at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}</span>
            </div>
          </div>
        ))}
      </div>
    </AppShell>
  );
}
