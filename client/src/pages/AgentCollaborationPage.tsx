import { ArrowRightLeft, Bot, Check, MessageSquare, Play, Send, ShieldCheck, X } from 'lucide-react';
import React, { useCallback, useEffect, useState } from 'react';
import { AppShell } from '../components/layout/AppShell';
import { AgentStatusBadge } from '../components/shared/StatusBadge';
import { useAuth } from '../context/AuthContext';
import { useWebSocket } from '../context/WebSocketContext';
import { apiFetch } from '../lib/api';

interface AgentsPayload {
  agents: Array<{
    id: string;
    name: string;
    codename: string;
    specialty: string;
    status: string;
    current_task: string;
    last_execution_at: string;
    last_output_summary: string;
    confidence: number;
  }>;
  tasks: Array<{ id: string; agent_id: string; agent_name: string; reasoning_summary: string; confidence: number; status: string; approval_required: number; created_at: string }>;
  events: Array<{ id: string; workflow_id: string; event_type: string; source_agent_id: string; created_at: string }>;
  messages: Array<{ id: string; from_agent_name: string; to_agent_name: string; message_type: string; summary: string; created_at: string }>;
  approvals: Array<{
    id: string;
    agent_id: string;
    agent_name: string;
    action_type: string;
    title: string;
    explanation: string;
    status: string;
    created_at: string;
  }>;
}

const SAMPLE_QUESTIONS = [
  'What is the most urgent supply shortage?',
  'Why is this request prioritised?',
  'Which warehouse can fulfil this order?',
  'Which deliveries are affected by a road closure?',
  'What happens if one vehicle becomes unavailable?',
  'Which region remains underserved?',
];

