import { randomUUID } from 'node:crypto'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { expect, it, onTestFinished, vi } from 'vitest'
import { ProjectDatabase } from '../src/main/projects/database'
import { studioCommand } from '../src/main/studio/command'
import { signalTTL } from '../src/shared/activity-state'
import { setup } from './orchestration-fixture'
import { fixture, result } from './team-fixture'

async function library() {
  const folder = mkdtempSync(join(tmpdir(), 'studio-controls-'))
  onTestFinished(() => rmSync(folder, { recursive: true, force: true, maxRetries: 3 }))
  const file = join(folder, 'studio.sqlite')
  const seed = await setup()
  const { game, owner, reviewer } = seed
  const { taskId } = seed.scope
  seed.db.backup(file)

  function open(path = file) {
    const { db, service, createGame } = fixture(path)
    const client = new DatabaseSync(path)
    async function close() {
      if (!client.isOpen) return
      client.close()
      await service.close()
    }
    onTestFinished(close)
    const context = (id = taskId) => studioCommand(client, 'context', { projectId: game, taskId: id }) as {
      revision: string; sessionId: string | null; stopRequestedAt: string | null
    }
    const inspect = (sessionId: string) => studioCommand(client, 'session', { projectId: game, sessionId }) as {
      session: { state: string; updated: string; lastEventId: string; stopRequestedAt: string | null; stale: boolean }
      events: { command: string; eventId: string }[]
    }
    function report(name: string, fields: object = {}, employeeId = owner, id = taskId) {
      const { revision, sessionId } = context(id)
      return studioCommand(client, name, {
        projectId: game, taskId: id, employeeId, requestId: randomUUID(), revision,
        ...(name === 'start' ? {} : { sessionId }), summary: 'Fixture session update.', ...fields,
      }) as { eventId: string; sessionId: string; state: string; status: string }
    }
    const tasks = () => db.tasks(game, { type: 'read' })
    const control = (action: object) => service.controlSession(game, action)
    const locks = () => client.prepare('SELECT resource FROM studio_reservations ORDER BY resource')
      .all().map(row => row.resource)
    return { db, service, close, createGame, context, inspect, report, tasks, control, locks }
  }
  return { folder, open, game, owner, reviewer, taskId }
}

