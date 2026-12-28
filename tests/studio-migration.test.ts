import { randomUUID } from 'node:crypto'
import { mkdtempSync, readdirSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { expect, it, onTestFinished } from 'vitest'
import { libraryVersion, ProjectDatabase } from '../src/main/projects/database'
import { operations } from './legacy/operations'
import { reviewedScope } from './legacy/rehearsal'
import { setup } from './orchestration-fixture'

function inspect(file: string, version: number) {
  const db = new DatabaseSync(file, { readOnly: true })
  try {
    expect(db.prepare('PRAGMA user_version').get()?.user_version).toBe(version)
    expect(db.prepare('PRAGMA foreign_key_check').all()).toEqual([])
    if (version === 23) {
      expect(db.prepare("SELECT name FROM sqlite_schema WHERE type='table' AND name GLOB 'studio_*'").all())
        .toEqual([])
    } else {
      expect(db.prepare('SELECT request_id,task_id,project_id,fingerprint,receipt FROM studio_receipts').all())
        .toEqual([])
    }
  } finally {
    db.close()
  }
}

// Seed through the old test-only workflow in memory. Only a disposable copy
// loses the later tables, so opening it must run the actual migration.
async function populatedLibrary() {
  const folder = mkdtempSync(join(tmpdir(), 'studio-migration-'))
  onTestFinished(() => rmSync(folder, { recursive: true, force: true, maxRetries: 3 }))
  const file = join(folder, 'studio.sqlite')
  const app = await setup()
  const { db, game, tasks, owner, reviewer } = app
  const task = tasks().tasks[0]!
  const { id, featureId, title, description, priority, category, dueDate, effortMinutes, tokenEstimate } = task
  const transition = { type: 'transition', id } as const
  const started = tasks({ ...transition, version: tasks().version, to: 'In progress', reason: 'Compare palettes.' })
  const checked = tasks({
    type: 'save', id, featureId, version: started.version, reason: 'Checked the route at dusk.',
    value: {
      title, description, priority, category, dueDate, effortMinutes, tokenEstimate,
      subtasks: task.subtasks, criteria: task.criteria.map(step => ({ ...step, done: true })),
    },
  })

  await app.enable()
  const paths = { taskId: id, inputs: [], outputs: [] }
  const preview = await app.send({ ...paths, type: 'preview' })
  if (!preview.ok) throw Error(preview.error)
  const proposal = { type: 'propose', ...paths, revision: preview.brief.revision } as const
  const scope = reviewedScope(db, game, proposal)
  const rehearsalRunId = (await operations(db, game, proposal)).runs[0]!.id
  await operations(db, game, { type: 'approve', ids: [rehearsalRunId] })
  const runs = (await operations(db, game, { type: 'advance' })).runs
  expect(runs[0]).toMatchObject({ state: 'delivered', delivery: { partial: false } })

  // Exercise the v23 review store directly, with no external process or provider.
  const liveId = db.live.begin(scope, {
    owner: scope.owner, reviewer: scope.reviewer, model: 'gpt-5.4', effort: 'medium', minutes: 5,
  })
  const thread = randomUUID()
  db.live.thread(liveId, thread)
  db.live.started(liveId, thread, randomUUID())
  db.live.finish(liveId, 'completed', 'Fixture review.', 'Route contrast reviewed in the fixture.')
  const reviews = db.live.list(game)
  expect(reviews[0]).toMatchObject({ id: liveId, state: 'completed' })

  const eventId = randomUUID()
  const report = {
    schemaVersion: 1, projectId: game, taskId: id, employeeId: owner, eventId,
    timestamp: new Date().toISOString(), source: 'tool', type: 'delivery.reported',
    payload: { summary: 'Compared the day and dusk palettes.' },
  }
  expect(db.appendActivity(game, [{ origin: 'report', input: report }])).toBe(1)
  const activity = db.activityPage(game)
  expect(activity.records[0]?.event).toEqual(report)
  const submitted = tasks({
    ...transition, version: checked.version, to: 'Internal review', reason: 'Palette comparison attached.',
    rehearsalRunId, reportIds: [eventId],
  })
  expect(submitted.history[0]?.review).toMatchObject({ kind: 'Submitted', rehearsalRunId, reportIds: [eventId] })
  const snapshot = tasks({
    ...transition, version: submitted.version, to: 'Awaiting approval', reason: 'Both checks passed.',
  })
  expect(snapshot.tasks[0]?.assignment).toMatchObject({ ownerId: owner, reviewerId: reviewer })
  expect(snapshot.history[0]?.review?.kind).toBe('Review passed')

  db.backup(file)
  const old = new DatabaseSync(file)
  try {
    old.exec(`
      DROP TABLE IF EXISTS studio_reservations;
      DROP TABLE IF EXISTS studio_events;
      DROP TABLE IF EXISTS studio_sessions;
      DROP TABLE studio_receipts;
      PRAGMA user_version = 23;
    `)
  } finally {
    old.close()
  }
  inspect(file, 23)

  function backup() {
    const names = readdirSync(folder).filter(name => name.startsWith('studio.sqlite.before-v24-'))
    expect(names).toHaveLength(1)
    const path = join(folder, names[0]!)
    inspect(path, 23)
    return path
  }

  function upgrade(path: string) {
    const opened = new ProjectDatabase(path)
    try {
      expect(opened.active()).toBe(game)
      expect(opened.tasks(game, { type: 'read' })).toEqual({ ok: true, snapshot })
      expect(opened.activityPage(game)).toEqual(activity)
      expect(opened.runs.list(game)).toEqual(runs)
      expect(opened.live.list(game)).toEqual(reviews)
    } finally {
      opened.close()
    }
    inspect(path, libraryVersion)
  }
  return { file, folder, backup, upgrade }
}

it('upgrades linked v23 history and restores the automatic pre-v24 backup independently', async () => {
  const { file, folder, backup, upgrade } = await populatedLibrary()
  upgrade(file)
  const original = backup()
  const copy = join(folder, 'restored.sqlite')
  ProjectDatabase.restoreBackup(original, copy)
  inspect(copy, 23)
  upgrade(copy)
  inspect(original, 23)
  upgrade(file)
  expect(backup()).toBe(original)
})

it('rolls back the migration and leaves the v23 library intact if a review links a missing report', async () => {
  const { file, folder, backup } = await populatedLibrary()
  const broken = new DatabaseSync(file)
  try {
    const change = broken.prepare(`UPDATE task_history SET review=json_set(review,'$.reportIds[0]',?)
      WHERE json_extract(review,'$.kind')='Submitted'`).run(randomUUID())
    expect(change.changes).toBe(1)
  } finally {
    broken.close()
  }
  const before = readFileSync(file)
  const invalid = /reports recorded for this task/
  expect(() => new ProjectDatabase(file)).toThrow(invalid)
  inspect(file, 23)
  expect(readFileSync(file).equals(before)).toBe(true)
  const original = backup()
  expect(() => ProjectDatabase.restoreBackup(original, join(folder, 'invalid.sqlite'))).toThrow(invalid)
})
