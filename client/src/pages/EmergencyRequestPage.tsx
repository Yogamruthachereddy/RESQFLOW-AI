import { CheckCircle2, Filter, Scale, Send, WifiOff } from 'lucide-react';
import React, { useCallback, useEffect, useState } from 'react';
import { AppShell } from '../components/layout/AppShell';
import { SeverityBadge } from '../components/shared/StatusBadge';
import { useAuth } from '../context/AuthContext';
import { useOffline } from '../context/OfflineContext';
import { apiFetch } from '../lib/api';

const CATEGORIES = [
  { value: 'drinking_water', label: 'Drinking Water (10L Jerrycan)' },
  { value: 'food_packets', label: 'Food Packets (Ready-to-Eat)' },
  { value: 'first_aid_kits', label: 'First-Aid Kits' },
  { value: 'essential_medicines', label: 'Essential Medicines (ORS & Rx)' },
  { value: 'hygiene_kits', label: 'Hygiene Kits' },
  { value: 'blankets', label: 'Thermal Blankets' },
  { value: 'shelter_kits', label: 'Emergency Shelter Kits' },
  { value: 'baby_care', label: 'Baby Care Supplies' },
  { value: 'power_banks', label: 'Solar Power Banks' },
  { value: 'water_purification', label: 'Water Purification Tablets' },
];

interface ReliefRequestRow {
  id: string;
  request_code: string;
  requester_name: string;
  contact_phone_masked: string;
  location_label: string;
  region_name: string;
  zone_code: string;
  affected_people: number;
  urgency: string;
  status: string;
  preferred_language: string;
  priority_score: number;
  priority_explanation: string;
  translatedSummary?: string | null;
  waitHours: number;
  underserved_flag: number;
  items: Array<{ id: string; category: string; item_name: string; unit: string; requested_qty: number; allocated_qty: number; fulfilled_qty: number }>;
}

interface FairShareEval {
  requestId: string;
  requestCode: string;
  regionName: string;
  fairshareScore: number;
  explanation: string;
  recommendations: Array<{
    requestItemId: string;
    itemName: string;
    unallocatedQty: number;
    recommendedQty: number;
    remainingUnmetQty: number;
    selectedWarehouseId: string | null;
    selectedWarehouseCode: string | null;
  }>;
}

