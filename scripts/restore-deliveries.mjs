// Explicit one-feature repair for pre-linking deliveries. No startup scan.
import { randomUUID } from 'node:crypto'
import { closeSync, lstatSync, openSync } from 'node:fs'
import { isAbsolute, join } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { libraryVersion, readProject } from '../src/main/projects/database.ts'
import { applyBuildAction } from '../src/main/game-build/store.ts'
import { applyTaskAction } from '../src/main/tasks/store.ts'
import { approvedDelivery, linkDelivery, prepareDelivery, recordDeliveryRevision } from '../src/main/tasks/delivery.ts'
import { identifier } from '../src/main/studio/input.ts'

function requireState(condition, message) {
  if (!condition) throw new Error(message)
}

function backup(db, file) {
  const path = file + '.before-deliveries-' + randomUUID() + '.sqlite'
  closeSync(openSync(path, 'wx'))
  db.prepare('VACUUM INTO ?').run(path)
  const copy = new DatabaseSync(path, { readOnly: true })
  try {
    requireState(copy.prepare('PRAGMA integrity_check').get().integrity_check === 'ok' &&
      !copy.prepare('PRAGMA foreign_key_check').get(), 'Backup validation failed.')
  } finally {
    copy.close()
  }
  return path
}

async function restore() {
  const [game, featureId, version, flag, ...extra] = process.argv.slice(2)
  identifier(game)
  identifier(featureId)
  requireState(/^\d+$/.test(version) && (!flag || flag === '--apply') && !extra.length,
    'Supply the selected project ID, feature ID, build version and optional --apply.')
  const apply = flag === '--apply'
  requireState(process.env.APPDATA && isAbsolute(process.env.APPDATA), 'Select a Studio profile.')
  const dir = join(process.env.APPDATA, 'AI Studio')
  const file = join(dir, 'studio.sqlite')
  requireState(lstatSync(dir).isDirectory() && lstatSync(file).isFile(), 'Check the Studio library.')
  const db = new DatabaseSync(file, { readOnly: !apply, timeout: 3000, enableForeignKeyConstraints: true })
  try {
    requireState(db.prepare('PRAGMA user_version').get().user_version === libraryVersion, 'Check the library version.')
    const read = { type: 'read' }
    const build = applyBuildAction(db, game, read)
    const project = readProject(db, game)
    const feature = build.features.find(f => f.id === featureId)
    requireState(feature && build.version === Number(version), 'Check the feature and current build version.')
    requireState(!build.links.some(l => l.featureId === featureId) &&
      !build.revisions.some(r => r.featureId === featureId), 'This feature already has links or history.')
    const tasks = applyTaskAction(db, game, read).tasks.filter(t =>
      t.featureId === featureId && t.status === 'Completed')
    const entries = []
    for (const task of tasks) {
      requireState(!task.locked, 'Reopen the approved milestone before repairing this feature.')
      const delivery = approvedDelivery(db, game, task.id)
      if (!delivery) continue
      const { submission, approval, files } = delivery
      const checked = await prepareDelivery(db, project, task.id, submission.reportIds)
      requireState(checked && files.every(path => checked.paths.has(path)),
        'Verify every submitted file before restoring this feature.')
      // Use the employee ID and display name captured at delivery, even if
      // their current name, team or employment status has changed.
      const owners = db.prepare(`SELECT DISTINCT json_extract(event,'$.employeeId') AS id
        FROM activity_events WHERE project_id=? AND feature_id=? AND employee_name=?
        AND json_extract(event,'$.taskId')=? AND json_extract(event,'$.type')='delivery.reported'
        AND event_id IN (SELECT value FROM json_each(?))`)
        .all(game, featureId, submission.ownerName, task.id, JSON.stringify(submission.reportIds))
      requireState(owners.length === 1 && owners[0].id, 'Unable to identify the original delivery owner.')
      entries.push({ task, at: approval.at, owner: owners[0].id, files, checked })
    }
    requireState(entries.length, 'No completed deliveries with file evidence.')
    entries.sort((a,b) => a.at.localeCompare(b.at))
    const receipt = {
      project: project.name, feature: feature.title, version: build.version, applied: apply,
      deliveries: entries.map(({task, at, files}) => ({ number: task.number, at, files })),
    }
    if (!apply) return receipt
    const saved = backup(db, file)
    db.exec('BEGIN IMMEDIATE')
    try {
      const current = applyBuildAction(db, game, read)
      requireState(current.version === build.version, 'The feature changed. Review a new preview.')
      for (const { task, owner, files, checked } of entries) {
        linkDelivery(db, game, featureId, files, checked)
        recordDeliveryRevision(db, game, task, owner)
      }
      const changed = db.prepare('UPDATE build_state SET version=version+1 WHERE project_id=? AND version=?')
        .run(game, build.version)
      requireState(changed.changes === 1 && !db.prepare('PRAGMA foreign_key_check').get(),
        'Unable to verify the restored deliveries.')
      db.exec('COMMIT')
      return { ...receipt, version: build.version + 1, backup: saved }
    } catch (error) {
      if (db.isTransaction) db.exec('ROLLBACK')
      throw error
    }
  } finally {
    db.close()
  }
}

try {
  console.log(JSON.stringify(await restore()))
} catch (error) {
  console.error(error.message)
  process.exitCode = 1
}
