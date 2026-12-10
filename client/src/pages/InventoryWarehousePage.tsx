import { AlertTriangle, CheckCircle2, PackagePlus, QrCode, Search, Warehouse } from 'lucide-react';
import { QRCodeSVG } from 'qrcode.react';
import React, { useEffect, useState } from 'react';
import { AppShell } from '../components/layout/AppShell';
import { OperationsMap, type MapWarehouse } from '../components/maps/OperationsMap';
import { useAuth } from '../context/AuthContext';
import { apiFetch } from '../lib/api';

interface InventoryPayload {
  warehouses: Array<MapWarehouse & { region_name: string; capacity_units: number; organisation_name: string }>;
  items: Array<{
    id: string;
    warehouse_id: string;
    warehouse_code: string;
    category: string;
    item_name: string;
    unit: string;
    available_qty: number;
    reserved_qty: number;
    dispatched_qty: number;
    reorder_threshold: number;
  }>;
  batches: Array<{
    id: string;
    supply_id: string;
    warehouse_code: string;
    supplier_name: string;
    category: string;
    quantity_initial: number;
    quantity_remaining: number;
    expiry_date: string | null;
    qr_payload: string;
    stage: string;
  }>;
  lowStockAlerts: Array<{ id: string; warehouse_code: string; item_name: string; available_qty: number; reorder_threshold: number; unit: string }>;
  expiryAlerts: Array<{ id: string; supply_id: string; warehouse_code: string; category: string; expiry_date: string; quantity_remaining: number }>;
}

interface ScanTrace {
  batch: {
    supply_id: string;
    warehouse_code: string;
    warehouse_name: string;
    supplier_name: string;
    item_name: string;
    quantity_initial: number;
    quantity_remaining: number;
    stage: string;
    qr_payload: string;
  };
  journey: {
    stages: string[];
    currentStage: string;
    events: Array<{ id: string; stage: string; description: string; delivery_code: string; created_at: string }>;
    distributions: Array<{ id: string; receipt_code: string; region_name: string; quantity_delivered: number; verified_by_name: string }>;
  };
}