export function EmergencyRequestPage() {
  const { user, hasRole } = useAuth();
  const { effectiveOffline, enqueueOfflineItem } = useOffline();

  const [regions, setRegions] = useState<Array<{ id: string; zone_code: string; name: string }>>([]);
  const [requests, setRequests] = useState<ReliefRequestRow[]>([]);
  const [allocations, setAllocations] = useState<Array<Record<string, unknown>>>([]);
  const [fairshareEvals, setFairshareEvals] = useState<FairShareEval[]>([]);

  // Filters
  const [fRegion, setFRegion] = useState('all');
  const [fCategory, setFCategory] = useState('all');
  const [fUrgency, setFUrgency] = useState('all');
  const [fStatus, setFStatus] = useState('all');

  // Multi-step form state
  const [step, setStep] = useState<1 | 2 | 3>(1);
  const [requesterName, setRequesterName] = useState('');
  const [contactPhone, setContactPhone] = useState('');
  const [locationLabel, setLocationLabel] = useState('');
  const [regionId, setRegionId] = useState('');
  const [category, setCategory] = useState('drinking_water');
  const [requestedQty, setRequestedQty] = useState(200);
  const [affectedPeople, setAffectedPeople] = useState(120);
  const [urgency, setUrgency] = useState<'low' | 'moderate' | 'high' | 'critical'>('critical');
  const [preferredLanguage, setPreferredLanguage] = useState<'en' | 'te' | 'hi'>('en');
  const [notes, setNotes] = useState('');
  const [submitFeedback, setSubmitFeedback] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  // FairShare manual weight comparison
  const [equityWeight, setEquityWeight] = useState(18);

  const loadData = useCallback(async () => {
    try {
      const qs = new URLSearchParams({ regionId: fRegion, category: fCategory, urgency: fUrgency, status: fStatus }).toString();
      const [dis, reqs, allocs, cmp] = await Promise.all([
        apiFetch<{ regions: Array<{ id: string; zone_code: string; name: string }> }>('/api/disasters'),
        apiFetch<{ requests: ReliefRequestRow[] }>(`/api/requests?${qs}`),
        apiFetch<{ allocations: Array<Record<string, unknown>> }>('/api/allocations'),
        apiFetch<{ evaluations: FairShareEval[] }>('/api/allocations/fairshare-compare', {
          method: 'POST',
          body: JSON.stringify({ weights: { underservedBoostWeight: equityWeight } }),
        }),
      ]);
      setRegions(dis.regions);
      if (!regionId && dis.regions.length > 0) setRegionId(dis.regions[0].id);
      setRequests(reqs.requests);
      setAllocations(allocs.allocations);
      setFairshareEvals(cmp.evaluations);
    } catch {
      // ignore offline fetch failure
    }
  }, [fRegion, fCategory, fUrgency, fStatus, equityWeight, regionId]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  async function handleSubmitRequest(e: React.FormEvent) {
    e.preventDefault();
    setSubmitting(true);
    setSubmitFeedback(null);

    if (effectiveOffline) {
      const queued = enqueueOfflineItem({
        type: 'relief_request',
        payload: {
          regionId: regionId || '30000000-0000-4000-8000-000000000001',
          requesterName,
          locationLabel,
          affectedPeople,
          urgency,
          category,
          requestedQty,
          preferredLanguage,
        },
      });
      setSubmitFeedback(`Saved to OfflineFirst Queue (${queued.clientQueueId}). Will auto-sync when connectivity returns.`);
      setSubmitting(false);
      setStep(1);
      setRequesterName('');
      setLocationLabel('');
      return;
    }

    if (!user) {
      setSubmitFeedback('Please Sign In with Email OTP or Enter Demo Mode before submitting a live relief request.');
      setSubmitting(false);
      return;
    }

    try {
      const res = await apiFetch<{ requestCode: string; priorityScore: number; priorityExplanation: string }>('/api/requests', {
        method: 'POST',
        body: JSON.stringify({
          regionId,
          requesterName,
          contactPhone,
          locationLabel,
          affectedPeople: Number(affectedPeople),
          urgency,
          preferredLanguage,
          notes,
          items: [{ category, requestedQty: Number(requestedQty) }],
        }),
      });
      setSubmitFeedback(`Submitted ${res.requestCode} — Triaged by FairShare (Score ${res.priorityScore}/100).`);
      setStep(1);
      setRequesterName('');
      setLocationLabel('');
      setNotes('');
      await loadData();
    } catch (err) {
      setSubmitFeedback(err instanceof Error ? err.message : 'Submission failed');
    } finally {
      setSubmitting(false);
    }
  }

  async function handleApproveAllocation(allocationId: string) {
    try {
      await apiFetch(`/api/allocations/${allocationId}/reserve`, { method: 'POST' });
      setSubmitFeedback('Allocation approved & inventory reserved transactionally.');
      await loadData();
    } catch (err) {
      setSubmitFeedback(err instanceof Error ? err.message : 'Reservation failed');
    }
  }

  const canApprove = hasRole('emergency_admin', 'relief_coordinator');

  return (
    <AppShell
      title="Emergency Request & FairShare Allocation Center"
      subtitle="Multi-Step Intake (EN/TE/HI + OfflineFirst) • Lifeline Priority Queue • Equitable Resource Engine"
    >
      {submitFeedback && (
        <div className="rounded-xl border border-teal-500/40 bg-teal-500/15 px-4 py-2.5 text-xs text-teal-200 flex items-center gap-2">
          <CheckCircle2 className="h-4 w-4 shrink-0" /> {submitFeedback}
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        {/* Multi-Step Request Form */}
        <form onSubmit={handleSubmitRequest} className="lg:col-span-4 rounded-xl border border-slate-800 bg-[#111F33] p-5 space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-semibold text-white">Submit Emergency Request</h2>
            <span className="rounded bg-blue-500/15 px-2 py-0.5 text-[11px] font-medium text-blue-300 border border-blue-500/30">
              Step {step} / 3
            </span>
          </div>

          {step === 1 && (
            <div className="space-y-3">
              <div>
                <label className="block text-xs text-slate-300 mb-1">Requester / Camp / Organisation *</label>
                <input
                  required
                  value={requesterName}
                  onChange={(e) => setRequesterName(e.target.value)}
                  placeholder="e.g., Kaveri North Relief Shelter"
                  className="w-full rounded-lg border border-slate-700 bg-[#080F1D] px-3 py-2 text-xs text-white"
                />
              </div>
              <div>
                <label className="block text-xs text-slate-300 mb-1">Contact Phone (Protected & Masked)</label>
                <input
                  value={contactPhone}
                  onChange={(e) => setContactPhone(e.target.value)}
                  placeholder="+91-98480-xxxxx"
                  className="w-full rounded-lg border border-slate-700 bg-[#080F1D] px-3 py-2 text-xs text-white"
                />
              </div>
              <div>
                <label className="block text-xs text-slate-300 mb-1">Preferred Language (LanguageBridge)</label>
                <select
                  value={preferredLanguage}
                  onChange={(e) => setPreferredLanguage(e.target.value as 'en' | 'te' | 'hi')}
                  className="w-full rounded-lg border border-slate-700 bg-[#080F1D] px-3 py-2 text-xs text-white"
                >
                  <option value="en">English</option>
                  <option value="te">తెలుగు (Telugu)</option>
                  <option value="hi">हिन्दी (Hindi)</option>
                </select>
              </div>
              <button
                type="button"
                onClick={() => requesterName.trim() && setStep(2)}
                className="w-full rounded-lg bg-[#2563EB] py-2 text-xs font-semibold text-white hover:bg-blue-600 cursor-pointer"
              >
                Next: Location & Incident Zone
              </button>
            </div>
          )}

          {step === 2 && (
            <div className="space-y-3">
              <div>
                <label className="block text-xs text-slate-300 mb-1">Disaster Zone *</label>
                <select
                  value={regionId}
                  onChange={(e) => setRegionId(e.target.value)}
                  className="w-full rounded-lg border border-slate-700 bg-[#080F1D] px-3 py-2 text-xs text-white"
                >
                  {regions.map((r) => (
                    <option key={r.id} value={r.id}>{r.zone_code} — {r.name}</option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs text-slate-300 mb-1">Approximate Location / Landmark *</label>
                <input
                  required
                  value={locationLabel}
                  onChange={(e) => setLocationLabel(e.target.value)}
                  placeholder="e.g., Ward 4 School High Ground"
                  className="w-full rounded-lg border border-slate-700 bg-[#080F1D] px-3 py-2 text-xs text-white"
                />
              </div>
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="block text-xs text-slate-300 mb-1">People Affected *</label>
                  <input
                    type="number"
                    min={1}
                    value={affectedPeople}
                    onChange={(e) => setAffectedPeople(Number(e.target.value))}
                    className="w-full rounded-lg border border-slate-700 bg-[#080F1D] px-3 py-2 text-xs text-white"
                  />
                </div>
                <div>
                  <label className="block text-xs text-slate-300 mb-1">Urgency</label>
                  <select
                    value={urgency}
                    onChange={(e) => setUrgency(e.target.value as typeof urgency)}
                    className="w-full rounded-lg border border-slate-700 bg-[#080F1D] px-3 py-2 text-xs text-white"
                  >
                    <option value="critical">Critical</option>
                    <option value="high">High</option>
                    <option value="moderate">Moderate</option>
                    <option value="low">Low</option>
                  </select>
                </div>
              </div>
              <div className="flex gap-2">
                <button type="button" onClick={() => setStep(1)} className="w-1/3 rounded-lg border border-slate-700 py-2 text-xs text-slate-300 cursor-pointer">
                  Back
                </button>
                <button
                  type="button"
                  onClick={() => locationLabel.trim() && setStep(3)}
                  className="w-2/3 rounded-lg bg-[#2563EB] py-2 text-xs font-semibold text-white cursor-pointer"
                >
                  Next: Essential Supplies
                </button>
              </div>
            </div>
          )}

          {step === 3 && (
            <div className="space-y-3">
              <div>
                <label className="block text-xs text-slate-300 mb-1">Required Supply Category *</label>
                <select
                  value={category}
                  onChange={(e) => setCategory(e.target.value)}
                  className="w-full rounded-lg border border-slate-700 bg-[#080F1D] px-3 py-2 text-xs text-white"
                >
                  {CATEGORIES.map((c) => (
                    <option key={c.value} value={c.value}>{c.label}</option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs text-slate-300 mb-1">Quantity Required *</label>
                <input
                  type="number"
                  min={1}
                  value={requestedQty}
                  onChange={(e) => setRequestedQty(Number(e.target.value))}
                  className="w-full rounded-lg border border-slate-700 bg-[#080F1D] px-3 py-2 text-xs text-white"
                />
              </div>
              <div>
                <label className="block text-xs text-slate-300 mb-1">Field Notes</label>
                <textarea
                  rows={2}
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  placeholder="Road access constraints, infant/medical needs..."
                  className="w-full rounded-lg border border-slate-700 bg-[#080F1D] px-3 py-2 text-xs text-white"
                />
              </div>
              <div className="flex gap-2">
                <button type="button" onClick={() => setStep(2)} className="w-1/3 rounded-lg border border-slate-700 py-2 text-xs text-slate-300 cursor-pointer">
                  Back
                </button>
                <button
                  disabled={submitting}
                  type="submit"
                  className="w-2/3 flex items-center justify-center gap-1.5 rounded-lg bg-teal-600 py-2 text-xs font-semibold text-white hover:bg-teal-500 cursor-pointer"
                >
                  {effectiveOffline ? <WifiOff className="h-3.5 w-3.5" /> : <Send className="h-3.5 w-3.5" />}
                  {effectiveOffline ? 'Save Offline Draft' : submitting ? 'Submitting...' : 'Submit & Triage'}
                </button>
              </div>
            </div>
          )}
        </form>

        {/* Lifeline Priority Queue */}
        <div className="lg:col-span-8 rounded-xl border border-slate-800 bg-[#111F33] p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-sm font-semibold text-white">Lifeline Priority Queue</h2>
              <p className="text-xs text-slate-400">Ranked transparently by FairShare urgency, affected population, wait time & equity safeguard.</p>
            </div>
            <div className="flex flex-wrap items-center gap-2 text-xs">
              <Filter className="h-3.5 w-3.5 text-cyan-400" />
              <select value={fRegion} onChange={(e) => setFRegion(e.target.value)} className="rounded border border-slate-700 bg-[#080F1D] px-2 py-1 text-slate-200">
                <option value="all">All Zones</option>
                {regions.map((r) => <option key={r.id} value={r.id}>{r.zone_code}</option>)}
              </select>
              <select value={fCategory} onChange={(e) => setFCategory(e.target.value)} className="rounded border border-slate-700 bg-[#080F1D] px-2 py-1 text-slate-200">
                <option value="all">All Supplies</option>
                {CATEGORIES.map((c) => <option key={c.value} value={c.value}>{c.value}</option>)}
              </select>
              <select value={fUrgency} onChange={(e) => setFUrgency(e.target.value)} className="rounded border border-slate-700 bg-[#080F1D] px-2 py-1 text-slate-200">
                <option value="all">All Urgency</option>
                <option value="critical">Critical</option>
                <option value="high">High</option>
                <option value="moderate">Moderate</option>
              </select>
              <select value={fStatus} onChange={(e) => setFStatus(e.target.value)} className="rounded border border-slate-700 bg-[#080F1D] px-2 py-1 text-slate-200">
                <option value="all">All Status</option>
                <option value="pending">Pending</option>
                <option value="triaged">Triaged</option>
                <option value="allocated">Allocated</option>
                <option value="dispatched">Dispatched</option>
                <option value="fulfilled">Fulfilled</option>
              </select>
            </div>
          </div>

          <div className="space-y-2.5 max-h-[430px] overflow-y-auto pr-1">
            {requests.map((r) => (
              <div key={r.id} className="rounded-xl border border-slate-800 bg-[#0D1728] p-3.5 space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <span className="font-mono text-xs font-bold text-cyan-300">{r.request_code}</span>
                    <span className="text-sm font-semibold text-white">{r.requester_name}</span>
                    <SeverityBadge severity={r.urgency} />
                    {r.underserved_flag === 1 && (
                      <span className="rounded bg-amber-500/15 border border-amber-500/40 px-1.5 py-0.5 text-[10px] text-amber-300">
                        Underserved Equity Boost
                      </span>
                    )}
                  </div>
                  <div className="flex items-center gap-2 text-xs">
                    <span className="rounded bg-violet-500/15 border border-violet-500/40 px-2 py-0.5 font-mono text-violet-300">
                      Score {r.priority_score}
                    </span>
                    <span className="rounded bg-slate-800 px-2 py-0.5 uppercase text-[10px] text-slate-300">{r.status}</span>
                  </div>
                </div>

                <div className="text-xs text-slate-400 flex flex-wrap gap-4">
                  <span>Zone: <strong className="text-slate-200">{r.zone_code} ({r.region_name})</strong></span>
                  <span>People: <strong className="text-slate-200">{r.affected_people}</strong></span>
                  <span>Wait: <strong className="text-slate-200">{r.waitHours}h</strong></span>
                  <span>Contact: <strong className="text-slate-300">{r.contact_phone_masked}</strong></span>
                </div>

                <div className="flex flex-wrap gap-1.5">
                  {r.items.map((it) => (
                    <span key={it.id} className="rounded border border-slate-700 bg-[#111F33] px-2 py-0.5 text-[11px] text-slate-200">
                      {it.item_name}: {it.requested_qty} {it.unit} (Alloc {it.allocated_qty} / Fulfilled {it.fulfilled_qty})
                    </span>
                  ))}
                </div>

                <div className="text-[11px] text-cyan-200/90 bg-[#111F33]/80 rounded p-2 border border-slate-800">
                  {r.priority_explanation}
                  {r.translatedSummary && <div className="mt-1 text-teal-300">{r.translatedSummary}</div>}
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* FairShare Equitable Allocation Comparison & Approval */}
      <div className="rounded-xl border border-slate-800 bg-[#111F33] p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-sm font-semibold text-white flex items-center gap-2">
              <Scale className="h-4 w-4 text-violet-400" /> FairShare Allocation Engine — Explainable Comparison & Approval
            </h2>
            <p className="text-xs text-slate-400">
              Compare current pending reservations vs AI-recommended equitable allocations. Adjust underserved equity weight to test sensitivity.
            </p>
          </div>
          <div className="flex items-center gap-2 text-xs">
            <span className="text-slate-300">Equity Safeguard Weight: <strong className="text-violet-300">{equityWeight}</strong></span>
            <input
              type="range"
              min={0}
              max={35}
              value={equityWeight}
              onChange={(e) => setEquityWeight(Number(e.target.value))}
              className="accent-violet-400"
            />
          </div>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          {/* Pending & Approved Allocations */}
          <div className="space-y-2">
            <div className="text-xs font-semibold uppercase tracking-wider text-slate-400">Current & Pending Stock Reservations</div>
            {allocations.slice(0, 6).map((al) => (
              <div key={String(al.id)} className="rounded-lg border border-slate-800 bg-[#0D1728] p-3 text-xs space-y-1.5">
                <div className="flex items-center justify-between">
                  <span className="font-semibold text-white">
                    {String(al.request_code)} • {String(al.item_name)}
                  </span>
                  <span className={`rounded px-2 py-0.5 text-[10px] font-semibold uppercase ${
                    al.status === 'approved' ? 'bg-teal-500/15 text-teal-300' : 'bg-amber-500/15 text-amber-300'
                  }`}>
                    {String(al.status)}
                  </span>
                </div>
                <div className="text-slate-400">
                  Warehouse: <strong className="text-cyan-300">{String(al.warehouse_code)}</strong> • Qty: {String(al.recommended_qty)} • FairShare: {String(al.fairshare_score)}
                </div>
                <div className="text-[11px] text-slate-400">{String(al.explanation)}</div>
                {al.status === 'pending' && canApprove && (
                  <button
                    onClick={() => handleApproveAllocation(String(al.id))}
                    className="mt-1 rounded bg-[#2563EB] px-3 py-1 text-[11px] font-semibold text-white hover:bg-blue-600 cursor-pointer"
                  >
                    Approve & Reserve Stock (Atomic)
                  </button>
                )}
              </div>
            ))}
          </div>

          {/* Live FairShare AI Recalculation */}
          <div className="space-y-2">
            <div className="text-xs font-semibold uppercase tracking-wider text-slate-400">AI-Recommended Allocation Matrix (Sensitivity View)</div>
            {fairshareEvals.slice(0, 5).map((ev) => (
              <div key={ev.requestId} className="rounded-lg border border-violet-500/25 bg-[#0D1728] p-3 text-xs space-y-1">
                <div className="flex items-center justify-between">
                  <span className="font-semibold text-white">{ev.requestCode} — {ev.regionName}</span>
                  <span className="font-mono text-violet-300 font-bold">Score {ev.fairshareScore}</span>
                </div>
                <div className="text-[11px] text-slate-300">{ev.explanation}</div>
                <div className="flex flex-wrap gap-1.5 pt-1">
                  {ev.recommendations.map((rec) => (
                    <span key={rec.requestItemId} className="rounded bg-[#111F33] border border-slate-700 px-2 py-0.5 text-[11px]">
                      {rec.itemName}: Rec {rec.recommendedQty} from {rec.selectedWarehouseCode ?? 'N/A'} (Unmet: {rec.remainingUnmetQty})
                    </span>
                  ))}
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>
    </AppShell>
  );
}
