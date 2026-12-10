import { CheckCircle2, Send, Truck } from 'lucide-react';
import React, { useCallback, useEffect, useState } from 'react';
import { AppShell } from '../components/layout/AppShell';
import { OperationsMap, type MapRoute, type MapVehicle } from '../components/maps/OperationsMap';
import { GpsSourceBadge, RouteStatusBadge } from '../components/shared/StatusBadge';
import { useAuth } from '../context/AuthContext';
import { useWebSocket } from '../context/WebSocketContext';
import { apiFetch } from '../lib/api';

interface FleetPayload {
  vehicles: Array<MapVehicle & { capacity_units: number; fuel_pct: number; water_ford_capable: number; organisation_name: string }>;
  deliveries: Array<{
    id: string;
    delivery_code: string;
    order_code: string;
    request_code: string;
    warehouse_code: string;
    region_name: string;
    vehicle_code: string | null;
    driver_name: string | null;
    route_code: string | null;
    route_name: string | null;
    route_status: string | null;
    routeStatusLabel: string;
    status: string;
    eta_minutes: number | null;
    proof_qr_code: string | null;
    proof_recipient_name: string | null;
    events: Array<{ id: string; stage: string; description: string; created_at: string }>;
  }>;
  pendingOrders: Array<{ id: string; order_code: string; request_code: string; region_name: string; warehouse_code: string }>;
}

