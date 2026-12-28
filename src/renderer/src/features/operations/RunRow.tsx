import { useEffect, useRef } from 'react'
import { Link } from 'react-router'
import { ArrowUpRight, ChevronDown } from 'lucide-react'
import { projectURL } from '@/features/projects/common'
import type { RunRecord } from '../../../../shared/runs'
import type { LiveRun } from '../../../../shared/live-review'
import { RunDelivery } from './RunDelivery'
import { RunScope, taskLabel, stateLabel } from './RunReview'

function localTime(value: string) {
  return new Date(value).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'medium' })
}

function ReviewDetails({ run }: { run: LiveRun }) {
  return (
    <div className="op-detail">
      <div className="min-w-0">
        <h3>Recorded review</h3>
        <dl className="op-scope">
          <div><dt>Reviewer</dt><dd>{run.reviewer}</dd></div>
          <div><dt>Model</dt><dd>{run.model}</dd></div>
          <div><dt>Reasoning</dt><dd>{run.effort}</dd></div>
          <div><dt>Progress events</dt><dd>{run.progress}</dd></div>
          <div className="op-wide"><dt>Review ID</dt><dd><code>{run.id}</code></dd></div>
        </dl>
      </div>
      <div className="min-w-0">
        <h3>Codex response</h3>
        {run.result ? (
          <pre
            data-live-result
            tabIndex={0}
            aria-label="Codex response"
            className="max-h-80 overflow-auto rounded-md border bg-background p-3 text-foreground whitespace-pre-wrap wrap-anywhere"
          >
            {run.result}
          </pre>
        ) : <p>No response was recorded.</p>}
      </div>
    </div>
  )
}

function RehearsalDetails({ run }: { run: RunRecord }) {
  return (
    <div className="op-detail" data-run-details>
      <div className="min-w-0">
        <h3>Rehearsal scope</h3>
        <RunScope run={run} />
        {run.previousId && (
          <Link
            className="text-primary hover:underline"
            data-run-previous
            to={'?run=' + encodeURIComponent(run.previousId)}
          >
            Previous attempt · {run.previousId.slice(0, 8)}
          </Link>
        )}
        <p className="mt-3">Run <code>{run.id}</code></p>
        {run.sessionId && <p>Test session <code>{run.sessionId}</code></p>}
        {run.turnId && <p>Test turn <code>{run.turnId}</code></p>}
      </div>
      <div className="min-w-0">
        <h3>Simulation history</h3>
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
  run: RunRecord | LiveRun
  open: boolean
  onToggle: () => void
}

export function RunRow({ run, open, onToggle }: RowProps) {
  const button = useRef<HTMLButtonElement>(null)
  useEffect(() => {
    if (!open) return
    button.current?.focus({ preventScroll: true })
    button.current?.scrollIntoView({ block: 'nearest' })
  }, [open])
  const review = 'result' in run
  return (
    <li
      className="op-row"
      data-source={review ? 'live' : 'simulation'}
      data-state={run.state}
      data-run-id={review ? undefined : run.id}
      data-live-id={review ? run.id : undefined}
      data-live-state={review ? run.state : undefined}
    >
      <div className="op-summary">
        <button
          type="button"
          ref={button}
          className="op-toggle"
          data-run-toggle={!review || undefined}
          data-live-toggle={review || undefined}
          aria-expanded={open}
          onClick={onToggle}
        >
          <ChevronDown size={15} />
          <span className="op-description">
            <span className="op-controls">
              <span className="op-state">{stateLabel[run.state]}</span>
              <span>{run.owner}</span>
              <time dateTime={run.updatedAt}>{localTime(run.updatedAt)}</time>
            </span>
            <strong>{run.title}</strong>
            <span>{review ? run.message : run.reason}</span>
          </span>
        </button>
        <div className="op-actions">
          <Link
            data-run-task={!review || undefined}
            data-live-task={review || undefined}
            to={projectURL(run.projectId) + '/tasks?task=' + encodeURIComponent(run.taskId)}
          >
            {taskLabel(run)} <ArrowUpRight size={13} />
          </Link>
        </div>
      </div>
      {open && (review ? <ReviewDetails run={run} /> : <RehearsalDetails run={run} />)}
    </li>
  )
}
