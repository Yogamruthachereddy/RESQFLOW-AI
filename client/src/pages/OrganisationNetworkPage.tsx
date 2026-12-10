import { Building2, CheckCircle2, Handshake, PackagePlus, Users } from 'lucide-react';
import React, { useEffect, useState } from 'react';
import { AppShell } from '../components/layout/AppShell';
import { OperationsMap, type MapWarehouse } from '../components/maps/OperationsMap';
import { useAuth } from '../context/AuthContext';
import { apiFetch } from '../lib/api';

interface OrgPayload {
  organisations: Array<{ id: string; name: string; type: string; region: string; lat: number; lng: number; contact_email: string }>;
  suppliers: Array<{ id: string; name: string; categories: string; lead_time_hours: number; reliability_score: number }>;
  offers: Array<{ id: string; organisation_name: string; category: string; item_name: string; quantity: number; unit: string; target_warehouse_code: string | null; status: string }>;
  volunteers: Array<{ id: string; full_name: string; skills: string; certification_level: string; availability_status: string; region_name: string }>;
  volunteerTasks: Array<{ id: string; title: string; description: string; required_skill: string; status: string; region_name: string; assigned_volunteer_name: string | null }>;
}

export function OrganisationNetworkPage() {
  const { hasRole } = useAuth();
  const [data, setData] = useState<OrgPayload | null>(null);
  const [msg, setMsg] = useState<string | null>(null);

  // SupplyBridge Offer Form
  const [offerItem, setOfferItem] = useState('Drinking Water (10L Jerrycan)');
  const [offerCat, setOfferCat] = useState('drinking_water');
  const [offerQty, setOfferQty] = useState(500);

  // VolunteerConnect Form
  const [volName, setVolName] = useState('');
  const [volSkills, setVolSkills] = useState('shelter_setup,qr_verification');
  const [volRegion, setVolRegion] = useState('Marigold Coastal Belt');
  const [selectedVolMap, setSelectedVolMap] = useState<Record<string, string>>({});

  async function load() {
    const res = await apiFetch<OrgPayload>('/api/organisations');
    setData(res);
  }

  useEffect(() => {
    load().catch(() => undefined);
  }, []);

  async function acceptOffer(offerId: string) {
    setMsg(null);
    try {
      await apiFetch(`/api/inventory/offers/${offerId}/accept`, { method: 'POST' });
      setMsg('SupplyBridge offer accepted and registered into warehouse batch inventory.');
      await load();
    } catch (err) {
      setMsg(err instanceof Error ? err.message : 'Offer intake failed');
    }
  }

  async function createOffer(e: React.FormEvent) {
    e.preventDefault();
    setMsg(null);
    try {
      await apiFetch('/api/organisations/offers', {
        method: 'POST',
        body: JSON.stringify({
          category: offerCat,
          itemName: offerItem,
          quantity: Number(offerQty),
          unit: 'units',
        }),
      });
      setMsg('Published new SupplyBridge resource offer.');
      await load();
    } catch (err) {
      setMsg(err instanceof Error ? err.message : 'Failed to publish offer');
    }
  }

  async function registerVolunteer(e: React.FormEvent) {
    e.preventDefault();
    setMsg(null);
    try {
      await apiFetch('/api/organisations/volunteers', {
        method: 'POST',
        body: JSON.stringify({
          fullName: volName,
          skills: volSkills,
          regionName: volRegion,
        }),
      });
      setVolName('');
      setMsg('Volunteer registered with verified skill profile.');
      await load();
    } catch (err) {
      setMsg(err instanceof Error ? err.message : 'Registration failed');
    }
  }

  async function assignTask(taskId: string) {
    const volunteerId = selectedVolMap[taskId] || data?.volunteers[0]?.id;
    if (!volunteerId) return;
    setMsg(null);
    try {
      await apiFetch(`/api/organisations/volunteer-tasks/${taskId}/assign`, {
        method: 'POST',
        body: JSON.stringify({ volunteerId }),
      });
      setMsg('Volunteer assigned after skill authorization check.');
      await load();
    } catch (err) {
      setMsg(err instanceof Error ? err.message : 'Assignment blocked');
    }
  }

  async function completeTask(taskId: string) {
    setMsg(null);
    try {
      await apiFetch(`/api/organisations/volunteer-tasks/${taskId}/complete`, { method: 'POST' });
      setMsg('Volunteer field task marked complete.');
      await load();
    } catch (err) {
      setMsg(err instanceof Error ? err.message : 'Completion failed');
    }
  }

  const orgMarkers: MapWarehouse[] =
    data?.organisations.map((o) => ({
      id: o.id,
      code: o.type.toUpperCase(),
      name: o.name,
      lat: o.lat,
      lng: o.lng,
      status: 'operational',
    })) ?? [];

  const canAcceptOffer = hasRole('emergency_admin', 'relief_coordinator', 'warehouse_manager');
  const canCreateOffer = hasRole('emergency_admin', 'relief_coordinator', 'ngo_supplier');
  const canAssignVol = hasRole('emergency_admin', 'relief_coordinator');

  return (
    <AppShell
      title="SupplyBridge & VolunteerConnect Network Center"
      subtitle="Cross-Organisation Resource Sharing • Partner Network Map • Skill-Authorised Volunteer Tasks"
    >
      {msg && <div className="rounded-xl border border-cyan-500/40 bg-cyan-500/15 px-4 py-2 text-xs text-cyan-200">{msg}</div>}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        <div className="lg:col-span-7">
          <OperationsMap warehouses={orgMarkers} showRequests={false} showVehicles={false} showRoutes={false} heightClass="h-[340px]" />
        </div>

        <div className="lg:col-span-5 rounded-xl border border-slate-800 bg-[#111F33] p-4 space-y-3">
          <h2 className="text-sm font-semibold text-white flex items-center gap-2">
            <Building2 className="h-4 w-4 text-cyan-400" /> Connected Humanitarian Organisations
          </h2>
          <div className="space-y-2 max-h-72 overflow-y-auto pr-1 text-xs">
            {data?.organisations.map((o) => (
              <div key={o.id} className="rounded-lg border border-slate-800 bg-[#0D1728] p-2.5 flex items-center justify-between gap-2">
                <div>
                  <div className="font-semibold text-white">{o.name}</div>
                  <div className="text-[11px] text-slate-400">{o.region} • {o.contact_email}</div>
                </div>
                <span className="rounded bg-blue-500/15 border border-blue-500/30 px-2 py-0.5 text-[10px] uppercase text-blue-300">
                  {o.type.replace('_', ' ')}
                </span>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* SupplyBridge Cross-Org Offers */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        <div className="lg:col-span-7 rounded-xl border border-slate-800 bg-[#111F33] p-4 space-y-3">
          <h2 className="text-sm font-semibold text-white flex items-center gap-2">
            <Handshake className="h-4 w-4 text-teal-400" /> SupplyBridge — Shared Surplus & Supplier Offers
          </h2>
          <div className="space-y-2">
            {data?.offers.map((off) => (
              <div key={off.id} className="rounded-lg border border-slate-800 bg-[#0D1728] p-3 text-xs flex flex-wrap items-center justify-between gap-2">
                <div>
                  <div className="font-semibold text-white">
                    {off.item_name} — {off.quantity.toLocaleString()} {off.unit}
                  </div>
                  <div className="text-[11px] text-slate-400">
                    From: {off.organisation_name} • Target Depot: {off.target_warehouse_code ?? 'Any'}
                  </div>
                </div>
                <div className="flex items-center gap-2">
                  <span className="rounded bg-slate-800 px-2 py-0.5 uppercase text-[10px] text-slate-300">{off.status}</span>
                  {off.status !== 'received' && canAcceptOffer && (
                    <button
                      onClick={() => acceptOffer(off.id)}
                      className="rounded bg-teal-600 px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-teal-500 cursor-pointer"
                    >
                      Receive into Stock
                    </button>
                  )}
                </div>
              </div>
            ))}
          </div>
        </div>

        <form onSubmit={createOffer} className="lg:col-span-5 rounded-xl border border-slate-800 bg-[#111F33] p-4 space-y-3">
          <h3 className="text-sm font-semibold text-white flex items-center gap-2">
            <PackagePlus className="h-4 w-4 text-cyan-400" /> Share Surplus / Offer Supplies
          </h3>
          <select value={offerCat} onChange={(e) => setOfferCat(e.target.value)} className="w-full rounded-lg border border-slate-700 bg-[#080F1D] px-3 py-1.5 text-xs text-white">
            <option value="drinking_water">drinking_water</option>
            <option value="essential_medicines">essential_medicines</option>
            <option value="food_packets">food_packets</option>
            <option value="blankets">blankets</option>
            <option value="shelter_kits">shelter_kits</option>
          </select>
          <input value={offerItem} onChange={(e) => setOfferItem(e.target.value)} className="w-full rounded-lg border border-slate-700 bg-[#080F1D] px-3 py-1.5 text-xs text-white" />
          <input type="number" min={1} value={offerQty} onChange={(e) => setOfferQty(Number(e.target.value))} className="w-full rounded-lg border border-slate-700 bg-[#080F1D] px-3 py-1.5 text-xs text-white" />
          <button disabled={!canCreateOffer} type="submit" className="w-full rounded-lg bg-[#2563EB] py-2 text-xs font-semibold text-white disabled:opacity-40 cursor-pointer">
            {canCreateOffer ? 'Publish SupplyBridge Offer' : 'NGO / Supplier / Coordinator Role Required'}
          </button>
        </form>
      </div>

      {/* VolunteerConnect */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        <div className="lg:col-span-7 rounded-xl border border-slate-800 bg-[#111F33] p-4 space-y-3">
          <h2 className="text-sm font-semibold text-white flex items-center gap-2">
            <Users className="h-4 w-4 text-violet-400" /> VolunteerConnect — Authorised Field Tasks
          </h2>
          <div className="space-y-2.5 text-xs">
            {data?.volunteerTasks.map((tk) => (
              <div key={tk.id} className="rounded-lg border border-slate-800 bg-[#0D1728] p-3 space-y-2">
                <div className="flex items-center justify-between">
                  <span className="font-semibold text-white">{tk.title}</span>
                  <span className="rounded bg-violet-500/15 px-2 py-0.5 text-[10px] uppercase text-violet-300">{tk.status}</span>
                </div>
                <p className="text-slate-400 text-[11px]">{tk.description}</p>
                <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-300">
                  <span>Region: {tk.region_name} • Required Skill: <code className="text-cyan-300">{tk.required_skill}</code></span>
                  <span>Assigned: {tk.assigned_volunteer_name ?? 'Open'}</span>
                </div>
                {tk.status === 'open' && canAssignVol && (
                  <div className="flex gap-2 pt-1">
                    <select
                      value={selectedVolMap[tk.id] ?? data.volunteers[0]?.id ?? ''}
                      onChange={(e) => setSelectedVolMap({ ...selectedVolMap, [tk.id]: e.target.value })}
                      className="flex-1 rounded border border-slate-700 bg-[#080F1D] px-2 py-1 text-[11px] text-white"
                    >
                      {data.volunteers.map((v) => (
                        <option key={v.id} value={v.id}>{v.full_name} ({v.skills})</option>
                      ))}
                    </select>
                    <button onClick={() => assignTask(tk.id)} className="rounded bg-[#2563EB] px-3 py-1 text-[11px] font-semibold text-white cursor-pointer">
                      Assign (Skill Check)
                    </button>
                  </div>
                )}
                {tk.status === 'assigned' && (
                  <button onClick={() => completeTask(tk.id)} className="inline-flex items-center gap-1 rounded bg-teal-600 px-3 py-1 text-[11px] font-semibold text-white cursor-pointer">
                    <CheckCircle2 className="h-3 w-3" /> Confirm Task Completed
                  </button>
                )}
              </div>
            ))}
          </div>
        </div>

        <form onSubmit={registerVolunteer} className="lg:col-span-5 rounded-xl border border-slate-800 bg-[#111F33] p-4 space-y-3">
          <h3 className="text-sm font-semibold text-white">Register Field Volunteer</h3>
          <input required value={volName} onChange={(e) => setVolName(e.target.value)} placeholder="Volunteer full name" className="w-full rounded-lg border border-slate-700 bg-[#080F1D] px-3 py-1.5 text-xs text-white" />
          <input required value={volSkills} onChange={(e) => setVolSkills(e.target.value)} placeholder="Skills (comma-separated)" className="w-full rounded-lg border border-slate-700 bg-[#080F1D] px-3 py-1.5 text-xs text-white" />
          <input required value={volRegion} onChange={(e) => setVolRegion(e.target.value)} placeholder="Assigned zone" className="w-full rounded-lg border border-slate-700 bg-[#080F1D] px-3 py-1.5 text-xs text-white" />
          <button type="submit" className="w-full rounded-lg bg-violet-600 py-2 text-xs font-semibold text-white hover:bg-violet-500 cursor-pointer">
            Register Availability
          </button>
        </form>
      </div>
    </AppShell>
  );
}
