import { useState } from 'react'
import { AlertTriangle, ArrowRight, Link2, PauseCircle } from 'lucide-react'
import { Button } from '@/components/ui/button'
import type { HoldKind, Task, TaskStatus, TaskChange, TaskEvent } from '../../../../shared/tasks'
import type { Feature } from '../../../../shared/game-build'
import {
  canEditTask,
  dependencyError,
  holdError,
  isClosed,
  needsReason,
  transitionError,
  transitions,
  unmetDependencies,
} from '../../../../shared/task-workflow'
import { TaskDialog, taskNumber, type SaveTask } from './TaskDialog'
import { ReviewNote } from './TaskReviews'
import './workflow.css'

type Operation = 'transition' | 'hold' | 'dependencies'

function label(task: Task, to: TaskStatus) {
  if (isClosed(task)) return 'Reopen task'
  if (to === 'In progress') {
    if (task.status === 'Internal review') return 'Request changes'
    if (task.status === 'Awaiting approval') return 'Reject delivery'
    return 'Start work'
  }
  if (to === 'Internal review') return 'Submit for review'
  if (to === 'Awaiting approval') return 'Pass internal review'
  if (to === 'Completed') return 'Complete task'
  if (to === 'Assigned') return 'Return to assigned'
  return 'Cancel task'
}

export function WorkflowSummary({
  task,
  tasks,
  locked,
  onOpen,
}: {
  task: Task
  tasks: Task[]
  locked: boolean
  onOpen: (operation: Operation) => void
}) {
  const missing = unmetDependencies(task, tasks)
  const direct = tasks.filter((t) => task.dependencies.includes(t.id))
  const risk =
    missing.length > 0 && !['Backlog', 'Planning', 'Assigned', 'Cancelled'].includes(task.status)
  return (
    <div className="workflow-summary">
      <div className="flex flex-wrap items-center gap-2">
        <Button
          size="sm"
          variant="outline"
          data-workflow={task.id}
          disabled={locked}
          onClick={() => onOpen('transition')}
        >
          <ArrowRight aria-hidden="true" />
          {isClosed(task) ? 'Reopen' : 'Change stage'}
        </Button>
        {!isClosed(task) && (
          <Button
            size="sm"
            variant="outline"
            disabled={locked}
            data-task-pause={task.id}
            onClick={() => onOpen('hold')}
          >
            <PauseCircle aria-hidden="true" />
            {task.hold ? 'Manage hold' : 'Put on hold'}
          </Button>
        )}
        <Button
          size="sm"
          variant="outline"
          data-dependencies={task.id}
          disabled={locked || !canEditTask(task)}
          onClick={() => onOpen('dependencies')}
        >
          <Link2 aria-hidden="true" />
          Prerequisites · {direct.length}
        </Button>
      </div>
      {task.hold && (
        <p className="workflow-warning" data-held={task.hold.kind}>
          <PauseCircle aria-hidden="true" />
          <span>
            <strong>{task.hold.kind}</strong> · {task.hold.reason}
          </span>
        </p>
      )}
      {direct.length > 0 && (
        <ul className="workflow-links">
          {direct.map((t) => (
            <li key={t.id}>
              {taskNumber(t.number)} · {t.title} · {t.status}
            </li>
          ))}
        </ul>
      )}
      {missing.length > 0 && task.status !== 'Cancelled' && (
        <p className="workflow-warning" data-prerequisite-risk={risk}>
          <AlertTriangle aria-hidden="true" />
          <span>
            <strong>{risk ? 'At risk' : 'Waiting on prerequisites'}</strong> ·{' '}
            {missing.map((t) => taskNumber(t.number) + ' ' + t.title).join(', ')}
          </span>
        </p>
      )}
    </div>
  )
}

