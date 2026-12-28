import { RunDelivery } from './RunDelivery'
import { useEffect, useRef, useState } from 'react'
import { Link } from 'react-router'
import { ArrowUpRight, ChevronDown, LocateFixed, Timer } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { projectURL } from '@/features/projects/common'
import type { RunRecord } from '../../../../shared/runs'
import { RunScope, taskLabel } from './RunReview'

function activeRun(state: string) {
  return ['running', 'waiting', 'stopping', 'interrupted'].includes(state)
}
const stateLabel = {
  proposed: 'Proposed',
  queued: 'Queued',
  running: 'Running',
  waiting: 'Waiting',
  stopping: 'Stop pending',
  interrupted: 'State unknown',
  cancelled: 'Cancelled',
  'timed-out': 'Timed out',
  failed: 'Failed',
  delivered: 'Rehearsal finished',
  declined: 'Declined',
}

function localTime(value: string) {
  return new Date(value).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'medium' })
}

function RunTime({ run }: { run: RunRecord }) {
  const active = ['running', 'waiting', 'stopping'].includes(run.state)
  const [now, setNow] = useState(Date.now)
  useEffect(() => {
    if (!active) return
    const timer = window.setInterval(() => setNow(Date.now()), 1000)
    return () => window.clearInterval(timer)
  }, [active])
  const elapsed = (active ? now : Date.parse(run.updatedAt)) - Date.parse(run.startedAt ?? '')
  const seconds = Math.max(0, Math.floor(elapsed / 1000))
  return (
    <span className="op-time" title="Elapsed time and run limit">
      <Timer size={13} />
      {active && seconds >= run.minutes * 60 && run.state !== 'stopping' && (
        <span className="op-warning">Limit reached · check status</span>
      )}
      {run.state === 'interrupted'
        ? 'Unknown / '
        : Number.isFinite(seconds) &&
          Math.floor(seconds / 60) + ':' + String(seconds % 60).padStart(2, '0') + ' / '}
      {run.minutes} min
    </span>
  )
}

function RunDetails({ run }: { run: RunRecord }) {
  return (
    <div className="op-detail" data-run-details>
      <div className="min-w-0">
        <h4>Rehearsal scope</h4>
        <RunScope run={run} />
        {run.previousId && (
          <Link
            className="text-primary hover:underline"
            data-run-previous
            to={'?run=' + run.previousId}
          >
            Previous attempt · {run.previousId.slice(0, 8)}
          </Link>
        )}
        <p className="mt-3">
          Run <code>{run.id}</code>
        </p>
        {run.sessionId && (
          <p>
            Test session <code>{run.sessionId}</code>
          </p>
        )}
        {run.turnId && (
          <p>
            Test turn <code>{run.turnId}</code>
          </p>
        )}
      </div>
      <div className="min-w-0">
        <h4>Simulation history</h4>
        <ol>
          {run.events.map((event) => (
            <li key={event.sequence}>
              <time dateTime={event.at}>{localTime(event.at)}</time>
              <strong>{stateLabel[event.state]}</strong> · {event.message}
            </li>
          ))}
        </ol>
      </div>
      <RunDelivery run={run} />
    </div>
  )
}

interface RowProps {
  run: RunRecord
  blocked: string
  open: boolean
  checked: boolean
  full: boolean
  disabled: boolean
  onToggle: () => void
  onSelect: () => void
  onApprove: () => void
  onReconcile: () => void
  onStop: () => void
}

export function RunRow({
  run,
  blocked,
  open,
  checked,
  full,
  disabled,
  onToggle,
  onSelect,
  onApprove,
  onReconcile,
  onStop,
}: RowProps) {
  const button = useRef<HTMLButtonElement>(null)
  useEffect(() => {
    if (!open) return
    button.current?.focus({ preventScroll: true })
    button.current?.scrollIntoView({ block: 'nearest' })
  }, [open])
  const proposed = run.state === 'proposed'
  const canCancel = ['queued', 'running', 'waiting'].includes(run.state)
  const warning =
    blocked ||
    (run.state === 'interrupted' &&
      'Reconcile to verify the local session, preserve partial work and close this attempt as failed. Until then the slot stays reserved.')
  return (
    <li data-run-id={run.id} data-state={run.state} data-source={run.source} className="op-row">
      <div className="op-summary">
        {proposed && (
          <input
            type="checkbox"
            data-run-select
            checked={checked}
            disabled={disabled || !!blocked || (!checked && full)}
            aria-label={'Select ' + taskLabel(run) + ' ' + run.title}
            onChange={onSelect}
          />
        )}
        <button
          type="button"
          ref={button}
          className="op-toggle"
          data-run-toggle
          aria-expanded={open}
          onClick={onToggle}
        >
          <ChevronDown size={15} />
          <span className="op-description">
            <span className="op-controls">
              <span className="op-state">{stateLabel[run.state]}</span>
              <span>{run.owner}</span>
              <RunTime run={run} />
              <time dateTime={run.updatedAt}>{localTime(run.updatedAt)}</time>
            </span>
            <strong>{run.title}</strong>
            {warning && (
              <span data-run-blocked className="op-warning">
                {warning}
              </span>
            )}
            {run.reason && run.reason !== warning && <span>{run.reason}</span>}
          </span>
        </button>
        <div className="op-controls op-actions">
          {activeRun(run.state) && (
            <Link
              data-run-follow
              to={projectURL(run.projectId) + '/studio'}
              state={{ followEmployee: run.employeeId }}
            >
              <LocateFixed size={14} />
              Follow
            </Link>
          )}
          <Link
            data-run-task
            to={projectURL(run.projectId) + '/tasks?task=' + encodeURIComponent(run.taskId)}
          >
            {taskLabel(run)} <ArrowUpRight size={13} />
          </Link>
          {proposed && (
            <Button size="sm" data-run-approve disabled={disabled || !!blocked} onClick={onApprove}>
              Review
            </Button>
          )}
          {run.state === 'interrupted' && (
            <Button
              data-run-reconcile
              size="sm"
              variant="outline"
              disabled={disabled}
              onClick={onReconcile}
            >
              Reconcile
            </Button>
          )}
          {(proposed || canCancel) && (
            <Button
              variant="outline"
              size="sm"
              data-run-decline={proposed || undefined}
              data-run-cancel={canCancel || undefined}
              disabled={disabled}
              onClick={onStop}
            >
              {proposed ? 'Decline' : 'Cancel'}
            </Button>
          )}
        </div>
      </div>
      {open && <RunDetails run={run} />}
    </li>
  )
}
