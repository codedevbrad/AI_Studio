import { taskStatuses, type Task, type TaskStatus } from '../../../../shared/tasks'
import { isClosed, unmetDependencies } from '../../../../shared/task-workflow'
import type { BuildSnapshot, Feature } from '../../../../shared/game-build'

export interface TaskItem {
  task: Task
  feature: Feature
  milestone: string
  locked: boolean
  unmet: number
  number: string
}

export interface TaskFilters {
  search: string
  milestone: string
  feature: string
  priority: string
  department: string
  employee: string
  status: string
}

export const emptyFilters: TaskFilters = {
  search: '',
  milestone: '',
  feature: '',
  priority: '',
  department: '',
  employee: '',
  status: '',
}

export function taskItems(build: BuildSnapshot, tasks: Task[]): TaskItem[] {
  const features = new Map(build.features.map((feature) => [feature.id, feature]))
  const milestones = new Map(build.milestones.map((m) => [m.id, m]))
  return tasks
    .toSorted(
      (a, b) =>
        taskStatuses.indexOf(a.status) - taskStatuses.indexOf(b.status) ||
        a.position - b.position ||
        a.number - b.number,
    )
    .flatMap((task) => {
      const feature = features.get(task.featureId)
      if (!feature) return []
      const milestone = feature.milestoneId ? milestones.get(feature.milestoneId) : null
      return [
        {
          task,
          feature,
          milestone: milestone?.title ?? 'Independent work',
          number: 'T-' + String(task.number).padStart(3, '0'),
          locked: !!milestone?.approvedAt,
          unmet:
            task.dependencies.length && task.status !== 'Cancelled'
              ? unmetDependencies(task, tasks).length
              : 0,
        },
      ]
    })
}

export function filteredTasks(items: TaskItem[], filters: TaskFilters) {
  const terms = filters.search.trim().toLowerCase().split(/\s+/).filter(Boolean)
  return items.filter(({ task, number, feature, milestone, unmet }) => {
    const team = task.assignment
    if (filters.milestone && filters.milestone !== (feature.milestoneId ?? 'independent'))
      return false
    if (filters.feature && filters.feature !== feature.id) return false
    if (filters.priority && filters.priority !== task.priority) return false
    if (filters.department && filters.department !== (team?.departmentId ?? 'unassigned'))
      return false
    if (
      filters.employee &&
      filters.employee !== (team?.ownerId ?? 'unassigned') &&
      filters.employee !== team?.reviewerId
    )
      return false
    if (
      filters.status &&
      filters.status !== task.status &&
      filters.status !== task.hold?.kind &&
      !(filters.status === 'Unmet dependencies' && unmet)
    )
      return false
    if (!terms.length) return true
    const text = [
      number,
      task.title,
      task.description,
      task.priority,
      task.category,
      task.status,
      task.hold?.kind,
      feature.title,
      milestone,
      team?.ownerName,
      team?.reviewerName,
      team?.departmentName,
    ]
      .join(' ')
      .toLowerCase()
    return terms.every((term) => text.includes(term))
  })
}

export function laneItems(items: TaskItem[], status: TaskStatus) {
  return items.filter(({ task }) => task.status === status)
}

export function taskTotals(items: TaskItem[]) {
  return {
    open: items.filter(({ task }) => !isClosed(task)).length,
    held: items.filter(({ task }) => task.hold).length,
    reviews: items.filter(
      ({ task }) => task.status === 'Internal review' || task.status === 'Awaiting approval',
    ).length,
    completed: laneItems(items, 'Completed').length,
  }
}

// Positions reference the whole column, even when only part of it is visible.
export function afterItem(items: TaskItem[], item: TaskItem) {
  const column = laneItems(items, item.task.status)
  const index = column.findIndex(({ task }) => task.id === item.task.id)
  return column[index + 1]?.task.id ?? null
}

export interface Move {
  item: TaskItem
  to: TaskStatus
  beforeId: string | null
}

export function unchanged(items: TaskItem[], move: Move) {
  return (
    move.item.task.status === move.to &&
    (move.beforeId === move.item.task.id || afterItem(items, move.item) === move.beforeId)
  )
}