export function FleetDeliveryPage() {
  const { hasRole } = useAuth();
  const { lastEvent } = useWebSocket();
  const [fleet, setFleet] = useState<FleetPayload | null>(null);
  const [routes, setRoutes] = useState<MapRoute[]>([]);
  const [orderId, setOrderId] = useState('');
  const [vehicleId, setVehicleId] = useState('');
  const [routeId, setRouteId] = useState('');
  const [msg, setMsg] = useState<string | null>(null);
  const [recipientMap, setRecipientMap] = useState<Record<string, string>>({});

  const load = useCallback(async () => {
    const [fl, rt] = await Promise.all([
      apiFetch<FleetPayload>('/api/fleet'),
      apiFetch<{ routes: MapRoute[] }>('/api/routes'),
    ]);
    setFleet(fl);
    setRoutes(rt.routes);
    if (!orderId && fl.pendingOrders.length > 0) setOrderId(fl.pendingOrders[0].id);
    const firstAvail = fl.vehicles.find((v) => v.status === 'available');
    if (!vehicleId && firstAvail) setVehicleId(firstAvail.id);
    const firstOpenRoute = rt.routes.find((r) => r.status !== 'closed_verified_report');
    if (!routeId && firstOpenRoute) setRouteId(firstOpenRoute.id);
  }, [orderId, vehicleId, routeId]);

  useEffect(() => {
    load().catch(() => undefined);
  }, [load, lastEvent]);

  async function handleDispatch(e: React.FormEvent) {
    e.preventDefault();
    setMsg(null);
    try {
      const res = await apiFetch<{ deliveryCode: string }>('/api/fleet/dispatch', {
        method: 'POST',
        body: JSON.stringify({ orderId, vehicleId, routeId }),
      });
      setMsg(`Dispatched ${res.deliveryCode} via Workflow C.`);
      await load();
    } catch (err) {
      setMsg(err instanceof Error ? err.message : 'Dispatch failed');
    }
  }

  async function updateStatus(deliveryId: string, status: 'in_transit' | 'delayed' | 'arrived') {
    setMsg(null);
    try {
      await apiFetch(`/api/fleet/deliveries/${deliveryId}/status`, {
        method: 'POST',
        body: JSON.stringify({ status }),
      });
      setMsg(`Updated delivery status to ${status}.`);
      await load();
    } catch (err) {
      setMsg(err instanceof Error ? err.message : 'Status update failed');
    }
  }

  async function confirmProof(deliveryId: string) {
    setMsg(null);
    try {
      const recipientName = recipientMap[deliveryId] || 'Camp Relief Officer';
      const res = await apiFetch<{ receiptCode: string }>(`/api/fleet/deliveries/${deliveryId}/confirm-proof`, {
        method: 'POST',
        body: JSON.stringify({ recipientName, notes: 'Verified on-site Proof of Relief delivery confirmation.' }),
      });
      setMsg(`Confirmed Delivery! Receipt: ${res.receiptCode}. Inventory & ImpactIQ updated.`);
      await load();
    } catch (err) {
      setMsg(err instanceof Error ? err.message : 'Confirmation failed');
    }
  }

  const canDispatch = hasRole('emergency_admin', 'relief_coordinator');
  const canDrive = hasRole('emergency_admin', 'relief_coordinator', 'driver', 'volunteer', 'warehouse_manager');

  return (
    <AppShell
      title="Fleet & Delivery Coordination Center"
      subtitle="FleetSync Telemetry Transparency • Workflow C Dispatch • Driver Proof of Relief"
    >
      {msg && (
        <div className="rounded-xl border border-teal-500/40 bg-teal-500/15 px-4 py-2 text-xs text-teal-200">{msg}</div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        <div className="lg:col-span-7">
          <OperationsMap vehicles={fleet?.vehicles ?? []} routes={routes} showRequests={false} heightClass="h-[360px]" />
        </div>

        {/* Dispatch Approved Order (Workflow C) */}
        <form onSubmit={handleDispatch} className="lg:col-span-5 rounded-xl border border-slate-800 bg-[#111F33] p-5 space-y-3">
          <h2 className="text-sm font-semibold text-white flex items-center gap-2">
            <Truck className="h-4 w-4 text-cyan-400" /> Dispatch Approved Supply Order (Workflow C)
          </h2>
          {fleet?.pendingOrders.length === 0 ? (
            <div className="rounded-lg border border-slate-800 bg-[#0D1728] p-3 text-xs text-slate-400">
              No un-dispatched approved orders waiting. Approve a FairShare allocation in the Agent Center to queue a new dispatch.
            </div>
          ) : (
            <>
              <div>
                <label className="block text-xs text-slate-400 mb-1">Approved Order</label>
                <select value={orderId} onChange={(e) => setOrderId(e.target.value)} className="w-full rounded-lg border border-slate-700 bg-[#080F1D] px-3 py-2 text-xs text-white">
                  {fleet?.pendingOrders.map((o) => (
                    <option key={o.id} value={o.id}>{o.order_code} ({o.request_code} → {o.region_name})</option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs text-slate-400 mb-1">Eligible Vehicle</label>
                <select value={vehicleId} onChange={(e) => setVehicleId(e.target.value)} className="w-full rounded-lg border border-slate-700 bg-[#080F1D] px-3 py-2 text-xs text-white">
                  {fleet?.vehicles.filter((v) => v.status === 'available').map((v) => (
                    <option key={v.id} value={v.id}>{v.vehicle_code} — {v.name} (Cap {v.capacity_units})</option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs text-slate-400 mb-1">Evaluated Corridor</label>
                <select value={routeId} onChange={(e) => setRouteId(e.target.value)} className="w-full rounded-lg border border-slate-700 bg-[#080F1D] px-3 py-2 text-xs text-white">
                  {routes.filter((r) => r.status !== 'closed_verified_report').map((r) => (
                    <option key={r.id} value={r.id}>{r.route_code} — {r.route_name}</option>
                  ))}
                </select>
              </div>
              <button
                disabled={!canDispatch}
                type="submit"
                className="w-full flex items-center justify-center gap-1.5 rounded-lg bg-[#2563EB] py-2 text-xs font-semibold text-white hover:bg-blue-600 disabled:opacity-40 cursor-pointer"
              >
                <Send className="h-3.5 w-3.5" /> {canDispatch ? 'Approve & Dispatch Vehicle' : 'Coordinator Role Required'}
              </button>
            </>
          )}

          {/* Fleet Telemetry Legend */}
          <div className="pt-2 border-t border-slate-800 text-[11px] text-slate-400 space-y-1">
            <div className="font-semibold text-slate-300">Telemetry Source Policy:</div>
            <div>FleetSync explicitly separates Real GPS, Simulated Demo positions, and Last Known cached coordinates.</div>
          </div>
        </form>
      </div>

      {/* Deliveries Queue + Proof of Relief Controls */}
      <div className="space-y-3">
        <h2 className="text-sm font-semibold text-white">Active & Completed Deliveries</h2>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {fleet?.deliveries.map((d) => (
            <div key={d.id} className="rounded-xl border border-slate-800 bg-[#111F33] p-4 space-y-2.5 text-xs">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <span className="font-mono font-bold text-cyan-300">{d.delivery_code}</span>
                  <span className="text-white font-semibold">{d.order_code} → {d.region_name}</span>
                </div>
                <span className={`rounded px-2 py-0.5 text-[10px] font-semibold uppercase ${
                  d.status === 'delivered' ? 'bg-teal-500/15 text-teal-300' : d.status === 'reroute_pending' || d.status === 'delayed' ? 'bg-red-500/15 text-red-300' : 'bg-blue-500/15 text-blue-300'
                }`}>
                  {d.status.replace('_', ' ')}
                </span>
              </div>

              <div className="text-slate-300 flex flex-wrap gap-3">
                <span>Vehicle: <strong>{d.vehicle_code ?? 'Unassigned'}</strong></span>
                <span>Driver: <strong>{d.driver_name ?? 'TBD'}</strong></span>
                <span>ETA: <strong>{d.eta_minutes !== null ? `${d.eta_minutes} min` : 'Pending reroute'}</strong></span>
              </div>

              {d.route_status && <RouteStatusBadge status={d.route_status} label={d.routeStatusLabel} />}

              {d.status !== 'delivered' && canDrive && (
                <div className="pt-2 border-t border-slate-800 space-y-2">
                  <div className="flex flex-wrap gap-1.5">
                    <button onClick={() => updateStatus(d.id, 'in_transit')} className="rounded border border-cyan-500/40 px-2.5 py-1 text-[11px] text-cyan-200 hover:bg-cyan-500/15 cursor-pointer">
                      Mark In Transit
                    </button>
                    <button onClick={() => updateStatus(d.id, 'delayed')} className="rounded border border-amber-500/40 px-2.5 py-1 text-[11px] text-amber-200 hover:bg-amber-500/15 cursor-pointer">
                      Report Delay
                    </button>
                    <button onClick={() => updateStatus(d.id, 'arrived')} className="rounded border border-blue-500/40 px-2.5 py-1 text-[11px] text-blue-200 hover:bg-blue-500/15 cursor-pointer">
                      Mark Arrived
                    </button>
                  </div>
                  <div className="flex gap-2">
                    <input
                      value={recipientMap[d.id] ?? ''}
                      onChange={(e) => setRecipientMap({ ...recipientMap, [d.id]: e.target.value })}
                      placeholder="Recipient name for Proof of Relief"
                      className="flex-1 rounded border border-slate-700 bg-[#080F1D] px-2.5 py-1 text-[11px] text-white"
                    />
                    <button
                      onClick={() => confirmProof(d.id)}
                      className="inline-flex items-center gap-1 rounded bg-teal-600 px-3 py-1 text-[11px] font-semibold text-white hover:bg-teal-500 cursor-pointer"
                    >
                      <CheckCircle2 className="h-3.5 w-3.5" /> Confirm Delivery
                    </button>
                  </div>
                </div>
              )}

              {d.status === 'delivered' && (
                <div className="rounded bg-teal-500/10 border border-teal-500/30 p-2 text-[11px] text-teal-200">
                  Proof of Relief Receipt: <span className="font-mono font-bold">{d.proof_qr_code}</span> • Verified by {d.proof_recipient_name}
                </div>
              )}
            </div>
          ))}
        </div>
      </div>

      {/* 8 Vehicles Table */}
      <div className="rounded-xl border border-slate-800 bg-[#111F33] p-4 overflow-x-auto">
        <h3 className="text-sm font-semibold text-white mb-3">Fleet Registry & Telemetry Sources</h3>
        <table className="w-full text-left text-xs">
          <thead className="border-b border-slate-800 text-slate-400">
            <tr>
              <th className="py-2 pr-3">Code</th>
              <th className="py-2 pr-3">Vehicle</th>
              <th className="py-2 pr-3">Driver</th>
              <th className="py-2 pr-3">Capacity</th>
              <th className="py-2 pr-3">Flood Ford</th>
              <th className="py-2 pr-3">Status</th>
              <th className="py-2">Location Source</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-800/70">
            {fleet?.vehicles.map((v) => (
              <tr key={v.id} className="hover:bg-[#0D1728]">
                <td className="py-2 pr-3 font-mono text-cyan-300">{v.vehicle_code}</td>
                <td className="py-2 pr-3 text-white">{v.name}</td>
                <td className="py-2 pr-3 text-slate-300">{v.driver_name ?? 'Unassigned'}</td>
                <td className="py-2 pr-3 text-slate-300">{v.capacity_units} units</td>
                <td className="py-2 pr-3 text-slate-300">{v.water_ford_capable ? 'Yes (4x4/Boat)' : 'Standard'}</td>
                <td className="py-2 pr-3 uppercase text-[11px] text-slate-200">{v.status}</td>
                <td className="py-2"><GpsSourceBadge source={v.location_source} /></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </AppShell>
  );
}
