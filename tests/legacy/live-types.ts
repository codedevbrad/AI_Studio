import type { RuntimePreferences } from '../../src/shared/agent-runtime'
import type { LivePreview } from '../../src/shared/live-review'

export type LiveEvent =
  | { type: 'thread'; threadId: string }
  | { type: 'started'; threadId: string; turnId: string }
  | { type: 'progress' }
export type StartIssue = 'parameters' | 'request' | 'method' | 'provider' | 'transport' | 'protocol'
export type LiveOutcome =
  | { status: 'completed'; text: string }
  | { status: 'cancelled' | 'failed' }
  | { status: 'unknown'; startIssue?: StartIssue }
export interface LiveInput {
  model: string
  effort: RuntimePreferences['effort']
  brief: string
}
export type LiveDriver = (
  input: LiveInput,
  emit: (event: LiveEvent) => void,
  signal: AbortSignal,
) => Promise<LiveOutcome>
export type LiveConfirmation = LivePreview & {
  game: string
  title: string
  number: number
  type: 'start' | 'resolve'
}
export type LiveConfirm = (details: LiveConfirmation) => Promise<boolean>
