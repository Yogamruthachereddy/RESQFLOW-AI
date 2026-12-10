import { BarChart3, Download, Printer, Radar, Scale, ShieldCheck } from 'lucide-react';
import { useEffect, useState } from 'react';
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { AppShell } from '../components/layout/AppShell';
import { DataFreshnessBadge } from '../components/shared/StatusBadge';
import { apiFetch } from '../lib/api';

interface ImpactPayload {
  impact: {
    totalRequests: number;
    fulfilledRequests: number;
    unresolvedRequests: number;
    totalDeliveries: number;
    completedDeliveries: number;
    resourceUtilizationPct: number;
    underservedZonesCount: number;
  };
  regionalBreakdown: Array<{
    id: string;
    zone_code: string;
    name: string;
    severity: string;
    population_affected: number;
    prior_assistance_count: number;
    underserved_flag: number;
    total_requested_units: number;
    total_allocated_units: number;
    total_fulfilled_units: number;
  }>;
  warehouseEfficiency: Array<{ code: string; name: string; available_units: number; reserved_units: number; dispatched_units: number }>;
  orgContributions: Array<{ name: string; type: string; orders_supported: number; supply_offers_count: number }>;
  distributionRecords: Array<{ id: string; receipt_code: string; region_name: string; category: string; quantity_delivered: number; supply_id: string; verified_by_name: string }>;
  generatedAt: string;
}

interface RadarRow {
  category: string;
  itemName: string;
  unit: string;
  submittedDemandQty: number;
  aiEstimatedDemandQty: number;
  availableStockQty: number;
  supplyDeficit: number;
  coveragePct: number;
  explanation: string;
}

