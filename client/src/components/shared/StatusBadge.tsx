import { AlertTriangle, CheckCircle2, Clock, Radio, ShieldAlert, ShieldCheck, WifiOff } from 'lucide-react';

export function SeverityBadge({ severity }: { severity: string }) {
  const styles: Record<string, string> = {
    critical: 'bg-red-500/15 text-red-300 border-red-500/40',
    high: 'bg-amber-500/15 text-amber-300 border-amber-500/40',
    moderate: 'bg-cyan-500/15 text-cyan-300 border-cyan-500/40',
    low: 'bg-teal-500/15 text-teal-300 border-teal-500/40',
  };
  return (
    <span
      className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[11px] font-semibold uppercase tracking-wide ${
        styles[severity] ?? styles.moderate
      }`}
    >
      {severity === 'critical' && <AlertTriangle className="h-3 w-3" />}
      {severity}
    </span>
  );
}

export function RouteStatusBadge({ status, label }: { status: string; label?: string }) {
  const styles: Record<string, string> = {
    available_current_data: 'bg-teal-500/15 text-teal-300 border-teal-500/40',
    restricted: 'bg-amber-500/15 text-amber-300 border-amber-500/40',
    closed_verified_report: 'bg-red-500/15 text-red-300 border-red-500/40',
    unverified: 'bg-violet-500/15 text-violet-300 border-violet-500/40',
    requires_manual_review: 'bg-amber-500/20 text-amber-200 border-amber-400/50',
  };
  const fallbackLabels: Record<string, string> = {
    available_current_data: 'Available according to current data',
    restricted: 'Restricted',
    closed_verified_report: 'Closed according to verified report',
    unverified: 'Unverified',
    requires_manual_review: 'Requires manual review',
  };
  return (
    <span
      className={`inline-flex items-center gap-1 rounded-md border px-2 py-0.5 text-[11px] font-medium ${
        styles[status] ?? styles.unverified
      }`}
    >
      {status === 'closed_verified_report' ? <ShieldAlert className="h-3 w-3" /> : <ShieldCheck className="h-3 w-3" />}
      {label ?? fallbackLabels[status] ?? status}
    </span>
  );
}

export function GpsSourceBadge({ source }: { source?: string | null }) {
  if (source === 'real_gps') {
    return (
      <span className="inline-flex items-center gap-1 rounded bg-teal-500/15 px-1.5 py-0.5 text-[10px] font-medium text-teal-300 border border-teal-500/30">
        <Radio className="h-2.5 w-2.5" /> Real GPS
      </span>
    );
  }
  if (source === 'simulated_demo') {
    return (
      <span className="inline-flex items-center gap-1 rounded bg-cyan-500/15 px-1.5 py-0.5 text-[10px] font-medium text-cyan-300 border border-cyan-500/30">
        Simulated Demo
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1 rounded bg-slate-500/20 px-1.5 py-0.5 text-[10px] font-medium text-slate-300 border border-slate-500/30">
      <WifiOff className="h-2.5 w-2.5" /> Last Known
    </span>
  );
}

export function AgentStatusBadge({ status }: { status: string }) {
  const styles: Record<string, string> = {
    completed: 'bg-teal-500/15 text-teal-300 border-teal-500/40',
    analyzing: 'bg-cyan-500/15 text-cyan-300 border-cyan-500/40',
    awaiting_approval: 'bg-amber-500/15 text-amber-300 border-amber-500/40',
    warning: 'bg-amber-500/15 text-amber-300 border-amber-500/40',
    error: 'bg-red-500/15 text-red-300 border-red-500/40',
    idle: 'bg-slate-600/20 text-slate-300 border-slate-500/30',
  };
  return (
    <span className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[11px] font-medium ${styles[status] ?? styles.idle}`}>
      {status === 'completed' ? <CheckCircle2 className="h-3 w-3" /> : <Clock className="h-3 w-3" />}
      {status.replace('_', ' ')}
    </span>
  );
}

export function DataFreshnessBadge({ timestamp, label = 'Feed' }: { timestamp?: string | null; label?: string }) {
  const formatted = timestamp ? new Date(timestamp).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) : 'Live';
  return (
    <span className="inline-flex items-center gap-1.5 rounded-md border border-slate-700/80 bg-[#0D1728] px-2 py-0.5 text-[11px] text-slate-300">
      <span className="h-1.5 w-1.5 rounded-full bg-cyan-400" />
      {label}: {formatted}
    </span>
  );
}
