import type { DatabaseSync } from 'node:sqlite'
import { reviewKind, reviewPolicy } from '../../shared/task-review.ts'
import type { Task, TaskReview, TaskStatus } from '../../shared/tasks'
import { ensureTask } from './validation.ts'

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
) {
  db.prepare(
    `INSERT INTO task_history
    (project_id,task_id,at,actor,message,reason,feature_title,milestone_title,review)
    VALUES(?,?,?,'Local user',?,?,?,?,?)`,
  ).run(game, id, at, message, reason, feature.title, feature.milestone, review ? JSON.stringify(review) : null)
}

const kinds = ['Submitted', 'Changes requested', 'Review passed', 'Rejected', 'Approved']
const policies = ['Routine', 'Significant', 'Critical']

export function readReview(value: unknown): TaskReview {
  const invalid = 'Check your backup. A task review record is incomplete or unsupported.'
  ensureTask(typeof value === 'string' && value.length <= 2048, invalid)
  const review: TaskReview = JSON.parse(value)
  ensureTask(
    review && Object.keys(review).length === 4 &&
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
