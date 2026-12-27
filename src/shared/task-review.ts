import type { Task, TaskEvent, TaskReview, TaskStatus } from './tasks'

export function reviewPolicy(task: Task): TaskReview['policy'] {
  return task.priority === 'Critical'
    ? 'Critical'
    : task.priority === 'High'
      ? 'Significant'
      : 'Routine'
}
export function reviewKind(task: Task, to: TaskStatus): TaskReview['kind'] | null {
  if (task.status === 'In progress' && to === 'Internal review') return 'Submitted'
  if (task.status === 'Internal review') {
    if (to === 'In progress') return 'Changes requested'
    if (to === 'Awaiting approval') return 'Review passed'
  }
  if (task.status === 'Awaiting approval') {
    if (to === 'In progress') return 'Rejected'
    if (to === 'Completed') return 'Approved'
  }
  return null
}

export const noteLabels: Record<TaskReview['kind'], string> = {
  Submitted: 'Delivery evidence',
  'Changes requested': 'Changes needed',
  'Review passed': 'Reviewer findings',
  Rejected: 'Reason for rejection',
  Approved: 'Technical approval note',
}

export function reviewError(task: Task, to: TaskStatus, note: string): string | null {
  const kind = reviewKind(task, to)
  if (!kind) return null
  const policy = reviewPolicy(task)
  if (kind === 'Submitted') {
    if (policy !== 'Routine' && !task.criteria.length)
      return 'Add an acceptance criterion in Edit before submitting this work.'
    if (policy === 'Critical' && !task.subtasks.length)
      return 'Add a verification subtask in Edit for critical work.'
  }
  if (!note.trim()) return 'Enter ' + noteLabels[kind].toLowerCase() + ' before continuing.'
  return null
}

// Snapshots contain the newest events first. Do not infer evidence from
// legacy free-text notes or from a previous round after a rejection.
export function latestReview(events: TaskEvent[], taskId: string) {
  return events.find((e) => e.taskId === taskId && e.review)
}
