import type { DatabaseSync } from 'node:sqlite'
import { parseActivity } from '../../shared/activity.ts'
import { reviewKind, reviewPolicy } from '../../shared/task-review.ts'
import type { Task, TaskReview, TaskStatus } from '../../shared/tasks'
import { ensureTask, submissionLinks } from './validation.ts'

export function context(db: DatabaseSync, game: string, featureId: string) {
  const row = db
    .prepare(
      `SELECT f.title,m.title AS milestone,m.approved_at FROM build_features f
    LEFT JOIN build_milestones m ON m.project_id=f.project_id AND m.id=f.milestone_id
    WHERE f.project_id=? AND f.id=?`,
    )
    .get(game, featureId)
  ensureTask(row, 'Choose a feature in the current game.')
  ensureTask(row.approved_at === null, 'Reopen the approved milestone before changing its tasks.')
  return {
    title: String(row.title),
    milestone: row.milestone === null ? null : String(row.milestone),
  }
}

export function log(
  db: DatabaseSync,
  game: string,
  id: string,
  at: string,
  feature: ReturnType<typeof context>,
  message: string,
  reason: string,
  review?: TaskReview,
  actor = 'Local user',
) {
  const record = review ? JSON.stringify(review) : null
  ensureTask(!record || record.length <= 2048, 'This review is too large. Attach fewer reports.')
  db.prepare(
    `INSERT INTO task_history
    (project_id,task_id,at,actor,message,reason,feature_title,milestone_title,review)
    VALUES(?,?,?,?,?,?,?,?,?)`,
  ).run(game, id, at, actor, message, reason, feature.title, feature.milestone, record)
}

// Resolve only persisted IDs under this game. The Studio activity parser also
// rejects observations and unsafe preview references. Actual preview bytes are
// checked separately by Game Files only when opened.
export function checkDeliveryReports(db: DatabaseSync, game: string, taskId: string, ids: string[]) {
  const find = db.prepare(`SELECT event FROM activity_events
    WHERE project_id=? AND event_id=? AND json_extract(event,'$.taskId')=?`)
  const invalid = 'Choose reports recorded for this task in the current game.'
  const files = new Set<string>()
  for (const eventId of ids) {
    const row = find.get(game, eventId, taskId)
    ensureTask(typeof row?.event === 'string', invalid)
    const event = parseActivity(JSON.parse(row.event), game, 'report')
    ensureTask(event.eventId === eventId && event.taskId === taskId, invalid)
    for (const path of event.payload.files ?? []) files.add(path)
    for (const path of event.payload.previews ?? []) files.add(path)
  }
  return [...files]
}

// A rehearsal is supporting context only. Compare assignment IDs at submission,
// never against a future assignment when restoring earlier review history.
export function checkRehearsal(
  db: DatabaseSync,
  game: string,
  taskId: string,
  runId: string,
  assignment?: NonNullable<Task['assignment']>,
) {
  const row = db.prepare(`SELECT r.employee_id, json_extract(r.snapshot,'$.reviewerId') AS reviewer
    FROM agent_runs r JOIN run_deliveries d ON d.run_id=r.id
    WHERE r.project_id=? AND r.task_id=? AND r.id=? AND r.state='delivered'
      AND json_type(d.evidence,'$.partial')='false'
      AND json_type(d.evidence,'$.conflicts')='array' AND json_array_length(d.evidence,'$.conflicts')=0`)
    .get(game, taskId, runId)
  ensureTask(
    row && (!assignment || (row.employee_id === assignment.ownerId && row.reviewer === assignment.reviewerId)),
    'Choose a delivered rehearsal for this task, owner and reviewer, or remove the link.',
  )
}

const kinds = ['Submitted', 'Changes requested', 'Review passed', 'Rejected', 'Approved']
const policies = ['Routine', 'Significant', 'Critical']

export function readReview(value: unknown): TaskReview {
  const invalid = 'Check your backup. A task review record is incomplete or unsupported.'
  ensureTask(typeof value === 'string' && value.length <= 2048, invalid)
  const review: TaskReview = JSON.parse(value)
  ensureTask(review && typeof review === 'object', invalid)
  const keys = Object.keys(submissionLinks(review))
  ensureTask(
    Object.keys(review).length === 4 + keys.length &&
    (!keys.length || review.kind === 'Submitted') &&
      kinds.includes(review.kind) && policies.includes(review.policy) &&
      [review.ownerName, review.reviewerName].every(
        name => typeof name === 'string' && name.trim() && name.length <= 80,
      ),
    invalid,
  )
  return review
}

export function reviewFor(db: DatabaseSync, game: string, task: Task, to: TaskStatus, reason: string) {
  const kind = reviewKind(task, to)
  if (!kind) return
  ensureTask(task.assignment && reason.trim(), 'A review requires an assignment and a reason.')
  const { ownerName, reviewerName } = task.assignment
  const policy = reviewPolicy(task)
  const expected = to === 'Awaiting approval' ? 'Submitted' : to === 'Completed' ? 'Review passed' : null
  if (expected) {
    // An intervening hold, reorder or risk note is not a new review decision.
    const row = db.prepare(`SELECT review,reason FROM task_history
      WHERE project_id=? AND task_id=? AND review IS NOT NULL ORDER BY id DESC LIMIT 1`)
      .get(game, task.id)
    const previous = row && readReview(row.review)
    ensureTask(
      previous?.kind === expected && previous.policy === policy &&
        previous.ownerName === ownerName && previous.reviewerName === reviewerName &&
        typeof row?.reason === 'string' && row.reason.trim(),
      'Return this task to In progress to record fresh submission and review evidence.',
    )
  }
  return { kind, policy, ownerName, reviewerName }
}

export function credit(value: NonNullable<Task['assignment']>) {
  const skills = value.skills.map((skill) => skill.name + ' v' + skill.version)
  return (
    value.ownerName +
    ' (' +
    value.departmentName +
    '), reviewer ' +
    value.reviewerName +
    (skills.length ? ', skills ' + skills.join(', ') : ', no selected skills')
  )
}
