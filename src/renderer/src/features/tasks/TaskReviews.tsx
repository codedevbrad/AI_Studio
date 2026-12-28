import { ClipboardCheck, ChevronRight } from 'lucide-react'
import { latestReview, noteLabels, reviewKind, reviewPolicy } from '../../../../shared/task-review'
import type { SubmissionLinks, Task, TaskEvent, TaskStatus } from '../../../../shared/tasks'
import type { TaskItem } from './task-board'
import { DeliveryLinks, DeliveryReports } from './DeliveryReports'
import { RehearsalLink, RehearsalPicker } from './RehearsalLink'
import './reviews.css'

const hints = {
  Submitted: 'Describe the change, the file or revision, what you checked and the result.',
  'Review passed': 'Record what the assigned reviewer checked and why it passed.',
  'Changes requested': 'Describe what needs changing before the next submission.',
  Rejected: 'Explain why the delivery needs another revision.',
  Approved: 'Record the basis for approval. Confirm in the desktop prompt.',
}
export function ReviewNote({
  task,
  history,
  to,
  id,
  value,
  change,
  required,
  links,
  setLinks,
}: {
  task: Task
  history: TaskEvent[]
  to: TaskStatus
  id: string
  value: string
  change: (value: string) => void
  required: boolean
  links: SubmissionLinks
  setLinks: (links: SubmissionLinks) => void
}) {
  const kind = reviewKind(task, to)
  function update(reportIds: string[] = [], rehearsalRunId?: string) {
    setLinks({
      ...(reportIds.length ? { reportIds } : {}),
      ...(rehearsalRunId ? { rehearsalRunId } : {}),
    })
  }
  const prior = kind && latestReview(history, task.id)
  const submission =
    prior && prior.review?.kind === 'Review passed'
      ? history.find((e) => e.taskId === task.id && e.review?.kind === 'Submitted')
      : prior
  return (
    <>
      {prior && prior.review?.kind !== 'Approved' && (
        <div className="review-record">
          <strong>
            {prior.review!.kind} · {prior.review!.reviewerName}
          </strong>
          <p className="whitespace-pre-wrap">{prior.reason}</p>
          {submission?.review?.reportIds && (
            <DeliveryLinks links={false} taskId={task.id} ids={submission.review.reportIds} />
          )}
          {submission?.review?.rehearsalRunId && (
            <small data-review-context>
              Rehearsal {submission.review.rehearsalRunId.slice(0, 8)} · Simulation only.
              Verify the actual work separately.
            </small>
          )}
        </div>
      )}
      <label>
        {kind ? noteLabels[kind] : 'Reason'} {required ? '(required)' : '(optional)'}
        {kind && (
          <small>
            {reviewPolicy(task)} review · {hints[kind]}
          </small>
        )}
        <textarea
          key={kind}
          id={id}
          maxLength={500}
          rows={kind ? 4 : 2}
          required={required}
          value={value}
          onChange={(e) => change(e.target.value)}
        />
      </label>
      {kind === 'Submitted' && (
        <>
          <DeliveryReports
            taskId={task.id}
            selected={links.reportIds ?? []}
            change={(ids) => update(ids, links.rehearsalRunId)}
          />
          <RehearsalPicker
            task={task}
            selected={links.rehearsalRunId ?? ''}
            change={(runId) => update(links.reportIds, runId)}
          />
        </>
      )}
    </>
  )
}

export function ReviewHistory({ task, events }: { task: Task; events: TaskEvent[] }) {
  const records = events.filter((e) => e.review)
  const missing =
    (task.status === 'Internal review' && records[0]?.review?.kind !== 'Submitted') ||
    (task.status === 'Awaiting approval' && records[0]?.review?.kind !== 'Review passed')
  if (!records.length && !missing && task.status !== 'In progress') return null
  return (
    <section
      className="review-record"
      data-review-record={task.id}
      aria-label="Delivery and review"
    >
      <h4>
        <ClipboardCheck size={16} aria-hidden="true" /> Delivery and review
      </h4>
      {task.status === 'In progress' && (
        <p>
          {reviewPolicy(task)} review · Submit evidence of the work and checks.
          {task.priority === 'High' && ' Include at least one acceptance criterion.'}
          {task.priority === 'Critical' &&
            ' Include an acceptance criterion and a verification subtask.'}
        </p>
      )}
      {missing && (
        <p className="text-amber-200">
          This review predates recorded evidence. Return it to In progress and submit again.
        </p>
      )}
      {records.map(({ review, at, reason, actor }, i) => (
        <div key={i} data-review-kind={review!.kind}>
          <strong>{review!.kind}</strong> · {review!.policy}
          <p>{reason}</p>
          {review!.reportIds && <DeliveryLinks taskId={task.id} ids={review!.reportIds} />}
          {review!.rehearsalRunId && <RehearsalLink id={review!.rehearsalRunId} />}
          <small>
            {review!.ownerName} → {review!.reviewerName} · Recorded by {actor} ·{' '}
            <time dateTime={at}>{new Date(at).toLocaleString()}</time>
          </small>
        </div>
      ))}
      <small>Review decisions are recorded manually. Unreal playtesting is separate.</small>
    </section>
  )
}

export function reviewItems(items: TaskItem[], history: TaskEvent[]) {
  return items.filter(
    ({ task }) =>
      task.status === 'Internal review' ||
      task.status === 'Awaiting approval' ||
      (task.status === 'In progress' &&
        ['Rejected', 'Changes requested'].includes(
          latestReview(history, task.id)?.review?.kind ?? '',
        )),
  )
}
export function TaskReviews({
  items,
  history,
  open,
}: {
  items: TaskItem[]
  history: TaskEvent[]
  open: (id: string) => void
}) {
  const groups = [
    ['Technical approval', items.filter((i) => i.task.status === 'Awaiting approval')],
    ['Internal review', items.filter((i) => i.task.status === 'Internal review')],
    ['Changes requested', items.filter(({ task }) => task.status === 'In progress')],
  ] as const
  return (
    <section className="gb-stack" data-task-reviews aria-label="Review queue">
      <p className="text-muted-foreground">
        Open a task to inspect its evidence and record a decision. Owners and reviewers are assigned
        roles. Decisions are entered by you.
      </p>
      {groups.map(([title, list]) => (
        <section className="panel review-group" key={title}>
          <h2>
            {title} <span>{list.length}</span>
          </h2>
          {list.length === 0 && <p>No matching tasks.</p>}
          {list.map(({ task, number, feature, unmet, locked }) => {
            const entry = latestReview(history, task.id)
            return (
              <button
                type="button"
                key={task.id}
                data-open-task={task.id}
                onClick={() => open(task.id)}
              >
                <span className="tasks-number">{number}</span>
                <span className="grid gap-1 min-w-0">
                  <strong>{task.title}</strong>
                  <small>
                    {feature.title} · {task.assignment?.ownerName} → {task.assignment?.reviewerName}
                  </small>
                  <span className="line-clamp-2">
                    {entry ? entry.review!.kind + ' · ' + entry.reason : 'Resubmission required'}
                  </span>
                </span>
                <span className="review-badge">
                  {reviewPolicy(task)}
                  {locked
                    ? ' · Locked'
                    : task.hold
                      ? ' · ' + task.hold.kind
                      : unmet
                        ? ' · Waiting'
                        : ''}
                </span>
                <ChevronRight size={16} aria-hidden="true" />
              </button>
            )
          })}
        </section>
      ))}
    </section>
  )
}
