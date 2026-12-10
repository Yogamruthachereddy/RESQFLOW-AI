import {
  Activity,
  AlertTriangle,
  Bot,
  CheckCircle2,
  Clock,
  Flame,
  Package,
  Truck,
} from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { AppShell } from '../components/layout/AppShell';
import { OperationsMap, type MapRegion, type MapRequest, type MapRoute, type MapVehicle, type MapWarehouse } from '../components/maps/OperationsMap';
import { JudgeControlBar } from '../components/shared/JudgeControlBar';
import { AgentStatusBadge, DataFreshnessBadge, SeverityBadge } from '../components/shared/StatusBadge';
import { useWebSocket } from '../context/WebSocketContext';
import { apiFetch } from '../lib/api';

interface OverviewResponse {
  metrics: {
    activeIncidents: number;
    criticalRequests: number;
    availableSupplies: number;
    activeVehicles: number;
    pendingApprovals: number;
    deliveriesCompleted: number;
  };
  alerts: Array<{ id: string; title: string; severity: string; message: string; zone_name?: string; created_at: string }>;
  agents: Array<{ id: string; name: string; codename: string; status: string; last_output_summary: string; confidence: number }>;
  urgentRequests: Array<{
    id: string;
    request_code: string;
    requester_name: string;
    region_name: string;
    urgency: string;
    status: string;
    priority_score: number;
    underserved_flag: number;
  }>;
  deliveries: Array<{
    id: string;
    delivery_code: string;
    status: string;
    vehicle_code: string | null;
    region_name: string;
    eta_minutes: number | null;
  }>;
  demandOverview: Array<{
    category: string;
    itemName: string;
    availableStockQty: number;
    totalProjectedRequirement: number;
  }>;
  recentTimeline: Array<{ id: string; action: string; actor_role: string; entity_type: string; created_at: string }>;
  lastUpdated: string;
}

