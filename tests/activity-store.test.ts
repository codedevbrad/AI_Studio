import { randomUUID } from 'node:crypto'
import { mkdtempSync, readdirSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { expect, it, onTestFinished } from 'vitest'
import type { ActivityEvent } from '../src/shared/activity'
import type { ActivityCursor, ActivityInput } from '../src/main/activity/store'
import { ProjectDatabase } from '../src/main/projects/database'
import { manageLibrary } from '../src/main/projects/cleanup'
import { fixture, profile } from './team-fixture'

function library() {
  const folder = mkdtempSync(join(tmpdir(), 'studio-activity-'))
  const file = join(folder, 'library.sqlite')
  const sessions: ReturnType<typeof fixture>[] = []
  onTestFinished(async () => {
    for (const session of sessions) await session.service.close()
    rmSync(folder, { recursive: true, force: true, maxRetries: 3 })
  })
  function open(path = file) {
    const f = fixture(path)
    sessions.push(f)
    return f
  }
  function sql(run: (db: DatabaseSync) => void, path = file) {
    const db = new DatabaseSync(path)
    try {
      run(db)
    } finally {
      db.close()
    }
  }
  function downgrade() {
    sql((db) =>
      db.exec(`DROP TABLE activity_events; DROP TABLE activity_cursors;
      DROP TABLE activity_diagnostics; PRAGMA user_version=17`),
    )
  }
  return { folder, file, sql, open, downgrade }
}

function event(projectId: string, fields: Partial<ActivityEvent> = {}): ActivityEvent {
  return {
    schemaVersion: 1,
    eventId: randomUUID(),
    projectId,
    source: 'codex',
    timestamp: '2025-01-01T00:00:00.000Z',
    type: 'work.started',
    payload: { summary: 'Preparing the level.' },
    ...fields,
  }
}
const report = (input: unknown): ActivityInput => ({ origin: 'report', input })
const cursor: ActivityCursor = {
  identity: 'a',
  fingerprint: 'start',
  offset: 122,
  discarding: false,
}

it('upgrades v17 once, restores both backup formats and cleans up only the removed game', async () => {
  const { open, sql, downgrade, folder, file } = library()
  const old = open()
  const other = await old.createGame('Other')
  const id = await old.createGame('Forest')
  const build = old.db.gameBuild(id, { type: 'read' })
  await old.service.close()
  downgrade()
  const f = open()
  expect(f.db.gameBuild(id, { type: 'read' })).toEqual(build)
  expect(f.db.activityPage(id)).toEqual({ records: [], diagnostics: [] })
  const backups = () =>
    readdirSync(folder).filter((name) => name.startsWith('library.sqlite.before-v18-'))
  expect(backups()).toHaveLength(1)
  const prior = join(folder, 'prior.sqlite')
  ProjectDatabase.restoreBackup(join(folder, backups()[0]!), prior)
  sql((db) => expect(db.prepare('PRAGMA user_version').get()?.user_version).toBe(17), prior)
  expect(open(prior).db.gameBuild(id, { type: 'read' })).toEqual(build)
  const row = report(event(id))
  expect(
    f.db.appendActivity(id, [row, { reason: 'malformed' }], { expected: null, next: cursor }),
  ).toBe(1)
  const saved = f.db.activityPage(id)
  const copy = join(folder, 'copy.sqlite')
  f.db.backup(copy)
  const restored = join(folder, 'restored.sqlite')
  ProjectDatabase.restoreBackup(copy, restored)
  expect(open(restored).db.activityPage(id)).toEqual(saved)
  await f.service.close()
  const reopened = open()
  expect(reopened.db.activityCursor(id)).toEqual(cursor)
  expect(reopened.db.appendActivity(id, [row])).toBe(0)
  expect(reopened.db.activityPage(id)).toEqual(saved)
  expect(backups()).toHaveLength(1)
  reopened.db.select(other)
  reopened.db.appendActivity(other, [report(event(other))])
  await reopened.service.close()
  const preview = manageLibrary(file, ['projects', id])
  for (const line of [
    'activity_events: 2 -> 1',
    'activity_cursors: 1 -> 0',
    'activity_diagnostics: 1 -> 0',
  ]) {
    expect(preview).toContain(line)
  }
  manageLibrary(file, ['projects', id, '--apply'])
  expect(open().db.activityPage(other).records).toHaveLength(1)
  sql((db) => db.exec('ALTER TABLE activity_cursors RENAME COLUMN offset TO invalid'), copy)
  expect(() => ProjectDatabase.restoreBackup(copy, join(folder, 'bad.sqlite'))).toThrow()
})

it('rolls back a failed upgrade and keeps the original project recoverable', async () => {
  const { open, sql, downgrade } = library()
  const f = open()
  const id = await f.createGame('Mountains')
  await f.service.close()
  downgrade()
  sql((db) => db.exec('CREATE TABLE activity_cursors(unexpected TEXT)'))
  expect(() => open()).toThrow()
  sql((db) => {
    expect(db.prepare('PRAGMA user_version').get()?.user_version).toBe(17)
    expect(
      db.prepare("SELECT 1 FROM sqlite_schema WHERE name='activity_events'").get(),
    ).toBeUndefined()
    db.exec('DROP TABLE activity_cursors')
  })
  expect(open().db.active()).toBe(id)
})

it('saves attribution at receipt, rejects bad references, and never changes tasks, staffing or builds', async () => {
  const f = library().open()
  const id = await f.createGame('Dawn')
  const team = f.write({ type: 'create', profile, join: true })
  const employeeId = team.members[0]!.employeeId
  const build = f.db.gameBuild(id, { type: 'read' })
  if (!build.ok) throw Error(build.error)
  const feature = build.build.features[0]!
  const value = {
    title: 'Paint the sky',
    description: 'Compare at sunrise.',
    category: 'Art & Assets',
    priority: 'Medium',
    dueDate: null,
    effortMinutes: null,
    tokenEstimate: null,
    subtasks: [],
    criteria: [],
  }
  const create = { type: 'save', featureId: feature.id, id: null, value, reason: '' }
  const tasks = f.db.tasks(id, { ...create, version: build.build.version })
  if (!tasks.ok) throw Error(tasks.error)
  const taskId = tasks.snapshot.tasks[0]!.id
  const savedBuild = f.db.gameBuild(id, { type: 'read' })
  const skills = f.db.skills(id, { type: 'read' })
  const skill = skills.skills.find((s) => !s.archived)!
  const ref = { id: skill.id, version: skill.versions[0]!.version }
  const payload = { summary: 'Palette matches.', skills: [ref], previews: ['Art/Dawn.png'] }
  const delivery = event(id, { type: 'delivery.reported', taskId, employeeId, payload })
  const rows = [
    report(delivery),
    report(event(id, { type: 'test.passed', taskId })),
    report(
      event(id, {
        employeeId,
        payload: { ...payload, skills: [{ ...ref, version: ref.version + 1 }] },
      }),
    ),
    report(
      event(id, {
        employeeId,
        payload: { ...payload, skills: [{ id: randomUUID(), version: 1 }] },
      }),
    ),
  ]
  expect(f.db.appendActivity(id, rows)).toBe(2)
  const { records, diagnostics } = f.db.activityPage(id)
  expect(records[1]).toMatchObject({
    event: delivery,
    taskTitle: value.title,
    employeeName: profile.name,
    featureId: feature.id,
    milestoneId: feature.milestoneId,
  })
  expect(records[1]!.receivedAt).not.toBe(delivery.timestamp)
  expect(diagnostics.map((d) => d.reason)).toEqual(['reference', 'reference'])
  expect(f.db.tasks(id, { type: 'read' })).toEqual(tasks)
  expect(f.db.gameBuild(id, { type: 'read' })).toEqual(savedBuild)
  expect(f.read()).toEqual(team)
  expect(f.db.skills(id, { type: 'read' })).toEqual(skills)
  f.write({ type: 'edit', employeeId, profile: { ...profile, name: 'Renamed' } })
  f.write({ type: 'archive', employeeId })
  expect(
    f.db.tasks(id, {
      ...create,
      id: taskId,
      version: tasks.snapshot.version,
      value: { ...value, title: 'New title' },
    }).ok,
  ).toBe(true)
  expect(f.db.appendActivity(id, [report(delivery)])).toBe(0)
  expect(f.db.activityPage(id)).toEqual({ records, diagnostics })
  const other = await f.createGame('Elsewhere')
  expect(
    f.db.appendActivity(other, [
      report(event(other, { taskId })),
      report(event(other, { employeeId })),
      report(delivery),
    ]),
  ).toBe(0)
  expect(f.db.activityPage(other).diagnostics.map((d) => d.reason)).toEqual([
    'invalid',
    'reference',
    'reference',
  ])
})

it('checks selection, cursor identity and conflicts inside one durable batch', async () => {
  const { open, sql, folder } = library()
  const f = open()
  const id = await f.createGame('Night')
  const first = event(id)
  const changed = { ...first, payload: { summary: 'Different statement.' } }
  expect(
    f.db.appendActivity(id, [report(first), report(first), report(changed)], {
      expected: null,
      next: cursor,
    }),
  ).toBe(1)
  const saved = f.db.activityPage(id)
  expect(saved.records.map((r) => r.event)).toEqual([first])
  expect(saved.diagnostics.map((d) => d.reason)).toEqual(['conflict'])
  const next = { ...cursor, offset: 200, discarding: true }
  const batch: ActivityInput[] = [report(event(id)), { reason: 'oversize' }]
  for (const expected of [null, { ...cursor, identity: 'different' }, { ...cursor, offset: 100 }]) {
    expect(() => f.db.appendActivity(id, batch, { expected, next })).toThrow(/cursor/i)
  }
  sql((db) =>
    db.exec(`CREATE TRIGGER stop_cursor BEFORE UPDATE ON activity_cursors
    BEGIN SELECT RAISE(ABORT,'interrupted'); END;`),
  )
  expect(() => f.db.appendActivity(id, batch, { expected: cursor, next })).toThrow()
  expect(f.db.activityPage(id)).toEqual(saved)
  expect(f.db.activityCursor(id)).toEqual(cursor)
  sql((db) => db.exec('DROP TRIGGER stop_cursor'))
  expect(f.db.appendActivity(id, [], { expected: cursor, next })).toBe(0)
  expect(f.db.activityCursor(id)).toEqual(next)
  const b = await f.createGame('Different')
  expect(() => f.db.appendActivity(id, batch, { expected: next, next })).toThrow()
  expect(() => f.db.activityPage(id)).toThrow()
  expect(() => f.db.activityCursor(id)).toThrow()
  expect(f.db.activityCursor(b)).toBeNull()
  expect(f.db.appendActivity(b, [report({ ...first, projectId: b })])).toBe(1)
  f.db.select(id)
  f.db.update({ ...f.db.get(id), root: join(folder, 'new-location') })
  expect(f.db.activityCursor(id)).toBeNull()
  expect(f.db.activityPage(id)).toEqual(saved)
  f.db.update({ ...f.db.get(id), archived: true })
  expect(() => f.db.appendActivity(id, batch)).toThrow()
})

it('orders bounded pages by ingestion and retains only safe, recent diagnostics', async () => {
  const { open, sql } = library()
  const f = open()
  const id = await f.createGame('Rain')
  const events = Array.from({ length: 128 }, () => event(id))
  expect(f.db.appendActivity(id, events.map(report))).toBe(events.length)
  const observed = event(id, {
    source: 'filesystem',
    type: 'file.created',
    payload: { summary: 'Added sky.', files: ['Art/Sky.png'] },
  })
  expect(
    f.db.appendActivity(id, [
      report(observed),
      { origin: 'observation', input: events[0] },
      report(event(id, { payload: { summary: 'Untrusted.', previews: ['../escape.png'] } })),
      { origin: 'observation', input: observed },
    ]),
  ).toBe(1)
  const page = f.db.activityPage(id)
  expect(page.diagnostics.map((d) => d.reason)).toEqual(['invalid', 'invalid', 'invalid'])
  expect(page.records).toHaveLength(100)
  expect(page.records[0]?.event).toEqual(observed)
  const older = f.db.activityPage(id, page.records.at(-1)!.sequence)
  expect([...page.records, ...older.records].map((r) => r.event)).toEqual(
    [...events, observed].reverse(),
  )
  expect(() => f.db.activityPage(id, -1)).toThrow()
  f.db.appendActivity(
    id,
    Array.from({ length: 40 }, () => report('unsafe text')),
  )
  expect(f.db.activityPage(id).diagnostics).toHaveLength(20)
  sql((db) =>
    expect(db.prepare('SELECT count(*) AS n FROM activity_diagnostics').get()?.n).toBe(20),
  )
})