export function WorkflowEditor({
  task,
  tasks,
  features,
  history,
  operation,
  save,
  onClose,
}: {
  task: Task
  tasks: Task[]
  features: Feature[]
  history: TaskEvent[]
  operation: Operation
  save: SaveTask
  onClose: () => void
}) {
  const [to, setTo] = useState<TaskStatus>(transitions(task)[0]!)
  const [kind, setKind] = useState<HoldKind | null>(task.hold ? null : 'Blocked')
  const [reason, setReason] = useState('')
  const [reportIds, setReportIds] = useState<string[]>([])
  const [ids, setIds] = useState(task.dependencies)
  const [search, setSearch] = useState('')
  const featureNames = new Map(features.map((f) => [f.id, f.title]))
  const base = { id: task.id, reason: reason.trim() }
  const action: TaskChange =
    operation === 'transition'
      ? { ...base, type: operation, to, ...(reportIds.length ? { reportIds } : {}) }
      : operation === 'hold'
        ? { ...base, type: operation, hold: kind }
        : { ...base, type: operation, dependencies: ids }
  const required =
    operation === 'hold' ? !!kind : operation === 'transition' && needsReason(task, to)
  const problem =
    operation === 'transition'
      ? transitionError(task, tasks, to, reason)
      : operation === 'hold'
        ? holdError(task, kind, reason)
        : dependencyError(task, tasks, ids)
  const items = tasks.filter(
    (t) =>
      t.id !== task.id &&
      (taskNumber(t.number) + ' ' + t.title + ' ' + featureNames.get(t.featureId))
        .toLowerCase()
        .includes(search.trim().toLowerCase()),
  )
  const title =
    operation === 'dependencies'
      ? 'Prerequisites'
      : operation === 'hold'
        ? 'Manage hold'
        : 'Change stage'
  const submit =
    operation === 'dependencies'
      ? 'Save prerequisites'
      : operation === 'hold'
        ? kind
          ? 'Save hold'
          : 'Release hold'
        : label(task, to)
  return (
    <TaskDialog
      workflow
      title={title}
      context={taskNumber(task.number) + ' · ' + task.title}
      submit={submit}
      disabled={!!problem}
      onSubmit={() => save(action)}
      onClose={onClose}
    >
      {operation === 'transition' && (
        <>
          <label>
            Move from {task.status}
            <select
              data-initial-focus
              id="workflow-to"
              value={to}
              onChange={(e) => {
                setTo(e.target.value as TaskStatus)
                setReason('')
                setReportIds([])
              }}
            >
              {transitions(task).map((status) => (
                <option key={status} value={status}>
                  {label(task, status)} · {status}
                </option>
              ))}
            </select>
          </label>
          {task.status === 'Backlog' && <small>Use Edit to add a brief and start planning.</small>}
          {task.status === 'Planning' && <small>Use Assign to choose an owner and reviewer.</small>}
          {(to === 'Completed' || to === 'Cancelled') && (
            <small>
              Closing releases the owner and reviewer. Their credits stay in History. Reopening
              requires a fresh assignment.
            </small>
          )}
          <small>
            Changes record your decision. They never run an agent or certify a playtest.
          </small>
        </>
      )}
      {operation === 'hold' && (
        <>
          <label>
            Hold status
            <select
              id="workflow-hold"
              data-initial-focus
              value={kind ?? ''}
              onChange={(e) => setKind((e.target.value || null) as HoldKind | null)}
            >
              {task.hold && <option value="">Release hold</option>}
              <option>Blocked</option>
              <option>Waiting</option>
            </select>
          </label>
          <small>The task stays in {task.status}. A hold prevents it moving forward.</small>
        </>
      )}
      {operation === 'dependencies' && (
        <>
          <label>
            Find work in this game
            <input
              type="search"
              data-initial-focus
              id="workflow-search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search by number, title or feature"
            />
          </label>
          <small>
            {ids.length} of 100 selected · Every prerequisite must be complete before work can start
            or advance.
          </small>
          <div className="workflow-options">
            {items.map((t) => (
              <label key={t.id}>
                <input
                  type="checkbox"
                  data-prerequisite={t.id}
                  checked={ids.includes(t.id)}
                  disabled={ids.length >= 100 && !ids.includes(t.id)}
                  onChange={(e) =>
                    setIds(e.target.checked ? [...ids, t.id] : ids.filter((id) => id !== t.id))
                  }
                />
                <span>
                  {taskNumber(t.number)} · {t.title}
                  <small>
                    {featureNames.get(t.featureId)} · {t.status}
                  </small>
                </span>
              </label>
            ))}
            {!items.length && (
              <small>
                {search
                  ? 'No matching tasks.'
                  : 'Create another task in this game to add a prerequisite.'}
              </small>
            )}
          </div>
        </>
      )}
      {operation === 'transition' ? (
        <ReviewNote
          history={history}
          id="workflow-reason"
          task={task}
          to={to}
          value={reason}
          change={setReason}
          required={required}
          reportIds={reportIds}
          setReportIds={setReportIds}
        />
      ) : (
        <label>
          Reason {required ? '(required)' : '(optional)'}
          <input
            type="text"
            id="workflow-reason"
            required={required}
            maxLength={500}
            value={reason}
            onChange={(e) => setReason(e.target.value)}
          />
        </label>
      )}
      {problem && (
        <p data-workflow-error role="status" className="text-sm text-amber-200">
          {problem}
        </p>
      )}
    </TaskDialog>
  )
}
