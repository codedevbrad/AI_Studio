import type { RuntimePreferences } from '../../shared/agent-runtime'
import type { LivePreview } from '../../shared/live-review'

export type LiveEvent =
  | { type: 'thread'; threadId: string }
  | { type: 'started'; threadId: string; turnId: string }
  | { type: 'progress' }
export type LiveOutcome =
  { status: 'completed'; text: string } | { status: 'cancelled' | 'failed' | 'unknown' }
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