export function AnalyticsImpactPage() {
  const [impactData, setImpactData] = useState<ImpactPayload | null>(null);
  const [radar, setRadar] = useState<RadarRow[]>([]);
  const [auditLogs, setAuditLogs] = useState<Array<{ id: string; action: string; actor_role: string; entity_type: string; created_at: string }>>([]);
  const [freshness, setFreshness] = useState<string | null>(null);

  useEffect(() => {
    Promise.all([
      apiFetch<ImpactPayload>('/api/analytics/impact'),
      apiFetch<{ radar: RadarRow[]; dataFreshness: string }>('/api/analytics/shortage-radar'),
      apiFetch<{ auditLogs: typeof auditLogs }>('/api/analytics/audit-logs'),
    ])
      .then(([imp, rad, aud]) => {
        setImpactData(imp);
        setRadar(rad.radar);
        setFreshness(rad.dataFreshness);
        setAuditLogs(aud.auditLogs);
      })
      .catch(() => undefined);
  }, []);

  return (
    <AppShell
      title="ImpactIQ — Analytics, Shortage Radar & Accountability"
      subtitle="SmartShortage Radar • Regional Fairness Indicators • Proof of Relief Exports"
    >
      <div className="flex flex-wrap items-center justify-between gap-3">
        <DataFreshnessBadge timestamp={freshness ?? impactData?.generatedAt} label="Analytics Snapshot" />
        <div className="flex gap-2">
          <a
            href="/api/analytics/export-csv"
            download="resqflow-impact-report.csv"
            className="inline-flex items-center gap-1.5 rounded-lg border border-cyan-500/40 bg-[#111F33] px-3 py-1.5 text-xs font-semibold text-cyan-200 hover:bg-cyan-500/15"
          >
            <Download className="h-3.5 w-3.5" /> Export CSV Report
          </a>
          <button
            onClick={() => window.print()}
            className="inline-flex items-center gap-1.5 rounded-lg bg-[#2563EB] px-3 py-1.5 text-xs font-semibold text-white hover:bg-blue-600 cursor-pointer"
          >
            <Printer className="h-3.5 w-3.5" /> Print / Save PDF Report
          </button>
        </div>
      </div>

      {/* Top Impact Summary */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="rounded-xl border border-slate-800 bg-[#111F33] p-4">
          <div className="text-xs text-slate-400">Request Fulfillment</div>
          <div className="text-2xl font-bold text-white mt-1">
            {impactData?.impact.fulfilledRequests ?? 0} / {impactData?.impact.totalRequests ?? 0}
          </div>
        </div>
        <div className="rounded-xl border border-slate-800 bg-[#111F33] p-4">
          <div className="text-xs text-slate-400">Verified Deliveries</div>
          <div className="text-2xl font-bold text-teal-300 mt-1">
            {impactData?.impact.completedDeliveries ?? 0} / {impactData?.impact.totalDeliveries ?? 0}
          </div>
        </div>
        <div className="rounded-xl border border-slate-800 bg-[#111F33] p-4">
          <div className="text-xs text-slate-400">Resource Utilization</div>
          <div className="text-2xl font-bold text-cyan-300 mt-1">{impactData?.impact.resourceUtilizationPct ?? 0}%</div>
        </div>
        <div className="rounded-xl border border-slate-800 bg-[#111F33] p-4">
          <div className="text-xs text-slate-400">Underserved Zones Flagged</div>
          <div className="text-2xl font-bold text-amber-300 mt-1">{impactData?.impact.underservedZonesCount ?? 0}</div>
        </div>
      </div>

      {/* Fairness Dashboard & Regional Distribution Chart */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        <div className="lg:col-span-6 rounded-xl border border-slate-800 bg-[#111F33] p-4 space-y-3">
          <h2 className="text-sm font-semibold text-white flex items-center gap-2">
            <Scale className="h-4 w-4 text-violet-400" /> Regional Fairness & Demand Fulfillment
          </h2>
          <div className="h-64">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={impactData?.regionalBreakdown ?? []}>
                <CartesianGrid strokeDasharray="3 3" stroke="#1E293B" />
                <XAxis dataKey="zone_code" tick={{ fill: '#94A3B8', fontSize: 11 }} />
                <YAxis tick={{ fill: '#94A3B8', fontSize: 11 }} />
                <Tooltip contentStyle={{ backgroundColor: '#0D1728', borderColor: '#334155', fontSize: '12px' }} />
                <Bar dataKey="total_requested_units" name="Requested Units" fill="#F59E0B" radius={[4, 4, 0, 0]} />
                <Bar dataKey="total_allocated_units" name="Allocated Units" fill="#2563EB" radius={[4, 4, 0, 0]} />
                <Bar dataKey="total_fulfilled_units" name="Fulfilled Units" fill="#14B8A6" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="lg:col-span-6 rounded-xl border border-slate-800 bg-[#111F33] p-4 space-y-3">
          <h2 className="text-sm font-semibold text-white flex items-center gap-2">
            <BarChart3 className="h-4 w-4 text-cyan-400" /> Fairness Indicator Breakdown
          </h2>
          <div className="space-y-2">
            {impactData?.regionalBreakdown.map((r) => (
              <div key={r.id} className="rounded-lg border border-slate-800 bg-[#0D1728] p-3 text-xs flex flex-wrap items-center justify-between gap-2">
                <div>
                  <div className="font-semibold text-white">
                    {r.zone_code} — {r.name}
                  </div>
                  <div className="text-[11px] text-slate-400">
                    Affected: {r.population_affected.toLocaleString()} • Prior Dispatches: {r.prior_assistance_count}
                  </div>
                </div>
                {r.underserved_flag === 1 ? (
                  <span className="rounded bg-amber-500/20 border border-amber-500/40 px-2 py-0.5 text-[10px] font-semibold text-amber-300">
                    Repeatedly Underserved
                  </span>
                ) : (
                  <span className="rounded bg-teal-500/15 border border-teal-500/30 px-2 py-0.5 text-[10px] font-semibold text-teal-300">
                    Active Coverage
                  </span>
                )}
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* SmartShortage Radar */}
      <div className="rounded-xl border border-slate-800 bg-[#111F33] p-4 space-y-3 overflow-x-auto">
        <div className="flex items-center justify-between">
          <h2 className="text-sm font-semibold text-white flex items-center gap-2">
            <Radar className="h-4 w-4 text-cyan-400" /> SmartShortage Radar — 10 Essential Categories
          </h2>
          <span className="text-[11px] text-slate-400">Separates submitted requests from AI-estimated population demand</span>
        </div>
        <table className="w-full text-left text-xs">
          <thead className="border-b border-slate-800 text-slate-400">
            <tr>
              <th className="py-2 pr-3">Category</th>
              <th className="py-2 pr-3">Submitted Req</th>
              <th className="py-2 pr-3">AI-Estimated</th>
              <th className="py-2 pr-3">Available Stock</th>
              <th className="py-2 pr-3">Deficit</th>
              <th className="py-2 pr-3">Coverage</th>
              <th className="py-2">Explainable Forecast</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-800/70">
            {radar.map((row) => (
              <tr key={row.category} className="hover:bg-[#0D1728]">
                <td className="py-2 pr-3 font-semibold text-white">{row.itemName}</td>
                <td className="py-2 pr-3 text-slate-300">{row.submittedDemandQty.toLocaleString()}</td>
                <td className="py-2 pr-3 text-cyan-300">{row.aiEstimatedDemandQty.toLocaleString()}</td>
                <td className="py-2 pr-3 text-teal-300">{row.availableStockQty.toLocaleString()}</td>
                <td className="py-2 pr-3 font-semibold text-red-300">{row.supplyDeficit > 0 ? row.supplyDeficit.toLocaleString() : '0'}</td>
                <td className="py-2 pr-3 font-mono">{row.coveragePct}%</td>
                <td className="py-2 text-[11px] text-slate-400">{row.explanation}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {/* Digital Delivery Receipts & Append-only Audit Trail */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        <div className="rounded-xl border border-slate-800 bg-[#111F33] p-4 space-y-2.5">
          <h3 className="text-sm font-semibold text-white flex items-center gap-2">
            <ShieldCheck className="h-4 w-4 text-teal-400" /> Digital Delivery Receipts (Proof of Relief)
          </h3>
          {impactData?.distributionRecords.map((dr) => (
            <div key={dr.id} className="rounded-lg border border-slate-800 bg-[#0D1728] p-3 text-xs">
              <div className="flex justify-between font-mono text-teal-300">
                <span>{dr.receipt_code}</span>
                <span>{dr.supply_id}</span>
              </div>
              <div className="text-white mt-1">
                {dr.quantity_delivered} {dr.category} delivered to {dr.region_name}
              </div>
              <div className="text-[11px] text-slate-400">Verified by: {dr.verified_by_name}</div>
            </div>
          ))}
        </div>

        <div className="rounded-xl border border-slate-800 bg-[#111F33] p-4 space-y-2">
          <h3 className="text-sm font-semibold text-white">Append-Only Audit Trail</h3>
          <div className="space-y-1.5 max-h-64 overflow-y-auto pr-1 text-[11px]">
            {auditLogs.map((l) => (
              <div key={l.id} className="rounded border border-slate-800 bg-[#0D1728] px-2.5 py-1.5 flex justify-between gap-2">
                <span className="font-mono text-cyan-300">{l.action}</span>
                <span className="text-slate-400">{l.actor_role} • {new Date(l.created_at).toLocaleTimeString()}</span>
              </div>
            ))}
          </div>
        </div>
      </div>
    </AppShell>
  );
}
