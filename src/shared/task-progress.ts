import type { Task } from './tasks'
import { unmetDependencies } from './task-workflow.ts'

// Use the full game's dependency graph even for a single feature. A prerequisite
// can belong to another milestone or to independent work.
export function taskProgress(tasks: Task[], featureIds: Iterable<string>) {
  const scope = new Set(featureIds)
  let total = 0
  let completed = 0
  let cancelled = 0
  let atRisk = 0
  for (const task of tasks) {
    if (!scope.has(task.featureId)) continue
    if (task.status === 'Cancelled') {
      cancelled++
      continue
    }
    total++
    if (task.status === 'Completed') {
      completed++
      if (unmetDependencies(task, tasks).length) atRisk++
    }
  }
  return { total, completed, cancelled, atRisk, ready: completed === total && atRisk === 0 }
}
