import { useEffect, useRef } from 'react'
import { FlaskConical } from 'lucide-react'
import { Button } from '@/components/ui/button'
import type { RunRecord, RunSnapshot } from '../../../../shared/runs'

export function taskLabel(run: RunRecord) {
  return 'T-' + String(run.number).padStart(3, '0')
}

export function RunScope({ run }: { run: RunRecord }) {
  return (
    <dl className="op-scope">
      <div>
        <dt>Owner</dt>
        <dd>{run.owner}</dd>
      </div>
      <div>
        <dt>Reviewer</dt>
        <dd>{run.reviewer}</dd>
      </div>
      <div>
        <dt>Handoff lead</dt>
        <dd>{run.lead || 'None assigned'}</dd>
      </div>
      <div>
        <dt>Requested scope</dt>
        <dd>
          {run.scope === 'staged' ? 'Isolated staging' : 'Read only'} · {run.minutes} min
        </dd>
      </div>
      <div className="op-wide">
        <dt>Requested tools</dt>
        <dd>{run.tools.join(', ') || 'None'}</dd>
      </div>
      <div className="op-wide">
        <dt>Inputs</dt>
        <dd>
          {run.inputs.map((path) => (
            <code key={path}>{path}</code>
          ))}
          {!run.inputs.length && 'None'}
        </dd>
      </div>
      <div className="op-wide">
        <dt>Proposed outputs</dt>
        <dd>
          {run.outputs.map((path) => (
            <code key={path}>{path}</code>
          ))}
          {!run.outputs.length && 'None'}
        </dd>
      </div>
    </dl>
  )
}

interface ReviewProps {
  runs: RunRecord[]
  snapshot: RunSnapshot
  busy: boolean
  error: string
  onClose: () => void
  onApprove: () => void
}

export function RunReview({ runs, snapshot, busy, error, onClose, onApprove }: ReviewProps) {
  const dialog = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    const element = dialog.current!
    element.showModal()
    return () => element.close()
  }, [])
  const stale = runs.some(
    (run) =>
      snapshot.waiting[run.id] ||
      !snapshot.runs.some(
        (item) => item.id === run.id && item.revision === run.revision && item.state === 'proposed',
      ),
  )
  const count = runs.length
  return (
    <dialog
      ref={dialog}
      className="op-review"
      data-run-review
      aria-labelledby="op-review-title"
      onCancel={(event) => {
        event.preventDefault()
        if (!busy) onClose()
      }}
    >
      <div className="op-review-head">
        <span className="op-badge">
          <FlaskConical size={14} /> Rehearsal only
        </span>
        <h2 id="op-review-title">Review {count === 1 ? 'proposal' : count + ' proposals'}</h2>
        <p>
          Approval queues these simulations
          {snapshot.paused ? ' until you resume dispatch' : ' and may start them now'}. No provider
          calls, tool access or game changes.
        </p>
      </div>
      {runs.some((r) => r.inputs.length || r.outputs.length) && (
        <p className="op-warning px-5">
          Approval allows local checks of listed game files and private staging of selected inputs.
          Studio keeps the staging area for review. Original files stay in place.
        </p>
      )}
      <div
        className="op-review-body"
        tabIndex={0}
        aria-label="Proposed rehearsal scope"
        role="region"
      >
        {runs.map((run) => (
          <section key={run.id}>
            <h3>
              <span>{taskLabel(run)}</span> {run.title}
            </h3>
            <RunScope run={run} />
            {snapshot.waiting[run.id] && <p className="op-warning">{snapshot.waiting[run.id]}</p>}
          </section>
        ))}
      </div>
      {(stale || error) && (
        <p role="alert" className="op-warning px-5">
          {error || 'A proposal changed. Close this review and check the updated list.'}
        </p>
      )}
      <div className="op-controls justify-end p-4">
        <Button variant="outline" disabled={busy} onClick={onClose}>
          Cancel
        </Button>
        <Button data-run-confirm disabled={busy || stale || !!error} onClick={onApprove}>
          {busy
            ? 'Approving…'
            : count === 1
              ? 'Approve rehearsal'
              : 'Approve ' + count + ' rehearsals'}
        </Button>
      </div>
    </dialog>
  )
}
