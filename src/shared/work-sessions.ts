import type { Execution } from './execution'
import type { TaskSkill, TaskStatus } from './tasks'

export const workSessionsChannel = 'studio:work-sessions'

export const sessionControlChannel = 'studio:control-session'
export type WorkFilter = 'all' | 'open' | 'attention' | 'closed'
export type SessionControl = { sessionId: string; lastEventId: string } & (
  | { type: 'request-stop' }
  | { type: 'release'; confirmedStopped: true }
)
export type ControlReply =
  | { ok: true; projectId: string; sessionId: string }
  | { ok: false; error: string }

export type WorkQuery =
  | { type: 'list'; taskId?: string; offset?: number; filter?: WorkFilter; search?: string }
  | { type: 'detail'; sessionId: string; before?: number }

export interface WorkSummary {
  id: string
  projectId: string
  taskId: string
  number: number
  title: string
  taskStatus: TaskStatus
  featureId: string
  feature: string
  employeeId: string
  employee: string
  department: string | null
  role: 'Owner' | 'Reviewer'
  execution: Execution
  state: string
  started: string
  updated: string
  ended: string | null
  stopRequestedAt: string | null
  stale: boolean
  lastEventId: string
  command: string
  summary: string
  progress: number | null
}

export interface WorkEvent {
  sequence: number
  eventId: string
  command: string
  state: string
  at: string
  summary: string
  progress: number | null
  files: string[]
}

export interface WorkDetail {
  session: WorkSummary
  events: WorkEvent[]
  older: boolean
  inputs: string[]
  outputs: string[]
  tools: string[]
  skills: TaskSkill[]
}

export type WorkReply =
  | { ok: true; projectId: string; type: 'list'; sessions: WorkSummary[]; more: boolean; counts: Record<WorkFilter, number> }
  | ({ ok: true; projectId: string; type: 'detail' } & WorkDetail)
  | { ok: false; error: string }
