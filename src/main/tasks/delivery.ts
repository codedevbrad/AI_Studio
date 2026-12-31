import type { DatabaseSync } from 'node:sqlite'
import type { Project } from '../../shared/projects'
import type { Task } from '../../shared/tasks'
import type { WorkType } from '../../shared/game-build'
import { insertRevision } from '../game-build/store.ts'
import { checkedGameFile, supportedGamePath } from '../game-build/catalog.ts'
import { verifyGameFolder } from '../projects/unreal.ts'
import { checkDeliveryReports, readReview } from './records.ts'
import { ensureTask } from './validation.ts'

export interface CheckedDelivery {
  root: string
  paths: Set<string>
}

// Verify metadata outside the SQLite write transaction. A disconnected game,
// a missing file or an unsupported format must not prevent a review.
export async function prepareDelivery(
  db: DatabaseSync, project: Project, taskId: string, reportIds: string[],
): Promise<CheckedDelivery | undefined> {
  if (project.kind === 'plan' || !project.root || project.archived) return
  const files = checkDeliveryReports(db, project.id, taskId, reportIds).filter(supportedGamePath)
  if (!files.length) return
  try {
    await verifyGameFolder(project)
  } catch {
    return
  }
  const paths = new Set<string>()
  for (let i = 0; i < files.length; i += 8) {
    await Promise.all(files.slice(i, i + 8).map(async path => {
      try {
        await checkedGameFile(project, path)
        paths.add(path)
      } catch {
        // Keep the original report intact for the reviewer to reconcile.
      }
    }))
  }
  return { root: project.root, paths }
}

// Called only after the assignment, report IDs, milestone and version were
// checked again in the submission transaction. Never use client-supplied paths.
export function linkDelivery(
  db: DatabaseSync, game: string, feature: string, files: string[], checked: CheckedDelivery,
) {
  ensureTask(db.prepare('SELECT 1 FROM projects WHERE id=? AND root=? AND archived=0')
    .get(game, checked.root), 'The game folder changed. Refresh before submitting.')
  const insert = db.prepare(`INSERT INTO build_links(project_id, feature_id, path, path_key)
    VALUES(?,?,?,?) ON CONFLICT(project_id, feature_id, path_key) DO NOTHING`)
  for (const path of files) {
    if (checked.paths.has(path)) insert.run(game, feature, path, path.toLowerCase())
  }
}

// Rejected rounds, holds and board reordering cannot become a revision.
// Resolve only the evidence selected on the submission that was approved.
export function approvedDelivery(db: DatabaseSync, game: string, taskId: string) {
  const rows = db.prepare(`SELECT at,reason,review FROM task_history
    WHERE project_id=? AND task_id=? AND review IS NOT NULL ORDER BY id DESC LIMIT 3`)
    .all(game, taskId)
    .map(row => ({ at: String(row.at), reason: String(row.reason), ...readReview(row.review) }))
  const [approval, review, submission] = rows
  if (approval?.kind !== 'Approved' || review?.kind !== 'Review passed' ||
      submission?.kind !== 'Submitted' || !submission.reportIds) return
  const files = checkDeliveryReports(db, game, taskId, submission.reportIds)
  if (!files.length) return
  return { approval, review, submission, files }
}

export function recordDeliveryRevision(
  db: DatabaseSync, game: string, task: Pick<Task, 'id' | 'number' | 'title' | 'featureId'>,
  ownerId: string,
) {
  const delivery = approvedDelivery(db, game, task.id)
  if (!delivery) return
  const { approval, review, submission, files } = delivery
  const feature = db.prepare('SELECT kind FROM build_features WHERE project_id=? AND id=?')
    .get(game, task.featureId)!
  const find = db.prepare('SELECT path FROM build_links WHERE project_id=? AND feature_id=? AND path_key=?')
  const keys = new Set(files.map(path => path.toLowerCase()))
  const paths: string[] = []
  for (const key of keys) {
    const linked = find.get(game, task.featureId, key)
    if (linked) paths.push(String(linked.path))
  }
  const missing = keys.size - paths.length
  const verification = [
    review.reviewerName + ' reviewed the delivery. ' + review.reason,
    'Technical approval — ' + approval.reason,
    ...(missing ? [missing + ' reported file(s) were unlinked at approval.'] : []),
  ].join('\n')
  const label = 'T-' + String(task.number).padStart(3, '0') + ' · ' + task.title
  const pages = Math.max(1, Math.ceil(paths.length / 100))
  for (let index = 0; index < pages; index++) {
    const suffix = pages > 1 ? ' (' + (index + 1) + '/' + pages + ')' : ''
    insertRevision(db, game, {
      featureId: task.featureId, kind: feature.kind as WorkType, independent: false,
      title: label.slice(0, 120 - suffix.length).replace(/[\uD800-\uDBFF]$/, '') + suffix,
      reason: submission.reason, verification, employeeId: ownerId,
      commit: null, paths: paths.slice(index * 100, index * 100 + 100),
    }, submission.ownerName, approval.at)
  }
}
