import type { RunRecord } from '../../../../shared/runs'

export const stateLabel = {
  starting: 'Start recorded',
  completed: 'Review returned',
  proposed: 'Proposed',
  queued: 'Queued',
  running: 'Last seen running',
  waiting: 'Last seen waiting',
  stopping: 'Stop requested',
  interrupted: 'Interrupted · outcome unknown',
  cancelled: 'Cancelled',
  'timed-out': 'Timed out',
  failed: 'Failed',
  delivered: 'Rehearsal finished',
  declined: 'Declined',
}

export function taskLabel(run: { number: number }) {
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
