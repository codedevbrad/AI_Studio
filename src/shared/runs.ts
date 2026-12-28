export const runTimelineChannel = 'studio:run-timeline'
export type RunSummary = Pick<
  RunRecord,
  | 'id'
  | 'projectId'
  | 'taskId'
  | 'employeeId'
  | 'reviewerId'
  | 'title'
  | 'owner'
  | 'number'
  | 'updatedAt'
  | 'startedAt'
  | 'minutes'
> & {
  hasDelivery: number
  source: 'simulation' | 'live'
  state: RunState | 'starting' | 'completed'
}
export type TimelineReply =
  { ok: true; projectId: string; runs: RunSummary[] } | { ok: false; error: string }
export const runsChannel = 'studio:runs'
export const runStates = [
  'proposed',
  'queued',
  'running',
  'waiting',
  'stopping',
  'interrupted',
  'cancelled',
  'timed-out',
  'failed',
  'delivered',
  'declined',
] as const
export type RunState = (typeof runStates)[number]
export type RunEvent = { sequence: number; state: RunState; at: string; message: string }
export interface RunDelivery {
  artifacts: string[]
  conflicts: string[]
  checks: string[]
  missing: string[]
  at: string
  partial: boolean
}
export interface RunRecord {
  previousId?: string
  delivery?: RunDelivery
  id: string
  projectId: string
  taskId: string
  employeeId: string
  reviewerId: string
  departmentId: string
  leadId: string | null
  title: string
  number: number
  owner: string
  reviewer: string
  lead: string | null
  state: RunState
  source: 'simulation'
  revision: string
  inputs: string[]
  outputs: string[]
  tools: string[]
  scope: 'read-only' | 'staged'
  minutes: number
  createdAt: string
  updatedAt: string
  startedAt: string | null
  approvedAt: string | null
  sessionId: string | null
  turnId: string | null
  reason: string
  events: RunEvent[]
}
export type RunProposal = {
  type: 'propose'
  taskId: string
  inputs: string[]
  outputs: string[]
  revision: string
}
export type RunAction =
  | RunProposal
  | { type: 'read'; focusId?: string }
  | { type: 'approve'; ids: string[] }
  | { type: 'decline' | 'cancel' | 'reconcile'; id: string }
  | { type: 'pause'; paused: boolean }
  | { type: 'advance' }
export interface RunSnapshot {
  projectId: string
  paused: boolean
  limit: number
  runs: RunRecord[]
  waiting: Record<string, string>
  otherActive: number
}
export type RunReply = { ok: true; snapshot: RunSnapshot } | { ok: false; error: string }
