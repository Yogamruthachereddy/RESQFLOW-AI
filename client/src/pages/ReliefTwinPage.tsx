import { GitBranch, Play, RotateCcw, Sliders } from 'lucide-react';
import { useEffect, useState } from 'react';
import { AppShell } from '../components/layout/AppShell';
import { OperationsMap, type MapRegion, type MapRequest, type MapRoute, type MapVehicle, type MapWarehouse } from '../components/maps/OperationsMap';
import { useAuth } from '../context/AuthContext';
import { apiFetch } from '../lib/api';

interface TwinMetrics {
  totalReliefRequests: number;
  potentiallyFulfilledRequests: number;
  unmetDemandUnits: number;
  availableInventoryUnits: number;
  vehiclesRequired: number;
  estimatedDeliveryDelayMin: number;
  regionalDistributionBalancePct: number;
}

interface SimRecord {
  id: string;
  name: string;
  scenario_type: string;
  baseline: TwinMetrics;
  projected: TwinMetrics;
  events: Array<{
    id: string;
    step_order: number;
    agent_id: string;
    event_title: string;
    event_detail: string;
    metrics: TwinMetrics;
    simulated_timestamp: string;
  }>;
}

const SCENARIOS = [
  { id: 'rainfall_increases', label: '1. Rainfall Increases (+28mm/hr)' },
  { id: 'new_region_affected', label: '2. New Zone Escalates to Critical' },
  { id: 'warehouse_low_water', label: '3. Warehouse Low on Drinking Water' },
  { id: 'vehicle_unavailable', label: '4. Delivery Vehicle Unavailable' },
  { id: 'road_closure', label: '5. Road Closure Impacts Corridor' },
  { id: 'demand_spike', label: '6. Sudden Relief Demand Spike' },
  { id: 'supplier_stock_added', label: '7. Supplier Provides Emergency Stock' },
];