it('keeps stop requests pending across restart and restore until the right employee acknowledges', async () => {
  const { open, folder, game, reviewer } = await library()
  const app = open()
  const team = result(app.db.team(game, { type: 'read' }))
  const member = team.members[2]!
  const current = app.tasks()
  if (!current.ok) throw Error(current.error)
  const { featureId, title, category, description, priority } = current.snapshot.tasks[0]!
  const saved = app.db.tasks(game, {
    type: 'save', id: null, featureId, version: current.snapshot.version, reason: '',
    value: { title: title + ' variation', category, description, priority,
      dueDate: null, tokenEstimate: null, effortMinutes: null, criteria: [], subtasks: [] },
  })
  if (!saved.ok) throw Error(saved.error)
  const id = saved.snapshot.tasks[1]!.id
  const assigned = app.db.tasks(game, {
    type: 'assign', id, version: saved.snapshot.version, reason: '', teamRevision: team.revision,
    skillRevision: app.db.skills(game, { type: 'read' }).revision,
    value: { ownerId: member.employeeId, departmentId: member.departmentId!, reviewerId: reviewer,
      skillIds: [], instructions: '' },
  })
  expect(assigned.ok).toBe(true)
  const sibling = app.report('start', { tools: ['Python'] }, member.employeeId, id)
  const { sessionId, eventId } = app.report('start', { tools: ['Blender'] })
  const untouched = app.inspect(sibling.sessionId)
  const before = app.tasks()
  const prior = app.context()
  const lastUpdate = app.inspect(sessionId).session.updated
  expect(prior.stopRequestedAt).toBeNull()
  expect(() => app.report('acknowledge-stop', { lastEventId: eventId })).toThrow()
  const request = { type: 'request-stop', sessionId, lastEventId: eventId }
  expect(await app.control(request)).toMatchObject({ ok: true, projectId: game, sessionId })
  const pending = app.inspect(sessionId)
  const { stopRequestedAt, lastEventId } = pending.session
  expect(lastEventId).not.toBe(eventId)
  expect(stopRequestedAt).toEqual(expect.any(String))
  expect(app.context().stopRequestedAt).toBe(stopRequestedAt)
  expect(app.context().revision).not.toBe(prior.revision)
  expect(pending.session).toMatchObject({ state: 'Working', updated: lastUpdate })
  const event = app.db.activityPage(game).records[0]!.event
  expect(event).toMatchObject({ eventId: lastEventId, timestamp: stopRequestedAt, source: 'tool' })
  expect(event).not.toHaveProperty('employeeId')
  expect((await app.control({ ...request, lastEventId })).ok).toBe(false)
  expect(app.tasks()).toEqual(before)
  expect(app.locks()).toEqual(['tool:blender', 'tool:python'])

  const backup = join(folder, 'backup.sqlite')
  const restored = join(folder, 'restored.sqlite')
  app.db.backup(backup)
  await app.close()
  ProjectDatabase.restoreBackup(backup, restored)
  const copy = open(restored)
  const restarted = open()
  for (const view of [copy, restarted]) {
    expect(view.inspect(sessionId)).toEqual(pending)
    expect(view.inspect(sibling.sessionId)).toEqual(untouched)
    expect(view.context().stopRequestedAt).toBe(stopRequestedAt)
    expect(view.tasks()).toEqual(before)
    expect(view.locks()).toEqual(['tool:blender', 'tool:python'])
  }
  const { report } = restarted
  for (const command of ['progress', 'finish', 'cancel']) expect(() => report(command)).toThrow()
  expect(() => report('checklist', { criteria: [1] })).toThrow()
  expect(() => report('reconcile', { decision: 'release', lastEventId })).toThrow()
  expect(() => report('acknowledge-stop', { lastEventId }, reviewer)).toThrow()
  expect(() => report('acknowledge-stop', { lastEventId: eventId })).toThrow()
  expect(() => report('acknowledge-stop', { lastEventId, revision: prior.revision })).toThrow()
  expect(restarted.inspect(sessionId)).toEqual(pending)
  const response = { requestId: randomUUID(), revision: restarted.context().revision, sessionId, lastEventId }
  const ack = report('acknowledge-stop', response)
  expect(ack).toMatchObject({ sessionId, state: 'Cancelled', status: 'In progress' })
  expect(report('acknowledge-stop', response)).toEqual(ack)
  expect(restarted.context()).toMatchObject({ sessionId: null, stopRequestedAt: null })
  expect(restarted.inspect(sessionId).events.map(e => e.command))
    .toEqual(['start', 'request-stop', 'acknowledge-stop'])
  expect(restarted.inspect(sibling.sessionId)).toEqual(untouched)
  expect(restarted.locks()).toEqual(['tool:python'])
  expect(restarted.db.activitySignals(game)).toMatchObject([
    { sessionId: sibling.sessionId, employeeId: member.employeeId },
  ])
  expect(restarted.tasks()).toEqual(before)
  expect(copy.inspect(sessionId)).toEqual(pending)
})

