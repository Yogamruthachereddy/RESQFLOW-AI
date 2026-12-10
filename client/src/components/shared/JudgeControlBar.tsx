import { CloudRain, PackageMinus, PackagePlus, RotateCcw, ShieldAlert, TrendingUp, Truck, Zap } from 'lucide-react';
import { useState } from 'react';
import { useAuth } from '../../context/AuthContext';
import { apiFetch } from '../../lib/api';

interface TriggerOutcome {
  name: string;
  workflow: {
    workflowId: string;
    results: Array<{
      agentId: string;
      reasoningSummary: string;
      approvalRequired: boolean;
    }>;
    createdApprovals: Array<{ id: string; title: string }>;
  };
}

export function JudgeControlBar({ onTriggered }: { onTriggered?: () => void }) {
  const { user, hasRole, enterDemoMode } = useAuth();
  const [busy, setBusy] = useState<string | null>(null);
  const [lastOutcome, setLastOutcome] = useState<TriggerOutcome | null>(null);
  const [error, setError] = useState<string | null>(null);

  const canTrigger = hasRole('emergency_admin', 'relief_coordinator');

  async function runTrigger(scenarioType: string) {
    setError(null);
    setBusy(scenarioType);
    try {
      if (!user) {
        await enterDemoMode('emergency_admin');
      }
      const res = await apiFetch<TriggerOutcome>('/api/simulations/run', {
        method: 'POST',
        body: JSON.stringify({ scenarioType, applyToLiveDemoState: true }),
      });
      setLastOutcome(res);
      onTriggered?.();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Trigger failed');
    } finally {
      setBusy(null);
    }
  }

  async function handleReset() {
    setError(null);
    setBusy('reset');
    try {
      if (!user) {
        await enterDemoMode('emergency_admin');
      }
      await apiFetch('/api/simulations/reset', { method: 'POST' });
      setLastOutcome(null);
      onTriggered?.();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Reset failed');
    } finally {
      setBusy(null);
    }
  }

  const buttons = [
    { id: 'rainfall_increases', label: 'Simulate Rainfall +28mm', icon: CloudRain, tone: 'border-cyan-500/40 hover:bg-cyan-500/15 text-cyan-200' },
    { id: 'road_closure', label: 'Report Road Closure', icon: ShieldAlert, tone: 'border-red-500/40 hover:bg-red-500/15 text-red-200' },
    { id: 'warehouse_low_water', label: 'Reduce Warehouse Stock', icon: PackageMinus, tone: 'border-amber-500/40 hover:bg-amber-500/15 text-amber-200' },
    { id: 'vehicle_unavailable', label: 'Vehicle Breakdown', icon: Truck, tone: 'border-violet-500/40 hover:bg-violet-500/15 text-violet-200' },
    { id: 'demand_spike', label: 'Increase Regional Demand', icon: TrendingUp, tone: 'border-red-500/40 hover:bg-red-500/15 text-red-200' },
    { id: 'supplier_stock_added', label: 'Add Emergency Supplies', icon: PackagePlus, tone: 'border-teal-500/40 hover:bg-teal-500/15 text-teal-200' },
  ];

  return (
    <div className="rounded-xl border border-cyan-500/30 bg-[#0D1728]/95 p-4 shadow-lg">
      <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
        <div className="flex items-center gap-2">
          <span className="inline-flex h-7 w-7 items-center justify-center rounded-lg bg-cyan-500/20 text-cyan-300">
            <Zap className="h-4 w-4" />
          </span>
          <div>
            <h3 className="text-sm font-semibold text-slate-100">
              Live Judge Interaction — Operation Blue Horizon Trigger Console
            </h3>
            <p className="text-xs text-slate-400">
              Trigger any real-time disaster event to watch all 8 ReliefMind agents react, collaborate, and request human approval.
            </p>
          </div>
        </div>
        {(!user || canTrigger) ? (
          <button
            onClick={handleReset}
            disabled={busy !== null}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-600 bg-[#111F33] px-3 py-1.5 text-xs font-medium text-slate-200 hover:border-cyan-400/50 hover:text-cyan-200 disabled:opacity-50 cursor-pointer"
          >
            <RotateCcw className="h-3.5 w-3.5" />
            {busy === 'reset' ? 'Resetting...' : 'Reset Demo State'}
          </button>
        ) : (
          <span className="rounded-lg border border-slate-700 bg-[#111F33] px-3 py-1 text-[11px] text-slate-400">
            Admin / Coordinator role required to trigger scenarios
          </span>
        )}
      </div>

      <div className="flex flex-wrap gap-2">
        {buttons.map((b) => {
          const Icon = b.icon;
          return (
            <button
              key={b.id}
              onClick={() => runTrigger(b.id)}
              disabled={busy !== null || (Boolean(user) && !canTrigger)}
              className={`inline-flex items-center gap-1.5 rounded-lg border bg-[#111F33] px-3 py-1.5 text-xs font-medium transition cursor-pointer disabled:opacity-40 ${b.tone}`}
            >
              <Icon className="h-3.5 w-3.5" />
              {busy === b.id ? 'Orchestrating...' : b.label}
            </button>
          );
        })}
      </div>

      {error && <div className="mt-2 text-xs text-red-400">{error}</div>}

      {lastOutcome && (
        <div className="mt-3 rounded-lg border border-cyan-500/25 bg-[#080F1D]/80 p-3 text-xs space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="font-semibold text-cyan-300">
              Event Executed: {lastOutcome.name} (Workflow {lastOutcome.workflow.workflowId.slice(0, 8)})
            </span>
            <span className="rounded bg-amber-500/15 px-2 py-0.5 text-amber-300 border border-amber-500/30">
              {lastOutcome.workflow.createdApprovals.length} New Approval(s) Queued
            </span>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-2">
            {lastOutcome.workflow.results.slice(0, 4).map((r) => (
              <div key={r.agentId} className="rounded border border-slate-700/70 bg-[#111F33] p-2">
                <div className="font-semibold text-slate-200 uppercase text-[10px] tracking-wider">{r.agentId.replace('_', ' ')}</div>
                <div className="text-slate-300 mt-0.5 line-clamp-2">{r.reasoningSummary}</div>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
