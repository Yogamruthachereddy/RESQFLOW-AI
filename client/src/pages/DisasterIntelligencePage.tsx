import { CloudRain, RefreshCw, ShieldAlert, Thermometer, Wind } from 'lucide-react';
import React, { useEffect, useState } from 'react';
import { AppShell } from '../components/layout/AppShell';
import { DataFreshnessBadge, SeverityBadge } from '../components/shared/StatusBadge';
import { useAuth } from '../context/AuthContext';
import { apiFetch } from '../lib/api';

interface DisasterPayload {
  incidents: Array<{ id: string; code: string; title: string; severity: string; status: string; region_name: string; summary: string; started_at: string }>;
  regions: Array<{ id: string; zone_code: string; name: string; severity: string; population_affected: number; flood_depth_m: number; accessibility_score: number; underserved_flag: number }>;
  weather: Array<{ id: string; zone_name: string; zone_code: string; rainfall_mm_hr: number; wind_speed_kmh: number; temperature_c: number; forecast_summary: string; source_name: string; is_simulated: number; observed_at: string }>;
  alerts: Array<{ id: string; title: string; severity: string; alert_type: string; message: string; zone_name: string; source_name: string; confidence: number; created_at: string }>;
}

export function DisasterIntelligencePage() {
  const { hasRole } = useAuth();
  const [data, setData] = useState<DisasterPayload | null>(null);
  const [busy, setBusy] = useState(false);
  const [alertTitle, setAlertTitle] = useState('');
  const [alertRegionId, setAlertRegionId] = useState('');
  const [alertSeverity, setAlertSeverity] = useState<'moderate' | 'high' | 'critical'>('high');
  const [alertMsg, setAlertMsg] = useState('');
  const [statusMsg, setStatusMsg] = useState<string | null>(null);

  async function load() {
    const res = await apiFetch<DisasterPayload>('/api/disasters');
    setData(res);
    if (!alertRegionId && res.regions.length > 0) setAlertRegionId(res.regions[0].id);
  }

  useEffect(() => {
    load().catch(() => undefined);
  }, []);

  async function handleRefreshWeather() {
    setBusy(true);
    setStatusMsg(null);
    try {
      await apiFetch('/api/disasters/refresh-weather', { method: 'POST' });
      setStatusMsg('DisasterPulse refreshed weather observations and ran Workflow A.');
      await load();
    } catch (err) {
      setStatusMsg(err instanceof Error ? err.message : 'Weather refresh failed');
    } finally {
      setBusy(false);
    }
  }

  async function handleCreateAlert(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setStatusMsg(null);
    try {
      await apiFetch('/api/disasters/alerts', {
        method: 'POST',
        body: JSON.stringify({
          regionId: alertRegionId,
          title: alertTitle,
          severity: alertSeverity,
          alertType: 'coordinator_bulletin',
          message: alertMsg,
        }),
      });
      setAlertTitle('');
      setAlertMsg('');
      setStatusMsg('Alert published and Workflow A triggered across ReliefMind.');
      await load();
    } catch (err) {
      setStatusMsg(err instanceof Error ? err.message : 'Alert creation failed');
    } finally {
      setBusy(false);
    }
  }

  const canManage = hasRole('emergency_admin', 'relief_coordinator');

  return (
    <AppShell
      title="Disaster Intelligence Center"
      subtitle="DisasterPulse Weather Feeds, Regional Severity & Situation Summaries"
    >
      {/* Active Incident Banner */}
      {data?.incidents.map((inc) => (
        <div key={inc.id} className="rounded-xl border border-red-500/35 bg-[#111F33] p-5 space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2.5">
              <span className="font-mono text-xs text-cyan-300">{inc.code}</span>
              <h2 className="text-base font-bold text-white">{inc.title}</h2>
              <SeverityBadge severity={inc.severity} />
            </div>
            {canManage && (
              <button
                onClick={handleRefreshWeather}
                disabled={busy}
                className="inline-flex items-center gap-1.5 rounded-lg bg-[#2563EB] px-3 py-1.5 text-xs font-semibold text-white hover:bg-blue-600 cursor-pointer disabled:opacity-50"
              >
                <RefreshCw className={`h-3.5 w-3.5 ${busy ? 'animate-spin' : ''}`} />
                Run DisasterPulse Poll (Workflow A)
              </button>
            )}
          </div>
          <p className="text-xs text-slate-300">{inc.summary}</p>
        </div>
      ))}

      {statusMsg && (
        <div className="rounded-lg border border-cyan-500/40 bg-cyan-500/10 px-4 py-2 text-xs text-cyan-200">{statusMsg}</div>
      )}

      {/* Affected Zones Grid */}
      <div className="space-y-3">
        <h3 className="text-sm font-semibold text-white">5 Operational Zones — Flood Depth & Accessibility</h3>
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-5 gap-3">
          {data?.regions.map((reg) => (
            <div key={reg.id} className="rounded-xl border border-slate-800 bg-[#111F33] p-4 space-y-2">
              <div className="flex items-center justify-between">
                <span className="font-mono text-xs text-cyan-400">{reg.zone_code}</span>
                <SeverityBadge severity={reg.severity} />
              </div>
              <div className="font-semibold text-sm text-white">{reg.name}</div>
              <div className="text-xs text-slate-400 space-y-1">
                <div>Affected: <span className="text-slate-200 font-medium">{reg.population_affected.toLocaleString()}</span></div>
                <div>Flood Depth: <span className="text-cyan-300 font-medium">{reg.flood_depth_m} m</span></div>
                <div>Access Index: <span className="text-slate-200 font-medium">{Math.round(reg.accessibility_score * 100)}%</span></div>
              </div>
              {reg.underserved_flag === 1 && (
                <div className="rounded bg-amber-500/15 border border-amber-500/40 px-2 py-0.5 text-[10px] font-semibold text-amber-300">
                  Underserved Priority Zone
                </div>
              )}
            </div>
          ))}
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        {/* Weather Observations */}
        <div className="lg:col-span-7 rounded-xl border border-slate-800 bg-[#111F33] p-4 space-y-3">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-semibold text-white">Weather Telemetry & Forecast Sources</h3>
            <DataFreshnessBadge timestamp={data?.weather[0]?.observed_at} label="Observed" />
          </div>
          <div className="space-y-2.5">
            {data?.weather.map((w) => (
              <div key={w.id} className="rounded-lg border border-slate-800 bg-[#0D1728] p-3 text-xs space-y-1.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-semibold text-white">
                    {w.zone_code ?? 'BASIN'} — {w.zone_name ?? 'Regional Basin'}
                  </span>
                  <span className="rounded bg-cyan-500/10 border border-cyan-500/30 px-2 py-0.5 text-[10px] text-cyan-300">
                    {w.is_simulated ? 'Simulated Demo Feed' : 'Live Weather API'}
                  </span>
                </div>
                <div className="flex flex-wrap gap-4 text-slate-300">
                  <span className="flex items-center gap-1"><CloudRain className="h-3.5 w-3.5 text-cyan-400" /> {w.rainfall_mm_hr} mm/hr</span>
                  <span className="flex items-center gap-1"><Wind className="h-3.5 w-3.5 text-teal-400" /> {w.wind_speed_kmh} km/h</span>
                  <span className="flex items-center gap-1"><Thermometer className="h-3.5 w-3.5 text-amber-400" /> {w.temperature_c}°C</span>
                </div>
                <p className="text-slate-400">{w.forecast_summary}</p>
                <div className="text-[10px] text-slate-500">Source: {w.source_name}</div>
              </div>
            ))}
          </div>
        </div>

        {/* Alerts Feed & Coordinator Alert Form */}
        <div className="lg:col-span-5 space-y-4">
          <div className="rounded-xl border border-slate-800 bg-[#111F33] p-4 space-y-3">
            <h3 className="text-sm font-semibold text-white flex items-center gap-1.5">
              <ShieldAlert className="h-4 w-4 text-amber-400" /> Situation Alerts Timeline
            </h3>
            <div className="space-y-2 max-h-72 overflow-y-auto pr-1">
              {data?.alerts.map((a) => (
                <div key={a.id} className="rounded-lg border border-slate-800 bg-[#0D1728] p-2.5 text-xs space-y-1">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-semibold text-slate-100">{a.title}</span>
                    <SeverityBadge severity={a.severity} />
                  </div>
                  <p className="text-slate-300">{a.message}</p>
                  <div className="text-[10px] text-slate-500">
                    Source: {a.source_name} • Confidence {Math.round(a.confidence * 100)}%
                  </div>
                </div>
              ))}
            </div>
          </div>

          {canManage && (
            <form onSubmit={handleCreateAlert} className="rounded-xl border border-slate-800 bg-[#111F33] p-4 space-y-3">
              <h3 className="text-sm font-semibold text-white">Issue Verified Incident Update</h3>
              <select
                value={alertRegionId}
                onChange={(e) => setAlertRegionId(e.target.value)}
                className="w-full rounded-lg border border-slate-700 bg-[#080F1D] px-3 py-1.5 text-xs text-white"
              >
                {data?.regions.map((r) => (
                  <option key={r.id} value={r.id}>{r.zone_code} — {r.name}</option>
                ))}
              </select>
              <div className="grid grid-cols-3 gap-2">
                <input
                  required
                  value={alertTitle}
                  onChange={(e) => setAlertTitle(e.target.value)}
                  placeholder="Alert title"
                  className="col-span-2 rounded-lg border border-slate-700 bg-[#080F1D] px-3 py-1.5 text-xs text-white"
                />
                <select
                  value={alertSeverity}
                  onChange={(e) => setAlertSeverity(e.target.value as typeof alertSeverity)}
                  className="rounded-lg border border-slate-700 bg-[#080F1D] px-2 py-1.5 text-xs text-white"
                >
                  <option value="moderate">Moderate</option>
                  <option value="high">High</option>
                  <option value="critical">Critical</option>
                </select>
              </div>
              <textarea
                required
                rows={2}
                value={alertMsg}
                onChange={(e) => setAlertMsg(e.target.value)}
                placeholder="Verified situational observation..."
                className="w-full rounded-lg border border-slate-700 bg-[#080F1D] px-3 py-1.5 text-xs text-white"
              />
              <button
                disabled={busy}
                type="submit"
                className="w-full rounded-lg bg-[#2563EB] py-2 text-xs font-semibold text-white hover:bg-blue-600 cursor-pointer"
              >
                Publish Alert & Notify ReliefMind
              </button>
            </form>
          )}
        </div>
      </div>
    </AppShell>
  );
}
