import type { DatabaseSync } from 'node:sqlite'
import type { Task } from '../../shared/tasks'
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
) {
  db.prepare(
    `INSERT INTO task_history
    (project_id,task_id,at,actor,message,reason,feature_title,milestone_title)
    VALUES(?,?,?,'Local user',?,?,?,?)`,
  ).run(game, id, at, message, reason, feature.title, feature.milestone)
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