export function CommandCenterPage() {
  const { lastEvent } = useWebSocket();
  const [regionFilter, setRegionFilter] = useState('all');
  const [overview, setOverview] = useState<OverviewResponse | null>(null);
  const [mapState, setMapState] = useState<{
    regions: MapRegion[];
    warehouses: MapWarehouse[];
    requests: MapRequest[];
    vehicles: MapVehicle[];
    routes: MapRoute[];
  }>({ regions: [], warehouses: [], requests: [], vehicles: [], routes: [] });

  const loadAll = useCallback(async () => {
    try {
      const [ov, mp] = await Promise.all([
        apiFetch<OverviewResponse>(`/api/dashboard/overview?regionId=${regionFilter}`),
        apiFetch<typeof mapState>('/api/dashboard/map-state'),
      ]);
      setOverview(ov);
      setMapState(mp);
    } catch {
      // keep cached view when offline
    }
  }, [regionFilter]);

  useEffect(() => {
    loadAll();
  }, [loadAll, lastEvent]);

  const kpis = [
    { label: 'Active Disasters', value: overview?.metrics.activeIncidents ?? '—', icon: Flame, tone: 'text-red-400' },
    { label: 'Critical Requests', value: overview?.metrics.criticalRequests ?? '—', icon: AlertTriangle, tone: 'text-amber-400' },
    { label: 'Available Supplies', value: overview?.metrics.availableSupplies?.toLocaleString() ?? '—', icon: Package, tone: 'text-teal-400' },
    { label: 'Active Vehicles', value: overview?.metrics.activeVehicles ?? '—', icon: Truck, tone: 'text-cyan-400' },
    { label: 'Pending Approvals', value: overview?.metrics.pendingApprovals ?? '—', icon: Clock, tone: 'text-violet-400' },
    { label: 'Deliveries Verified', value: overview?.metrics.deliveriesCompleted ?? '—', icon: CheckCircle2, tone: 'text-blue-400' },
  ];

  return (
    <AppShell
      title="Emergency Operations Command Center"
      subtitle="Operation Blue Horizon • Real-Time Multi-Agent Relief Coordination"
    >
      {/* Judge Live Interaction Strip */}
      <JudgeControlBar onTriggered={loadAll} />

      {/* Top Filter & Freshness Row */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <label className="text-xs text-slate-400">Zone Filter:</label>
          <select
            value={regionFilter}
            onChange={(e) => setRegionFilter(e.target.value)}
            className="rounded-lg border border-slate-700 bg-[#111F33] px-3 py-1.5 text-xs text-slate-100 focus:border-cyan-400 focus:outline-none"
          >
            <option value="all">All 5 Operational Zones</option>
            {mapState.regions.map((r) => (
              <option key={r.id} value={r.id}>
                {r.zone_code}: {r.name}
              </option>
            ))}
          </select>
        </div>
        <div className="flex items-center gap-2">
          <DataFreshnessBadge timestamp={overview?.lastUpdated} label="Command Sync" />
          <Link
            to="/agents"
            className="rounded-lg bg-amber-500/15 border border-amber-500/40 px-3 py-1 text-xs font-semibold text-amber-300 hover:bg-amber-500/25"
          >
            Review {overview?.metrics.pendingApprovals ?? 0} Pending Approval(s)
          </Link>
        </div>
      </div>

      {/* 6 Top-Level Metrics */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
        {kpis.map((k) => {
          const Icon = k.icon;
          return (
            <div key={k.label} className="rounded-xl border border-slate-800 bg-[#111F33] p-3.5">
              <div className="flex items-center justify-between text-xs text-slate-400">
                <span>{k.label}</span>
                <Icon className={`h-4 w-4 ${k.tone}`} />
              </div>
              <div className="mt-2 text-2xl font-bold tracking-tight text-white">{k.value}</div>
            </div>
          );
        })}
      </div>

      {/* Main Map + Alerts & Agent Activity */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        <div className="lg:col-span-8 space-y-2">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-semibold text-white">Live Geospatial Operations Map</h2>
            <span className="text-[11px] text-slate-400">Click any zone, depot, vehicle, or route for live telemetry</span>
          </div>
          <OperationsMap
            regions={mapState.regions}
            warehouses={mapState.warehouses}
            requests={mapState.requests}
            vehicles={mapState.vehicles}
            routes={mapState.routes}
            heightClass="h-[440px]"
          />
        </div>

        <div className="lg:col-span-4 space-y-4">
          {/* Critical Alerts */}
          <div className="rounded-xl border border-slate-800 bg-[#111F33] p-4 space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-semibold text-white flex items-center gap-1.5">
                <AlertTriangle className="h-4 w-4 text-red-400" /> Critical Alerts
              </h3>
              <Link to="/disasters" className="text-[11px] text-cyan-400 hover:underline">View All</Link>
            </div>
            <div className="space-y-2 max-h-48 overflow-y-auto pr-1">
              {overview?.alerts.map((a) => (
                <div key={a.id} className="rounded-lg border border-slate-800 bg-[#0D1728] p-2.5 text-xs space-y-1">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-semibold text-slate-100">{a.title}</span>
                    <SeverityBadge severity={a.severity} />
                  </div>
                  <p className="text-slate-400 text-[11px]">{a.message}</p>
                </div>
              ))}
            </div>
          </div>

          {/* ReliefMind Live Agent Activity */}
          <div className="rounded-xl border border-slate-800 bg-[#111F33] p-4 space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-semibold text-white flex items-center gap-1.5">
                <Bot className="h-4 w-4 text-cyan-400" /> ReliefMind Agents
              </h3>
              <Link to="/agents" className="text-[11px] text-cyan-400 hover:underline">Orchestrator</Link>
            </div>
            <div className="space-y-2 max-h-52 overflow-y-auto pr-1">
              {overview?.agents.map((ag) => (
                <div key={ag.id} className="rounded-lg border border-slate-800 bg-[#0D1728] p-2 text-xs">
                  <div className="flex items-center justify-between">
                    <span className="font-semibold text-slate-100">{ag.name}</span>
                    <AgentStatusBadge status={ag.status} />
                  </div>
                  <p className="text-[11px] text-slate-400 mt-1 line-clamp-2">{ag.last_output_summary}</p>
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>

      {/* Supply vs Demand Chart + Urgent Requests + Delivery Status + Timeline */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        <div className="lg:col-span-5 rounded-xl border border-slate-800 bg-[#111F33] p-4 space-y-3">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-semibold text-white">Supply vs Projected Demand</h3>
            <Link to="/analytics" className="text-[11px] text-cyan-400 hover:underline">Shortage Radar</Link>
          </div>
          <div className="h-56">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={overview?.demandOverview ?? []} margin={{ top: 8, right: 8, left: -16, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#1E293B" />
                <XAxis dataKey="category" tick={{ fill: '#94A3B8', fontSize: 10 }} tickFormatter={(v) => String(v).slice(0, 8)} />
                <YAxis tick={{ fill: '#94A3B8', fontSize: 10 }} />
                <Tooltip contentStyle={{ backgroundColor: '#0D1728', borderColor: '#334155', fontSize: '12px' }} />
                <Bar dataKey="availableStockQty" name="Available Stock" fill="#14B8A6" radius={[4, 4, 0, 0]} />
                <Bar dataKey="totalProjectedRequirement" name="Projected Need" fill="#F59E0B" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="lg:col-span-4 rounded-xl border border-slate-800 bg-[#111F33] p-4 space-y-3">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-semibold text-white">Lifeline Priority Queue</h3>
            <Link to="/requests" className="text-[11px] text-cyan-400 hover:underline">Manage</Link>
          </div>
          <div className="space-y-2 max-h-56 overflow-y-auto pr-1">
            {overview?.urgentRequests.map((req) => (
              <div key={req.id} className="rounded-lg border border-slate-800 bg-[#0D1728] p-2.5 text-xs flex items-center justify-between gap-2">
                <div className="min-w-0">
                  <div className="font-semibold text-white truncate">
                    {req.request_code} • {req.region_name}
                  </div>
                  <div className="text-[11px] text-slate-400 truncate">
                    {req.requester_name} • Score {req.priority_score}
                  </div>
                </div>
                <SeverityBadge severity={req.urgency} />
              </div>
            ))}
          </div>
        </div>

        <div className="lg:col-span-3 rounded-xl border border-slate-800 bg-[#111F33] p-4 space-y-3">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-semibold text-white flex items-center gap-1.5">
              <Activity className="h-4 w-4 text-teal-400" /> Event Timeline
            </h3>
          </div>
          <div className="space-y-2 max-h-56 overflow-y-auto pr-1 text-[11px]">
            {overview?.recentTimeline.map((ev) => (
              <div key={ev.id} className="border-l-2 border-cyan-500/50 pl-2.5 py-0.5">
                <div className="font-medium text-slate-200">{ev.action}</div>
                <div className="text-slate-400">
                  {ev.actor_role} • {new Date(ev.created_at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>
    </AppShell>
  );
}
