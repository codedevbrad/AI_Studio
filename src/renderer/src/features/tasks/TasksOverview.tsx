import { ChevronRight, CircleCheck, ClipboardList, Clock3, PauseCircle } from 'lucide-react'
import { taskStatuses, type TaskStatus } from '../../../../shared/tasks'
import { laneItems, taskTotals, type TaskItem } from './task-board'

interface Props {
  items: TaskItem[]
  open: (id: string) => void
  list: (status: TaskStatus) => void
}

export function TasksOverview({ items, open, list }: Props) {
  const totals = taskTotals(items)
  const metrics = [
    ['open', 'Open tasks', ClipboardList],
    ['held', 'On hold', PauseCircle],
    ['reviews', 'In review or approval', Clock3],
    ['completed', 'Completed', CircleCheck],
  ] as const
  const recent = items.toSorted((a, b) => b.task.updatedAt.localeCompare(a.task.updatedAt))
  const attention = recent.filter(({ task, unmet }) => task.hold || unmet)

  function links(rows: TaskItem[], showIssues: boolean) {
    return rows.slice(0, 5).map(({ task, number, unmet }) => (
      <button
        key={task.id}
        data-open-task={task.id}
        onClick={() => open(task.id)}
        className="tasks-update"
      >
        <span className="tasks-number">{number}</span>
        <span className="truncate">{task.title}</span>
        <span className="tasks-label" data-stage={task.status}>
          {showIssues
            ? (task.hold?.kind ?? (unmet === 1 ? '1 dependency' : unmet + ' dependencies'))
            : task.status}
        </span>
      </button>
    ))
  }

  return (
    <div className="tasks-overview" data-tasks-overview>
      <div className="tasks-metrics">
        {metrics.map(([key, label, Icon]) => (
          <div className="panel" key={key} data-task-metric={key}>
            <Icon size={18} aria-hidden="true" />
            <span>{label}</span>
            <strong>{totals[key]}</strong>
          </div>
        ))}
      </div>
      <div className="tasks-dashboard">
        <section className="panel">
          <h2>Workflow</h2>
          {taskStatuses.map((status) => {
            const count = laneItems(items, status).length
            return (
              <button
                key={status}
                data-stage={status}
                data-overview-lane={status}
                className="tasks-distribution"
                onClick={() => list(status)}
                disabled={!count}
              >
                <span>{status}</span>
                <progress value={count} max={items.length || 1} aria-label={status} />
                <strong>{count}</strong>
                <ChevronRight size={15} aria-hidden="true" />
              </button>
            )
          })}
        </section>
        <div className="gb-stack">
          <section className="panel">
            <h2>
              Needs attention <span>{attention.length}</span>
            </h2>
            {links(attention, true)}
            {!attention.length && <p>No holds or outstanding dependencies.</p>}
          </section>
          <section className="panel">
            <h2>Recently updated</h2>
            {links(recent, false)}
          </section>
        </div>
      </div>
    </div>
  )
}
