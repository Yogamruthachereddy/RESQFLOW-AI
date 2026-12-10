export type AgentId =
  | 'disaster_pulse'
  | 'need_signal'
  | 'stock_wise'
  | 'route_shield'
  | 'fleet_sync'
  | 'fair_share'
  | 'connect_ai'
  | 'impact_iq';

export type AgentTaskStatus = 'queued' | 'running' | 'completed' | 'awaiting_approval' | 'failed' | 'retrying';

export interface AgentResult<T = Record<string, unknown>> {
  agentId: AgentId;
  taskId: string;
  workflowId: string;
  eventId: string;
  inputReferences: string[];
  output: T;
  reasoningSummary: string;
  confidence: number;
  status: AgentTaskStatus;
  timestamp: string;
  approvalRequired: boolean;
  retryCount?: number;
  errorState?: string | null;
}

export interface AgentContext {
  workflowId: string;
  eventId: string;
  triggerType: string;
  payload: Record<string, unknown>;
}