export function InventoryWarehousePage() {
  const { hasRole } = useAuth();
  const [data, setData] = useState<InventoryPayload | null>(null);
  const [scanInput, setScanInput] = useState('SUP-BH-1001');
  const [scanResult, setScanResult] = useState<ScanTrace | null>(null);
  const [scanError, setScanError] = useState<string | null>(null);

  // Batch intake form
  const [whId, setWhId] = useState('');
  const [cat, setCat] = useState('essential_medicines');
  const [qty, setQty] = useState(250);
  const [supplier, setSupplier] = useState('Godavari MedSupply & Pharma');
  const [msg, setMsg] = useState<string | null>(null);

  async function load() {
    const res = await apiFetch<InventoryPayload>('/api/inventory');
    setData(res);
    if (!whId && res.warehouses.length > 0) setWhId(res.warehouses[0].id);
  }

  useEffect(() => {
    load().catch(() => undefined);
    handleScan('SUP-BH-1001');
  }, []);

  async function handleScan(supplyIdToScan: string) {
    setScanError(null);
    try {
      const res = await apiFetch<ScanTrace>(`/api/inventory/batches/scan/${encodeURIComponent(supplyIdToScan)}`);
      setScanResult(res);
    } catch (err) {
      setScanResult(null);
      setScanError(err instanceof Error ? err.message : 'Batch not found');
    }
  }

  async function handleAddBatch(e: React.FormEvent) {
    e.preventDefault();
    setMsg(null);
    try {
      const res = await apiFetch<{ batch: { supplyId: string } }>('/api/inventory/batches', {
        method: 'POST',
        body: JSON.stringify({
          warehouseId: whId,
          category: cat,
          itemName: cat.replace(/_/g, ' '),
          unit: 'units',
          quantity: Number(qty),
          supplierName: supplier,
        }),
      });
      setMsg(`Registered batch ${res.batch.supplyId} into warehouse inventory.`);
      await load();
      setScanInput(res.batch.supplyId);
      await handleScan(res.batch.supplyId);
    } catch (err) {
      setMsg(err instanceof Error ? err.message : 'Batch intake failed');
    }
  }

  const canMutate = hasRole('emergency_admin', 'relief_coordinator', 'warehouse_manager', 'ngo_supplier');

  return (
    <AppShell
      title="Inventory, Warehouses & Proof of Relief"
      subtitle="Transaction-Safe Stock Ledger • Expiry Alerts • QR Batch Traceability"
    >
      {msg && (
        <div className="rounded-lg border border-teal-500/40 bg-teal-500/15 px-4 py-2 text-xs text-teal-200">{msg}</div>
      )}

      {/* Alerts + Map */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        <div className="lg:col-span-6 space-y-3">
          <OperationsMap warehouses={data?.warehouses ?? []} showRequests={false} showVehicles={false} showRoutes={false} heightClass="h-[300px]" />
          <div className="grid grid-cols-2 gap-3">
            {data?.warehouses.map((w) => (
              <div key={w.id} className="rounded-xl border border-slate-800 bg-[#111F33] p-3 text-xs">
                <div className="flex items-center justify-between">
                  <span className="font-mono font-bold text-cyan-300">{w.code}</span>
                  <span className={`rounded px-1.5 py-0.5 text-[10px] ${w.status === 'low_stock' ? 'bg-amber-500/20 text-amber-300' : 'bg-teal-500/15 text-teal-300'}`}>
                    {w.status}
                  </span>
                </div>
                <div className="font-semibold text-white mt-1">{w.name}</div>
                <div className="text-slate-400 text-[11px]">{w.organisation_name}</div>
              </div>
            ))}
          </div>
        </div>

        {/* Proof of Relief QR Scanner & Journey */}
        <div className="lg:col-span-6 rounded-xl border border-cyan-500/30 bg-[#111F33] p-5 space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-semibold text-white flex items-center gap-2">
              <QrCode className="h-4 w-4 text-cyan-400" /> Proof of Relief — End-to-End Supply Traceability
            </h2>
          </div>

          <div className="flex gap-2">
            <input
              value={scanInput}
              onChange={(e) => setScanInput(e.target.value)}
              placeholder="Enter or scan Supply ID (e.g., SUP-BH-1001)"
              className="flex-1 rounded-lg border border-slate-700 bg-[#080F1D] px-3 py-2 text-xs font-mono text-white"
            />
            <button
              onClick={() => handleScan(scanInput)}
              className="inline-flex items-center gap-1.5 rounded-lg bg-[#2563EB] px-4 py-2 text-xs font-semibold text-white cursor-pointer"
            >
              <Search className="h-3.5 w-3.5" /> Trace Batch
            </button>
          </div>

          {scanError && <div className="text-xs text-red-400">{scanError}</div>}

          {scanResult && (
            <div className="space-y-4">
              <div className="flex flex-wrap items-center gap-4 rounded-xl border border-slate-800 bg-[#0D1728] p-3.5">
                <div className="rounded-lg bg-white p-2">
                  <QRCodeSVG value={scanResult.batch.qr_payload} size={86} />
                </div>
                <div className="flex-1 text-xs space-y-1">
                  <div className="font-mono font-bold text-cyan-300 text-sm">{scanResult.batch.supply_id}</div>
                  <div className="text-white font-semibold">{scanResult.batch.item_name}</div>
                  <div className="text-slate-400">Origin Depot: {scanResult.batch.warehouse_code} ({scanResult.batch.warehouse_name})</div>
                  <div className="text-slate-400">Supplier: {scanResult.batch.supplier_name}</div>
                  <div className="text-teal-300 font-medium">
                    Remaining: {scanResult.batch.quantity_remaining} / {scanResult.batch.quantity_initial}
                  </div>
                </div>
              </div>

              {/* 6-Stage Journey Bar */}
              <div className="grid grid-cols-3 sm:grid-cols-6 gap-1.5 text-center text-[10px]">
                {scanResult.journey.stages.map((st, idx) => {
                  const activeIdx = scanResult.journey.stages.indexOf(scanResult.journey.currentStage);
                  const reached = idx <= activeIdx;
                  return (
                    <div
                      key={st}
                      className={`rounded border px-1 py-1.5 font-semibold uppercase ${
                        reached ? 'border-teal-500/50 bg-teal-500/15 text-teal-200' : 'border-slate-800 bg-[#080F1D] text-slate-500'
                      }`}
                    >
                      {st.replace('_', ' ')}
                    </div>
                  );
                })}
              </div>

              {scanResult.journey.events.length > 0 && (
                <div className="space-y-1.5 text-xs">
                  <div className="font-semibold text-slate-300">Auditable Movement History:</div>
                  {scanResult.journey.events.map((ev) => (
                    <div key={ev.id} className="rounded border border-slate-800 bg-[#080F1D] px-2.5 py-1.5 text-[11px] text-slate-300">
                      <span className="font-mono text-cyan-300">{ev.delivery_code}</span> [{ev.stage}] — {ev.description}
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>
      </div>

      {/* Low Stock & Expiry Alerts + Register Batch */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        <div className="lg:col-span-4 rounded-xl border border-amber-500/30 bg-[#111F33] p-4 space-y-3">
          <h3 className="text-sm font-semibold text-amber-300 flex items-center gap-1.5">
            <AlertTriangle className="h-4 w-4" /> StockWise Shortage & Expiry Alerts
          </h3>
          <div className="space-y-2 text-xs">
            {data?.lowStockAlerts.map((a) => (
              <div key={a.id} className="rounded-lg border border-red-500/30 bg-red-500/10 p-2.5">
                <div className="font-semibold text-red-200">{a.warehouse_code}: {a.item_name}</div>
                <div className="text-red-300/90 text-[11px]">
                  Available {a.available_qty} {a.unit} (below threshold {a.reorder_threshold})
                </div>
              </div>
            ))}
            {data?.expiryAlerts.map((ex) => (
              <div key={ex.id} className="rounded-lg border border-amber-500/30 bg-amber-500/10 p-2.5">
                <div className="font-semibold text-amber-200">Near Expiry: {ex.supply_id} ({ex.warehouse_code})</div>
                <div className="text-amber-300 text-[11px]">
                  {ex.category} • {ex.quantity_remaining} units expire {ex.expiry_date}
                </div>
              </div>
            ))}
          </div>
        </div>

        {/* Register Stock Batch */}
        <form onSubmit={handleAddBatch} className="lg:col-span-4 rounded-xl border border-slate-800 bg-[#111F33] p-4 space-y-3">
          <h3 className="text-sm font-semibold text-white flex items-center gap-1.5">
            <PackagePlus className="h-4 w-4 text-teal-400" /> Register New Supply Batch
          </h3>
          <select value={whId} onChange={(e) => setWhId(e.target.value)} className="w-full rounded-lg border border-slate-700 bg-[#080F1D] px-3 py-1.5 text-xs text-white">
            {data?.warehouses.map((w) => <option key={w.id} value={w.id}>{w.code} — {w.name}</option>)}
          </select>
          <div className="grid grid-cols-2 gap-2">
            <select value={cat} onChange={(e) => setCat(e.target.value)} className="rounded-lg border border-slate-700 bg-[#080F1D] px-2 py-1.5 text-xs text-white">
              <option value="essential_medicines">essential_medicines</option>
              <option value="drinking_water">drinking_water</option>
              <option value="food_packets">food_packets</option>
              <option value="first_aid_kits">first_aid_kits</option>
              <option value="blankets">blankets</option>
            </select>
            <input type="number" min={1} value={qty} onChange={(e) => setQty(Number(e.target.value))} className="rounded-lg border border-slate-700 bg-[#080F1D] px-3 py-1.5 text-xs text-white" />
          </div>
          <input value={supplier} onChange={(e) => setSupplier(e.target.value)} className="w-full rounded-lg border border-slate-700 bg-[#080F1D] px-3 py-1.5 text-xs text-white" />
          <button
            disabled={!canMutate}
            type="submit"
            className="w-full rounded-lg bg-teal-600 py-2 text-xs font-semibold text-white hover:bg-teal-500 disabled:opacity-40 cursor-pointer"
          >
            {canMutate ? 'Register Batch & Generate QR Supply ID' : 'Warehouse / Admin Role Required'}
          </button>
        </form>

        {/* Quick Batch Click List */}
        <div className="lg:col-span-4 rounded-xl border border-slate-800 bg-[#111F33] p-4 space-y-2">
          <h3 className="text-sm font-semibold text-white flex items-center gap-1.5">
            <Warehouse className="h-4 w-4 text-blue-400" /> Recent Traceable Batches
          </h3>
          <div className="space-y-1.5 max-h-56 overflow-y-auto pr-1 text-xs">
            {data?.batches.slice(0, 12).map((b) => (
              <button
                key={b.id}
                onClick={() => {
                  setScanInput(b.supply_id);
                  handleScan(b.supply_id);
                }}
                className="w-full flex items-center justify-between rounded-lg border border-slate-800 bg-[#0D1728] px-2.5 py-1.5 text-left hover:border-cyan-400/50 cursor-pointer"
              >
                <span className="font-mono text-cyan-300">{b.supply_id}</span>
                <span className="text-slate-300">{b.warehouse_code} • {b.category}</span>
                <CheckCircle2 className="h-3.5 w-3.5 text-teal-400" />
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* Full Warehouse Inventory Table */}
      <div className="rounded-xl border border-slate-800 bg-[#111F33] p-4 overflow-x-auto">
        <h3 className="text-sm font-semibold text-white mb-3">Complete Multi-Warehouse Stock Matrix</h3>
        <table className="w-full text-left text-xs">
          <thead className="border-b border-slate-800 text-slate-400">
            <tr>
              <th className="py-2 pr-3">Warehouse</th>
              <th className="py-2 pr-3">Item</th>
              <th className="py-2 pr-3">Available</th>
              <th className="py-2 pr-3">Reserved</th>
              <th className="py-2 pr-3">Dispatched</th>
              <th className="py-2">Status</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-800/70">
            {data?.items.slice(0, 24).map((it) => {
              const low = it.available_qty <= it.reorder_threshold;
              return (
                <tr key={it.id} className="hover:bg-[#0D1728]">
                  <td className="py-2 pr-3 font-mono text-cyan-300">{it.warehouse_code}</td>
                  <td className="py-2 pr-3 text-slate-200">{it.item_name}</td>
                  <td className="py-2 pr-3 font-semibold text-white">{it.available_qty.toLocaleString()} {it.unit}</td>
                  <td className="py-2 pr-3 text-amber-300">{it.reserved_qty.toLocaleString()}</td>
                  <td className="py-2 pr-3 text-teal-300">{it.dispatched_qty.toLocaleString()}</td>
                  <td className="py-2">
                    <span className={`rounded px-2 py-0.5 text-[10px] font-semibold ${low ? 'bg-red-500/15 text-red-300' : 'bg-teal-500/15 text-teal-300'}`}>
                      {low ? 'LOW STOCK' : 'HEALTHY'}
                    </span>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </AppShell>
  );
}