export function AgentCollaborationPage() {
  const { hasRole } = useAuth();
  const { lastEvent } = useWebSocket();
  const [data, setData] = useState<AgentsPayload | null>(null);
  const [question, setQuestion] = useState(SAMPLE_QUESTIONS[0]);
  const [askResult, setAskResult] = useState<{ answer: string; citations: string[]; recommendedAction: string; provider: string } | null>(null);
  const [asking, setAsking] = useState(false);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);

  const load = useCallback(async () => {
    const res = await apiFetch<AgentsPayload>('/api/agents');
    setData(res);
  }, []);

  useEffect(() => {
    load().catch(() => undefined);
  }, [load, lastEvent]);

  async function handleAsk(qToAsk: string) {
    setAsking(true);
    try {
      const res = await apiFetch<typeof askResult>('/api/agents/ask', {
        method: 'POST',
        body: JSON.stringify({ question: qToAsk }),
      });
      setAskResult(res);
    } finally {
      setAsking(false);
    }
  }

  async function handleDecide(approvalId: string, decision: 'approved' | 'rejected') {
    setStatusMsg(null);
    try {
      await apiFetch(`/api/agents/approvals/${approvalId}/decide`, {
        method: 'POST',
        body: JSON.stringify({ decision, reviewNotes: `Coordinator ${decision} via Agent Collaboration Center` }),
      });
      setStatusMsg(`Human approval ${decision} and executed cleanly.`);
      await load();
    } catch (err) {
      setStatusMsg(err instanceof Error ? err.message : 'Approval action failed');
    }
  }

  async function runWorkflow(triggerType: string) {
    setStatusMsg(null);
    try {
      await apiFetch('/api/agents/run-workflow', {
        method: 'POST',
        body: JSON.stringify({ triggerType }),
      });
      setStatusMsg(`ReliefMind orchestrated ${triggerType} across specialist agents.`);
      await load();
    } catch (err) {
      setStatusMsg(err instanceof Error ? err.message : 'Workflow failed');
    }
  }

  const canApprove = hasRole('emergency_admin', 'relief_coordinator');
  const pendingApprovals = data?.approvals.filter((a) => a.status === 'pending') ?? [];

  return (
    <AppShell
      title="ReliefMind Agent Collaboration Center"
      subtitle="8 Connected Specialist Agents • Inter-Agent Messaging • Human-in-the-Loop Approvals • Ask ReliefMind"
    >
      {statusMsg && (
        <div className="rounded-xl border border-cyan-500/40 bg-cyan-500/15 px-4 py-2 text-xs text-cyan-200">{statusMsg}</div>
      )}

      {/* Orchestrator Workflow Controls */}
      {canApprove && (
        <div className="flex flex-wrap items-center gap-2 rounded-xl border border-slate-800 bg-[#111F33] p-3 text-xs">
          <span className="font-semibold text-slate-300 mr-2 flex items-center gap-1.5">
            <Play className="h-3.5 w-3.5 text-cyan-400" /> Trigger ReliefMind Workflow:
          </span>
          <button onClick={() => runWorkflow('WORKFLOW_A_DISASTER_DETECTION')} className="rounded-lg border border-cyan-500/40 bg-[#0D1728] px-3 py-1.5 text-cyan-200 hover:bg-cyan-500/15 cursor-pointer">
            Workflow A: Disaster Detection
          </button>
          <button onClick={() => runWorkflow('WORKFLOW_B_RELIEF_REQUEST')} className="rounded-lg border border-teal-500/40 bg-[#0D1728] px-3 py-1.5 text-teal-200 hover:bg-teal-500/15 cursor-pointer">
            Workflow B: Request Triage
          </button>
          <button onClick={() => runWorkflow('WORKFLOW_C_DELIVERY_COORDINATION')} className="rounded-lg border border-blue-500/40 bg-[#0D1728] px-3 py-1.5 text-blue-200 hover:bg-blue-500/15 cursor-pointer">
            Workflow C: Fleet Coordination
          </button>
          <button onClick={() => runWorkflow('WORKFLOW_D_CONDITIONS_CHANGED')} className="rounded-lg border border-amber-500/40 bg-[#0D1728] px-3 py-1.5 text-amber-200 hover:bg-amber-500/15 cursor-pointer">
            Workflow D: Conditions Changed
          </button>
        </div>
      )}

      {/* 8 Agent Topology Grid */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
        {data?.agents.map((ag) => {
          const hasPending = pendingApprovals.some((ap) => ap.agent_id === ag.id);
          return (
            <div
              key={ag.id}
              className={`rounded-xl border p-4 space-y-2 bg-[#111F33] ${
                hasPending ? 'border-amber-500/50' : 'border-slate-800'
              }`}
            >
              <div className="flex items-center justify-between">
                <span className="font-mono text-[10px] text-cyan-400">{ag.codename}</span>
                <AgentStatusBadge status={ag.status} />
              </div>
              <div className="flex items-center gap-2">
                <Bot className="h-4 w-4 text-cyan-300" />
                <div className="font-bold text-sm text-white">{ag.name}</div>
              </div>
              <div className="text-[11px] text-slate-400">{ag.specialty}</div>
              <div className="rounded bg-[#0D1728] p-2 text-[11px] text-slate-300 border border-slate-800/80">
                <div className="text-[10px] text-slate-500 uppercase">Current Task</div>
                <div className="truncate">{ag.current_task}</div>
              </div>
              <p className="text-xs text-slate-300 line-clamp-3">{ag.last_output_summary}</p>
              <div className="flex items-center justify-between pt-1 text-[10px] text-slate-500">
                <span>Conf: {Math.round(ag.confidence * 100)}%</span>
                <span>{ag.last_execution_at ? new Date(ag.last_execution_at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) : 'Ready'}</span>
              </div>
            </div>
          );
        })}
      </div>

      {/* Pending Human Approvals + ASK RELIEFMIND */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        <div className="lg:col-span-6 rounded-xl border border-amber-500/35 bg-[#111F33] p-5 space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-semibold text-white flex items-center gap-2">
              <ShieldCheck className="h-4 w-4 text-amber-400" /> Human Approval Queue ({pendingApprovals.length} Pending)
            </h2>
            <span className="text-[11px] text-slate-400">Agents cannot commit stock or dispatch without approval</span>
          </div>

          <div className="space-y-2.5 max-h-80 overflow-y-auto pr-1">
            {data?.approvals.map((ap) => (
              <div key={ap.id} className="rounded-lg border border-slate-800 bg-[#0D1728] p-3 text-xs space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-semibold text-white">{ap.title}</span>
                  <span className={`rounded px-2 py-0.5 text-[10px] font-semibold uppercase ${
                    ap.status === 'pending' ? 'bg-amber-500/20 text-amber-300' : ap.status === 'approved' ? 'bg-teal-500/15 text-teal-300' : 'bg-red-500/15 text-red-300'
                  }`}>
                    {ap.status}
                  </span>
                </div>
                <p className="text-slate-300 text-[11px]">{ap.explanation}</p>
                <div className="flex items-center justify-between text-[11px] text-slate-500">
                  <span>Proposed by: {ap.agent_name} ({ap.action_type})</span>
                  {ap.status === 'pending' && canApprove && (
                    <div className="flex gap-2">
                      <button
                        onClick={() => handleDecide(ap.id, 'approved')}
                        className="inline-flex items-center gap-1 rounded bg-teal-600 px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-teal-500 cursor-pointer"
                      >
                        <Check className="h-3 w-3" /> Approve
                      </button>
                      <button
                        onClick={() => handleDecide(ap.id, 'rejected')}
                        className="inline-flex items-center gap-1 rounded bg-red-600/80 px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-red-500 cursor-pointer"
                      >
                        <X className="h-3 w-3" /> Reject
                      </button>
                    </div>
                  )}
                </div>
              </div>
            ))}
          </div>
        </div>

        {/* ASK RELIEFMIND Interactive Grounded Q&A */}
        <div className="lg:col-span-6 rounded-xl border border-cyan-500/35 bg-[#111F33] p-5 space-y-3">
          <h2 className="text-sm font-semibold text-white flex items-center gap-2">
            <MessageSquare className="h-4 w-4 text-cyan-400" /> ASK RELIEFMIND (Grounded Operational AI)
          </h2>
          <p className="text-xs text-slate-400">
            Ask operational questions grounded directly in live warehouse inventory, FairShare scores, and RouteShield reports.
          </p>

          <div className="flex flex-wrap gap-1.5">
            {SAMPLE_QUESTIONS.map((sq) => (
              <button
                key={sq}
                onClick={() => {
                  setQuestion(sq);
                  handleAsk(sq);
                }}
                className="rounded-full border border-slate-700 bg-[#0D1728] px-2.5 py-1 text-[11px] text-slate-300 hover:border-cyan-400/50 hover:text-cyan-200 cursor-pointer"
              >
                {sq}
              </button>
            ))}
          </div>

          <div className="flex gap-2">
            <input
              value={question}
              onChange={(e) => setQuestion(e.target.value)}
              placeholder="Ask ReliefMind about shortages, priorities, routes, or vehicles..."
              className="flex-1 rounded-lg border border-slate-700 bg-[#080F1D] px-3 py-2 text-xs text-white"
            />
            <button
              onClick={() => handleAsk(question)}
              disabled={asking}
              className="inline-flex items-center gap-1.5 rounded-lg bg-[#2563EB] px-4 py-2 text-xs font-semibold text-white cursor-pointer"
            >
              <Send className="h-3.5 w-3.5" /> {asking ? 'Analyzing...' : 'Ask'}
            </button>
          </div>

          {askResult && (
            <div className="rounded-xl border border-cyan-500/30 bg-[#0D1728] p-4 space-y-2 text-xs">
              <div className="text-slate-100 leading-relaxed">{askResult.answer}</div>
              <div className="text-teal-300 font-medium">Recommended Action: {askResult.recommendedAction}</div>
              <div className="flex flex-wrap items-center justify-between gap-2 pt-1 text-[10px] text-slate-400 border-t border-slate-800">
                <span>Grounded Sources: {askResult.citations.join(' • ')}</span>
                <span>Engine: {askResult.provider}</span>
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Inter-Agent Messages & Shared Workflow Execution History */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        <div className="rounded-xl border border-slate-800 bg-[#111F33] p-4 space-y-3">
          <h3 className="text-sm font-semibold text-white flex items-center gap-2">
            <ArrowRightLeft className="h-4 w-4 text-violet-400" /> Agent-to-Agent Handoff Messages
          </h3>
          <div className="space-y-2 max-h-60 overflow-y-auto pr-1 text-xs">
            {data?.messages.map((m) => (
              <div key={m.id} className="rounded-lg border border-slate-800 bg-[#0D1728] p-2.5">
                <div className="flex items-center justify-between text-[11px]">
                  <span className="font-semibold text-cyan-300">
                    {m.from_agent_name} → {m.to_agent_name}
                  </span>
                  <span className="font-mono text-slate-500">{m.message_type}</span>
                </div>
                <p className="text-slate-300 mt-1 text-[11px]">{m.summary}</p>
              </div>
            ))}
          </div>
        </div>

        <div className="rounded-xl border border-slate-800 bg-[#111F33] p-4 space-y-3">
          <h3 className="text-sm font-semibold text-white">Task Execution History</h3>
          <div className="space-y-2 max-h-60 overflow-y-auto pr-1 text-xs">
            {data?.tasks.map((tk) => (
              <div key={tk.id} className="rounded-lg border border-slate-800 bg-[#0D1728] p-2.5">
                <div className="flex items-center justify-between">
                  <span className="font-semibold text-white">{tk.agent_name}</span>
                  <AgentStatusBadge status={tk.status} />
                </div>
                <p className="text-[11px] text-slate-300 mt-1">{tk.reasoning_summary}</p>
              </div>
            ))}
          </div>
        </div>
      </div>
    </AppShell>
  );
}
