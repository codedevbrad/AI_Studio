import type { Task, TaskStatus, HoldKind } from './tasks'
import { reviewError, reviewKind } from './task-review.ts'

// This policy is used for UI hints and rechecked against the project's current
// SQLite snapshot before every mutation, including a move from the board.
export function isClosed(task: Task) {
  return task.status === 'Completed' || task.status === 'Cancelled'
}

export function canEditTask(task: Task) {
  return !isClosed(task) && task.status !== 'Internal review' && task.status !== 'Awaiting approval'
}

export function canAssignTask(task: Task) {
  return task.status === 'Planning' || task.status === 'Assigned'
}

export function transitions(task: Task): TaskStatus[] {
  switch (task.status) {
    case 'Backlog':
    case 'Planning':
      return ['Cancelled']
    case 'Assigned':
      return ['In progress', 'Cancelled']
    case 'In progress':
      return ['Internal review', 'Assigned', 'Cancelled']
    case 'Internal review':
      return ['Awaiting approval', 'In progress', 'Cancelled']
    case 'Awaiting approval':
      return ['Completed', 'In progress', 'Cancelled']
    case 'Completed':
    case 'Cancelled':
      return [task.description.trim() ? 'Planning' : 'Backlog']
  }
}

export function needsReason(task: Task, to: TaskStatus) {
  return !!reviewKind(task, to) || isReturnOrClosure(task, to)
}

function isReturnOrClosure(task: Task, to: TaskStatus) {
  return (
    isClosed(task) ||
    to === 'Cancelled' ||
    to === 'Assigned' ||
    (to === 'In progress' && task.status !== 'Assigned')
  )
}

// Iterative traversal handles deep chains and a shared dependency only once.
function ancestors(tasks: Task[], ids: string[]) {
  const byId = new Map(tasks.map((t) => [t.id, t]))
  const visited = new Set<string>()
  const result: Task[] = []
  const queue = [...ids]
  for (const id of queue) {
    if (visited.has(id)) continue
    visited.add(id)
    const item = byId.get(id)
    if (!item) return null
    result.push(item)
    queue.push(...item.dependencies)
  }
  return result
}

export function unmetDependencies(task: Task, tasks: Task[]): Task[] {
  if (!task.dependencies.length) return []
  const chain = ancestors(tasks, task.dependencies)
  // A damaged graph must fail closed even if a snapshot cannot resolve an ID.
  return chain ? chain.filter((t) => t.status !== 'Completed') : [task]
}

export function dependencyError(task: Task, tasks: Task[], ids: string[]): string | null {
  if (!canEditTask(task)) return 'Return this task to an editable stage first.'
  const selected = new Set(ids)
  if (ids.length > 100 || selected.size !== ids.length)
    return 'Choose up to 100 distinct prerequisites.'
  if (selected.has(task.id)) return 'A task cannot depend on itself.'
  if (task.dependencies.length === ids.length && task.dependencies.every((id) => selected.has(id)))
    return 'Change a prerequisite before saving.'
  const chain = ancestors(tasks, ids)
  if (!chain) return 'Choose prerequisites from this game.'
  if (chain.some((t) => t.id === task.id)) return 'That dependency would create a cycle.'
  return null
}

export function holdError(task: Task, kind: HoldKind | null, reason: string): string | null {
  if (isClosed(task)) return 'Reopen the task before changing its hold.'
  if (kind && !reason.trim()) return 'Give a reason for the hold.'
  if ((!kind && !task.hold) || (task.hold?.kind === kind && task.hold.reason === reason.trim()))
    return 'Change the hold before saving.'
  return null
}

export function transitionError(
  task: Task,
  tasks: Task[],
  to: TaskStatus,
  reason: string,
): string | null {
  if (!transitions(task).includes(to)) {
    if (task.status === 'Backlog' && to === 'Planning')
      return 'Add a brief in Edit to start planning.'
    if (task.status === 'Planning' && to === 'Assigned')
      return 'Use Assign to select the owner and reviewer.'
    if (task.status === 'Assigned' && to === 'Planning')
      return 'Use Reassign to unassign this task.'
    return (
      'Cannot move from ' +
      task.status +
      ' to ' +
      to +
      '. Open the task to see the available actions.'
    )
  }
  if (isReturnOrClosure(task, to))
    return reason.trim() ? null : 'Explain the reason for this change.'
  if (!task.assignment || !task.description.trim())
    return 'Add a brief and assign an owner and reviewer first.'
  if (task.hold)
    return 'Release the ' + task.hold.kind.toLowerCase() + ' hold before moving forward.'
  if (unmetDependencies(task, tasks).length)
    return 'Complete all prerequisites before moving forward.'
  if (to !== 'In progress' && [...task.subtasks, ...task.criteria].some((entry) => !entry.done))
    return 'Finish the subtasks and acceptance criteria before review.'
  return reviewError(task, to, reason)
}