export function ReliefTwinPage() {
  const { user, enterDemoMode } = useAuth();
  const [sims, setSims] = useState<SimRecord[]>([]);
  const [currentMetrics, setCurrentMetrics] = useState<TwinMetrics | null>(null);
  const [activeSimIdx, setActiveSimIdx] = useState(0);
  const [sliderStep, setSliderStep] = useState(0);
  const [applyLive, setApplyLive] = useState(true);
  const [busy, setBusy] = useState(false);
  const [mapState, setMapState] = useState<{
    regions: MapRegion[];
    warehouses: MapWarehouse[];
    requests: MapRequest[];
    vehicles: MapVehicle[];
    routes: MapRoute[];
  }>({ regions: [], warehouses: [], requests: [], vehicles: [], routes: [] });

  async function load() {
    const [simRes, mp] = await Promise.all([
      apiFetch<{ currentMetrics: TwinMetrics; simulations: SimRecord[] }>('/api/simulations'),
      apiFetch<typeof mapState>('/api/dashboard/map-state'),
    ]);
    setCurrentMetrics(simRes.currentMetrics);
    setSims(simRes.simulations);
    setMapState(mp);
    if (simRes.simulations[0]?.events.length) {
      setSliderStep(simRes.simulations[0].events.length - 1);
    }
  }

  useEffect(() => {
    load().catch(() => undefined);
  }, []);

  async function runScenario(scenarioType: string) {
    setBusy(true);
    try {
      if (!user) {
        await enterDemoMode('emergency_admin');
      }
      await apiFetch('/api/simulations/run', {
        method: 'POST',
        body: JSON.stringify({ scenarioType, applyToLiveDemoState: applyLive }),
      });
      setActiveSimIdx(0);
      await load();
    } finally {
      setBusy(false);
    }
  }

  async function handleReset() {
    setBusy(true);
    try {
      if (!user) {
        await enterDemoMode('emergency_admin');
      }
      await apiFetch('/api/simulations/reset', { method: 'POST' });
      await load();
    } finally {
      setBusy(false);
    }
  }

  const activeSim = sims[activeSimIdx];
  const activeStepEvent = activeSim?.events[sliderStep] ?? activeSim?.events[activeSim.events.length - 1];
  const shownAfter = activeStepEvent?.metrics ?? activeSim?.projected ?? currentMetrics;
  const shownBefore = activeSim?.baseline ?? currentMetrics;

  const metricRows: Array<{ key: keyof TwinMetrics; label: string }> = [
    { key: 'totalReliefRequests', label: 'Total Relief Requests' },
    { key: 'potentiallyFulfilledRequests', label: 'Potentially Fulfilled' },
    { key: 'unmetDemandUnits', label: 'Unmet Demand (Units)' },
    { key: 'availableInventoryUnits', label: 'Available Inventory' },
    { key: 'vehiclesRequired', label: 'Vehicles Required' },
    { key: 'estimatedDeliveryDelayMin', label: 'Est. Delivery Delay (min)' },
    { key: 'regionalDistributionBalancePct', label: 'Regional Balance (%)' },
  ];

  return (
    <AppShell
      title="ReliefTwin — Interactive Disaster Digital Twin"
      subtitle="Scenario Simulation • Before/After Comparison • 8-Agent Reaction Time Slider"
    >
      <div className="rounded-xl border border-violet-500/40 bg-violet-500/15 px-4 py-2.5 text-xs text-violet-200 flex flex-wrap items-center justify-between gap-2">
        <span className="font-semibold">
          SIMULATION ENVIRONMENT NOTICE: All ReliefTwin projections & timelines are scenario simulations, not actual live forecasts.
        </span>
        <button
          onClick={handleReset}
          disabled={busy}
          className="inline-flex items-center gap-1 rounded-lg border border-violet-400/50 bg-[#080F1D] px-3 py-1 text-[11px] font-semibold text-white cursor-pointer"
        >
          <RotateCcw className="h-3 w-3" /> Reset Operation Blue Horizon
        </button>
      </div>

      {/* Simulation Controls */}
      <div className="rounded-xl border border-slate-800 bg-[#111F33] p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-sm font-semibold text-white flex items-center gap-2">
            <GitBranch className="h-4 w-4 text-violet-400" /> Trigger Digital Twin Scenario
          </h2>
          <label className="flex items-center gap-2 text-xs text-slate-300 cursor-pointer">
            <input type="checkbox" checked={applyLive} onChange={(e) => setApplyLive(e.target.checked)} className="accent-cyan-400" />
            Apply changes to live demo workspace & trigger ReliefMind
          </label>
        </div>
        <div className="flex flex-wrap gap-2">
          {SCENARIOS.map((sc) => (
            <button
              key={sc.id}
              onClick={() => runScenario(sc.id)}
              disabled={busy}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-700 bg-[#0D1728] px-3 py-1.5 text-xs text-slate-200 hover:border-violet-400/60 hover:text-violet-200 cursor-pointer disabled:opacity-50"
            >
              <Play className="h-3 w-3 text-violet-400" /> {sc.label}
            </button>
          ))}
        </div>
      </div>

      {/* Map + Before/After Comparison */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        <div className="lg:col-span-7">
          <OperationsMap
            regions={mapState.regions}
            warehouses={mapState.warehouses}
            requests={mapState.requests}
            vehicles={mapState.vehicles}
            routes={mapState.routes}
            heightClass="h-[380px]"
          />
        </div>

        <div className="lg:col-span-5 rounded-xl border border-slate-800 bg-[#111F33] p-4 space-y-4">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-semibold text-white">Before vs Simulated After</h3>
            <span className="rounded bg-violet-500/20 px-2 py-0.5 text-[10px] font-semibold text-violet-300">SIMULATION</span>
          </div>

          <div className="space-y-2 text-xs">
            <div className="grid grid-cols-3 text-[11px] font-semibold text-slate-400 border-b border-slate-800 pb-1">
              <span>Metric</span>
              <span className="text-right">Before</span>
              <span className="text-right">Simulated</span>
            </div>
            {metricRows.map((m) => {
              const b = shownBefore?.[m.key] ?? 0;
              const a = shownAfter?.[m.key] ?? 0;
              const diff = a - b;
              return (
                <div key={m.key} className="grid grid-cols-3 items-center py-1 border-b border-slate-800/50">
                  <span className="text-slate-300">{m.label}</span>
                  <span className="text-right font-mono text-slate-400">{b.toLocaleString()}</span>
                  <span className="text-right font-mono font-semibold text-white">
                    {a.toLocaleString()}{' '}
                    {diff !== 0 && (
                      <span className={`text-[10px] ${diff > 0 ? 'text-cyan-300' : 'text-amber-300'}`}>
                        ({diff > 0 ? `+${diff}` : diff})
                      </span>
                    )}
                  </span>
                </div>
              );
            })}
          </div>
        </div>
      </div>

      {/* Time Slider Replay */}
      {activeSim && activeSim.events.length > 0 && (
        <div className="rounded-xl border border-cyan-500/30 bg-[#111F33] p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h3 className="text-sm font-semibold text-white flex items-center gap-2">
                <Sliders className="h-4 w-4 text-cyan-400" /> Simulation Time Slider Replay — {activeSim.name}
              </h3>
              <p className="text-xs text-slate-400">Scrub through each ReliefMind agent reaction step across the simulated timeline.</p>
            </div>
            <span className="font-mono text-xs text-cyan-300">
              Step {sliderStep + 1} / {activeSim.events.length}
            </span>
          </div>

          <input
            type="range"
            min={0}
            max={activeSim.events.length - 1}
            value={sliderStep}
            onChange={(e) => setSliderStep(Number(e.target.value))}
            className="w-full accent-cyan-400"
          />

          {activeStepEvent && (
            <div className="rounded-xl border border-slate-800 bg-[#0D1728] p-4 text-xs space-y-1.5">
              <div className="flex items-center justify-between">
                <span className="font-bold text-cyan-300">{activeStepEvent.event_title}</span>
                <span className="font-mono text-[10px] text-slate-400">
                  Simulated T+{activeStepEvent.step_order * 15}m
                </span>
              </div>
              <p className="text-slate-200">{activeStepEvent.event_detail}</p>
            </div>
          )}
        </div>
      )}
    </AppShell>
  );
}
