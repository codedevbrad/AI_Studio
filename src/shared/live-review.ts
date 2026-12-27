export const liveReviewChannel = 'studio:live-review'
export type LiveAction =
  | { type: 'read' }
  | { type: 'prepare' | 'start'; taskId: string; revision: string }
  | { type: 'stop' | 'resolve'; id: string }
export type LivePreview = {
  model: string
  minutes: number
  owner: string
  reviewer: string
  effort: string
}
export type LiveState =
  | 'starting'
  | 'running'
  | 'stopping'
  | 'interrupted'
  | 'cancelled'
  | 'failed'
  | 'completed'
  | 'timed-out'
export type LiveRun = LivePreview & {
  id: string
  projectId: string
  taskId: string
  employeeId: string
  title: string
  number: number
  state: LiveState
  startedAt: string
  updatedAt: string
  message: string
  result: string | null
  progress: number
}
export type LiveReply =
  | { ok: false; error: string }
  | { ok: true; projectId: string; runs: LiveRun[]; preview?: LivePreview; otherActive: boolean }