it.each(['interrupt', 'block', 'stale', 'pending'])('requires the latest event and confirmed release for %s', async (kind) => {
  const { open, game, owner } = await library()
  const { db, report, inspect, control, tasks, locks } = open()
  const { sessionId, eventId } = report('start', { tools: ['Blender'] })
  const action = { type: 'release', sessionId, lastEventId: eventId, confirmedStopped: true }
  expect((await control(action)).ok).toBe(false)
  if (kind === 'stale') {
    vi.useFakeTimers({ toFake: ['Date'] })
    onTestFinished(() => { vi.useRealTimers() })
    vi.setSystemTime(Date.now() + signalTTL + 1)
    expect(inspect(sessionId).session.stale).toBe(true)
  } else if (kind === 'pending') {
    expect((await control({ type: 'request-stop', sessionId, lastEventId: eventId })).ok).toBe(true)
  } else {
    report(kind)
  }
  const before = tasks()
  const attempt = inspect(sessionId)
  const { lastEventId } = attempt.session
  const release = { type: 'release', sessionId, lastEventId }
  for (const invalid of [
    release, { ...release, confirmedStopped: false }, { ...release, confirmedStopped: 'true' },
    { ...action, lastEventId: randomUUID() }, { ...action, lastEventId, approve: true },
  ]) expect((await control(invalid)).ok).toBe(false)
  expect(inspect(sessionId)).toEqual(attempt)
  expect(locks()).toEqual(['tool:blender'])
  if (kind !== 'stale') expect(db.activitySignals(game)).toMatchObject([{ sessionId, employeeId: owner }])
  expect((await control({ ...release, confirmedStopped: true })).ok).toBe(true)
  const closed = inspect(sessionId).session
  expect(closed).toMatchObject({ state: 'Cancelled', stopRequestedAt: null })
  expect(db.activitySignals(game)).toEqual([])
  expect(locks()).toEqual([])
  expect((await control({ ...action, lastEventId: closed.lastEventId })).ok).toBe(false)
  expect(tasks()).toEqual(before)
})

it('rejects a backup whose stop marker disagrees with the saved request', async () => {
  const { open, folder } = await library()
  const { report, control, db, inspect } = open()
  const { sessionId, eventId } = report('start')
  expect((await control({ type: 'request-stop', sessionId, lastEventId: eventId })).ok).toBe(true)
  const backup = join(folder, 'damaged.sqlite')
  db.backup(backup)
  const copy = new DatabaseSync(backup)
  try {
    copy.prepare('UPDATE studio_sessions SET stop_requested_at=NULL WHERE id=?').run(sessionId)
  } finally {
    copy.close()
  }
  expect(() => ProjectDatabase.restoreBackup(backup, join(folder, 'invalid.sqlite'))).toThrow(/pending stop/)
  expect(inspect(sessionId).session.stopRequestedAt).toEqual(expect.any(String))
})

it('rejects cross-project and expired controls and never passes or approves a review on stop', async () => {
  const { open, game, reviewer } = await library()
  const { db, service, createGame, report, inspect, tasks, control } = open()
  report('start')
  report('checklist', { criteria: [1] })
  const evidence = report('evidence', { files: ['Documentation/Palette.md'] })
  report('submit', { reportIds: [evidence.eventId] })
  const { sessionId, eventId } = report('start', {}, reviewer)
  const old = { type: 'request-stop', sessionId, lastEventId: eventId }
  const progress = report('progress', { mode: 'testing' }, reviewer)
  const current = { ...old, lastEventId: progress.eventId }
  const original = inspect(sessionId)
  const other = await createGame('Separate project')
  expect((await service.controlSession(other, current)).ok).toBe(false)
  expect((await control(current)).ok).toBe(false)
  expect(db.activityPage(other).records).toEqual([])
  db.select(game)
  const before = tasks()
  for (const invalid of [old, { ...current, sessionId: randomUUID() }, { ...current, type: 'approve' }])
    expect((await control(invalid)).ok).toBe(false)
  expect(inspect(sessionId)).toEqual(original)
  expect((await control(current)).ok).toBe(true)
  expect(() => report('review', { decision: 'pass' }, reviewer)).toThrow()
  const { lastEventId } = inspect(sessionId).session
  expect(report('acknowledge-stop', { lastEventId }, reviewer))
    .toMatchObject({ state: 'Cancelled', status: 'Internal review' })
  expect(tasks()).toEqual(before)
})
