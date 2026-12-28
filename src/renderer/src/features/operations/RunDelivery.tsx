import { ArrowUpRight, FlaskConical } from 'lucide-react'
import { Link } from 'react-router'
import type { RunRecord } from '../../../../shared/runs'
import { projectURL } from '@/features/projects/common'
import { taskLabel } from './RunReview'

const evidence = [
  ['artifacts', 'Recorded artifacts'],
  ['checks', 'Observed checks'],
  ['conflicts', 'Conflicts'],
  ['missing', 'Unverified checks'],
] as const

export function RunDelivery({ run }: { run: RunRecord }) {
  const { delivery } = run
  if (!delivery && run.state !== 'delivered') return null
  return (
    <section
      className="col-span-full min-w-0 border-t pt-4"
      data-run-delivery
      data-partial={delivery?.partial}
      aria-label="Delivery evidence"
    >
      <h4 className="op-controls">
        <span className="op-badge">
          <FlaskConical size={14} /> Simulation
        </span>
        {delivery?.partial ? 'Partial delivery' : 'Delivery evidence'}
        {delivery && (
          <time className="font-normal text-muted-foreground" dateTime={delivery.at}>
            {new Date(delivery.at).toLocaleString()}
          </time>
        )}
      </h4>
      {delivery ? (
        <dl className="op-scope">
          {evidence.map(([field, label]) => {
            const items = delivery[field]
            const warning = items.length > 0 && (field === 'conflicts' || field === 'missing')
            return (
              <div key={field} data-evidence={field}>
                <dt className={warning ? 'op-warning' : undefined}>
                  {label} ({items.length})
                </dt>
                {items.length ? (
                  items.map((item, index) => (
                    <dd key={index}>
                      {field === 'artifacts' ? <code dir="ltr">{item}</code> : <bdi>{item}</bdi>}
                    </dd>
                  ))
                ) : (
                  <dd>None recorded</dd>
                )}
              </div>
            )
          })}
        </dl>
      ) : (
        <p className="op-warning">No delivery evidence was recorded for this rehearsal.</p>
      )}
      <div className="op-controls mt-3">
        <span>
          Reviewer <strong>{run.reviewer}</strong>
        </span>
        <span>
          Lead <strong>{run.lead || 'None assigned'}</strong>
        </span>
        <Link
          className="inline-flex items-center gap-1 text-primary hover:underline"
          data-delivery-task
          to={projectURL(run.projectId) + '/tasks?task=' + encodeURIComponent(run.taskId)}
        >
          Open {taskLabel(run)} <ArrowUpRight size={13} />
        </Link>
      </div>
      <p className="mt-1">
        Unreal playtesting remains unverified. This rehearsal grants no task approval.
      </p>
    </section>
  )
}
