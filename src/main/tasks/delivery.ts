import type { DatabaseSync } from 'node:sqlite'
import type { Project } from '../../shared/projects'
import { checkedGameFile, supportedGamePath } from '../game-build/catalog.ts'
import { verifyGameFolder } from '../projects/unreal.ts'
import { checkDeliveryReports } from './records.ts'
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
