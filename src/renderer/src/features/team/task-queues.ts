import type { Task, TaskSnapshot, TaskStatus } from '../../../../shared/tasks'
import { isClosed, unmetDependencies } from '../../../../shared/task-workflow'

export interface EmployeeQueue {
  owner: Task[]
  reviewer: Task[]
}

// Index one selected game once for the directory and seat indicators. Do not load
// other games' work to explain capacity or bring task history into the profile.
export function indexQueues(projectId: string, snapshot: TaskSnapshot) {
  if (snapshot.projectId !== projectId) throw new Error('The active game has changed.')
  const byEmployee = new Map<string, EmployeeQueue>()
  function queue(id: string) {
    const entry = byEmployee.get(id) ?? { owner: [], reviewer: [] }
    byEmployee.set(id, entry)
    return entry
  }
  for (const task of snapshot.tasks) {
    if (!task.assignment || isClosed(task)) continue
    queue(task.assignment.ownerId).owner.push(task)
    queue(task.assignment.reviewerId).reviewer.push(task)
  }
  return { projectId, byEmployee, tasks: snapshot.tasks }
}

export function queueSize(queue?: EmployeeQueue) {
  return queue ? queue.owner.length + queue.reviewer.length : 0
}

const lanes: Record<keyof EmployeeQueue, TaskStatus[]> = {
  owner: ['In progress', 'Assigned', 'Internal review', 'Awaiting approval'],
  reviewer: ['Internal review', 'In progress', 'Assigned', 'Awaiting approval'],
}

// Only a selected profile needs dependency details. Manual status, holds and
// unresolved dependencies leave planned effort intact. Review time is unestimated.
export function queueRows(items: Task[], tasks: Task[], role: keyof EmployeeQueue) {
  const order = lanes[role]
  const sorted = items.toSorted(
    (a, b) =>
      order.indexOf(a.status) - order.indexOf(b.status) ||
      a.position - b.position ||
      a.number - b.number,
  )
  return sorted.map((task) => {
    const unmet = unmetDependencies(task, tasks).length
    const ready = !task.locked && !task.hold && !unmet
    return {
      task,
      unmet,
      canStart: ready && task.status === 'Assigned',
      canReview: ready && task.status === 'Internal review',
    }
  })
}

export function ownerEffort(queue: EmployeeQueue) {
  let minutes: number | null = null
  let unknown = 0
  for (const { effortMinutes } of queue.owner) {
    if (effortMinutes === null) unknown++
    else minutes = (minutes ?? 0) + effortMinutes
  }
  return { minutes, unknown }
}
