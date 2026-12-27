import { Search, X } from 'lucide-react'
import { Button } from '@/components/ui/button'
import type { BuildSnapshot } from '../../../../shared/game-build'
import { priorities, taskStatuses } from '../../../../shared/tasks'
import { emptyFilters, type TaskItem, type TaskFilters } from './task-board'

interface Props {
  build: BuildSnapshot
  items: TaskItem[]
  filters: TaskFilters
  shown: number
  onChange: (next: TaskFilters) => void
}

export function Filters({ build, items, filters, shown, onChange }: Props) {
  const employees = new Map<string, string>()
  const departments = new Map<string, string>()
  for (const { task } of items) {
    const plan = task.assignment
    if (!plan) continue
    employees.set(plan.ownerId, plan.ownerName)
    employees.set(plan.reviewerId, plan.reviewerName)
    departments.set(plan.departmentId, plan.departmentName)
  }
  function choices(names: Map<string, string>): [string, string][] {
    return [['unassigned', 'Unassigned'], ...[...names].sort((a, b) => a[1].localeCompare(b[1]))]
  }
  function select(key: keyof TaskFilters, label: string, options: [string, string][]) {
    const value = filters[key]
    return (
      <label>
        {label}
        <select
          id={'tasks-filter-' + key}
          value={value}
          data-filtered={!!value}
          onChange={(event) => onChange({ ...filters, [key]: event.target.value })}
        >
          <option value="">All</option>
          {value && !options.some(([id]) => id === value) && (
            <option value={value}>No longer assigned</option>
          )}
          {options.map(([id, text]) => (
            <option key={id} value={id}>
              {text}
            </option>
          ))}
        </select>
      </label>
    )
  }
  return (
    <div className="tasks-filters" role="search" aria-label="Filter project tasks">
      <div className="gb-between">
        <label className="tasks-search">
          <Search size={16} aria-hidden="true" />
          <input
            id="tasks-search"
            type="search"
            aria-label="Search tasks"
            placeholder="Search by task, ID, feature or person"
            value={filters.search}
            onChange={(event) => onChange({ ...filters, search: event.target.value })}
          />
        </label>
        <span className="tasks-total" data-tasks-total role="status">
          {shown} of {items.length} {items.length === 1 ? 'task' : 'tasks'}
        </span>
        <Button
          size="sm"
          variant="outline"
          data-tasks-reset
          disabled={!Object.values(filters).some(Boolean)}
          onClick={() => onChange(emptyFilters)}
        >
          <X aria-hidden="true" /> Clear filters
        </Button>
      </div>
      <div className="tasks-filter-fields">
        {select('milestone', 'Milestone', [
          ['independent', 'Independent work'],
          ...build.milestones.map((m): [string, string] => [m.id, m.title]),
        ])}
        {select(
          'feature',
          'Feature',
          build.features.map((f) => [f.id, f.title]),
        )}
        {select(
          'status',
          'Status',
          [...taskStatuses, 'Blocked', 'Waiting', 'Unmet dependencies'].map((s) => [s, s]),
        )}
        {select(
          'priority',
          'Priority',
          priorities.map((p) => [p, p]),
        )}
        {select('department', 'Department', choices(departments))}
        {select('employee', 'Owner or reviewer', choices(employees))}
      </div>
    </div>
  )
}
