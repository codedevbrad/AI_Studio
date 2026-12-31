import { randomUUID } from 'node:crypto'
import { mkdtempSync, realpathSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { afterEach, beforeEach, expect, it, onTestFinished, vi } from 'vitest'
import { libraryVersion } from '../src/main/projects/database'
import { studioCommand } from '../src/main/studio/command'
import { preferencesKey } from '../src/main/studio/integration'
import { signalTTL } from '../src/shared/activity-state'
import { defaults, type StudioPreferences } from '../src/shared/integration'
import { setup } from './orchestration-fixture'
import { fixture } from './team-fixture'

// Fail even if a diagnostic catches an error from a tool or provider.
const launch = vi.hoisted(() => vi.fn(() => { throw Error('Unexpected external work') }))
vi.mock('node:child_process', () => ({
  exec: launch, execSync: launch, execFile: launch, execFileSync: launch,
  spawn: launch, spawnSync: launch, fork: launch,
}))
beforeEach(() => {
  launch.mockClear()
  vi.stubGlobal('fetch', launch)
})
afterEach(() => {
  vi.unstubAllGlobals()
  expect(launch).not.toHaveBeenCalled()
})

function library() {
  const folder = realpathSync(mkdtempSync(join(tmpdir(), 'studio-integration-')))
  onTestFinished(() => rmSync(folder, { recursive: true, force: true, maxRetries: 3 }))
  const file = join(folder, 'studio.sqlite')
  function open() {
    const app = fixture(file)
    const client = new DatabaseSync(file)
    async function close() {
      if (!client.isOpen) return
      client.close()
      await app.service.close()
    }
    onTestFinished(close)
    const invoke = (action: unknown) => app.service.integration(action)
    const version = () => client.prepare('PRAGMA data_version').get()!.data_version
    async function inspect(type: 'status' | 'diagnose', projectId = app.db.active()) {
      // This connection's counter changes if the desktop connection commits a write.
      const before = version()
      const reply = await invoke({ type, projectId })
      expect(version()).toBe(before)
      if (!reply.ok || reply.type !== 'status') throw Error('Could not read integration status.')
      const { status } = reply
      expect(status).toMatchObject({ projectId, schemaVersion: libraryVersion })
      expect(Number.isFinite(Date.parse(status.checkedAt))).toBe(true)
      if (type === 'status') expect(status.diagnostics).toEqual([])
      else {
        expect(status.diagnostics.length).toBeGreaterThan(0)
        for (const check of status.diagnostics) {
          expect(check.label.trim()).not.toBe('')
          expect(check.detail.trim()).not.toBe('')
          expect(typeof check.ok).toBe('boolean')
        }
      }
      return status
    }
    return { ...app, client, invoke, inspect, close, version }
  }
  return { folder, file, open }
}

const empty = { open: 0, blocked: 0, stale: 0, pendingStops: 0, lastReportAt: null }

it('diagnoses only the selected game and rechecks local descriptor health without launching tools', async () => {
  const { folder, open } = library()
  const { db, createGame, inspect, invoke } = open()
  const none = { ...empty, status: 'None', projectName: null }
  expect(await inspect('status')).toMatchObject(none)
  expect(await inspect('diagnose')).toMatchObject(none)
  for (const type of ['status', 'diagnose'])
    expect((await invoke({ type, projectId: randomUUID() })).ok).toBe(false)

  const plan = await createGame('Planning only')
  expect(await inspect('status')).toMatchObject({ ...empty, status: 'Planning', projectName: 'Planning only' })
  const game = await createGame('Local game')
  for (const type of ['status', 'diagnose']) {
    for (const projectId of [plan, null, undefined, '', randomUUID(), 0, { id: game }])
      expect((await invoke({ type, projectId })).ok).toBe(false)
    expect((await invoke({ type })).ok).toBe(false)
  }

  const descriptor = join(folder, 'Fixture.uproject')
  db.update({ ...db.get(game), kind: 'import', root: folder, descriptor })
  const offline = await inspect('diagnose')
  expect(offline).toMatchObject({ ...empty, status: 'Disconnected' })
  expect(offline.diagnostics.some(check => !check.ok)).toBe(true)
  writeFileSync(descriptor, JSON.stringify({ FileVersion: 3, EngineAssociation: 'Fixture' }))
  const healthy = await inspect('diagnose')
  expect(healthy).toMatchObject({ ...empty, status: 'Connected', projectName: 'Local game' })
  expect(healthy.diagnostics.every(check => check.ok)).toBe(true)
  const delayed = invoke({ type: 'diagnose', projectId: game })
  db.select(plan)
  expect((await delayed).ok).toBe(false)
  db.select(game)
  writeFileSync(descriptor, 'invalid descriptor')
  expect((await inspect('status')).status).toBe('Disconnected')
  db.select(null)
  expect((await invoke({ type: 'diagnose', projectId: game })).ok).toBe(false)
  expect(await inspect('status')).toMatchObject(none)
})

const saved: StudioPreferences = {
  base: 'Dusk', accent: '#ecb1fe',
  workers: false, feed: false, checklist: false, motion: true, expandWork: false,
  width: 28, height: 23, operationsFilter: 'attention',
}

it('persists exact workflow preferences across restarts and rejects malformed or privileged settings', async () => {
  const { open } = library()
  const { invoke, close, version } = open()
  const read = { type: 'preferences' }
  const save = (preferences: unknown) => ({ type: 'save', preferences })
  expect(await invoke(read)).toEqual({ ok: true, ...read, preferences: defaults })
  for (const preferences of [
    { ...saved, width: 42, height: 42, operationsFilter: 'closed' },
    { ...defaults, operationsFilter: 'open' }, defaults, saved,
  ]) {
    expect(await invoke(save(preferences))).toEqual({ ok: true, ...read, preferences })
  }
  const before = version()
  const badPreferences = [
    null, [], {}, Object.create(saved),
    ...Object.keys(saved).map(key => Object.fromEntries(Object.entries(saved).filter(([k]) => k !== key))),
    ...['motion', 'workers', 'feed', 'checklist', 'expandWork'].map(key => ({ ...saved, [key]: 1 })),
    ...[27, 43, 31.5, NaN, '32'].map(width => ({ ...saved, width })),
    ...[22, 43, 27.5, Infinity, '26'].map(height => ({ ...saved, height })),
    ...['pending', 'ALL', null, ['open']].map(operationsFilter => ({ ...saved, operationsFilter })),
    { ...saved, autoApprove: true }, { ...saved, tools: ['Blender'] },
    ...['Mint', 'constructor', null, 1].map(base => ({ ...saved, base })),
    ...['#abc', 'var(--card)', '#00000g', '#12345678', ['#abcdef']].map(accent => ({ ...saved, accent })),
  ]
  for (const action of [
    null, [], 0, {}, Object.create(read), { type: 'approve' }, { type: 'save' },
    { ...read, preferences: saved }, { ...save(saved), autoApprove: true },
    { type: 'status', projectId: null, run: true }, { type: 'diagnose', projectId: null, tools: [] },
    ...badPreferences.map(save),
  ]) expect(await invoke(action)).toMatchObject({ ok: false, error: expect.stringMatching(/\S/) })
  expect(version()).toBe(before)
  await close()
  const restarted = open()
  expect(await restarted.invoke(read)).toEqual({ ok: true, ...read, preferences: saved })
  const old = Object.fromEntries(Object.entries(saved).filter(([key]) => !['base', 'accent'].includes(key)))
  restarted.db.setSetting(preferencesKey, JSON.stringify(old))
  expect(await restarted.invoke(read)).toEqual({ ok: true, ...read, preferences: { ...old, base: 'Mineral', accent: '#64f4fa' } })
  const legacy = Object.fromEntries(Object.entries(saved).filter(([key]) => key !== 'workers'))
  restarted.db.setSetting(preferencesKey, JSON.stringify(legacy))
  expect(await restarted.invoke(read)).toEqual({ ok: true, ...read, preferences: { ...saved, workers: true } })
  for (const corrupt of ['{', JSON.stringify({ ...saved, autoApprove: true })]) {
    restarted.db.setSetting(preferencesKey, corrupt)
    expect((await restarted.invoke(read)).ok).toBe(false)
    expect(restarted.db.getSetting(preferencesKey)).toBe(corrupt)
  }
  expect((await restarted.invoke(save(defaults))).ok).toBe(true)
})

async function assigned() {
  const { file, open } = library()
  const { db, owner, reviewer, game, scope } = await setup()
  db.backup(file)
  const app = open()
  const ids = { projectId: game, taskId: scope.taskId }
  function send(command: string, fields: object = {}, employeeId = owner) {
    const { revision, sessionId } = studioCommand(app.client, 'context', ids) as {
      revision: string; sessionId: string | null
    }
    return studioCommand(app.client, command, {
      ...ids, revision, employeeId, requestId: randomUUID(), summary: 'Compare the palette at dusk.',
      ...(command === 'start' ? {} : { sessionId }), ...fields,
    }) as { eventId: string; sessionId: string }
  }
  return { ...app, game, send, reviewer, taskId: scope.taskId }
}

it.each(['block', 'interrupt'])('counts open, stale and pending work after %s without refreshing its age', async kind => {
  const { game, send, db, service, inspect, createGame } = await assigned()
  vi.useFakeTimers({ toFake: ['Date'] })
  onTestFinished(() => { vi.useRealTimers() })
  const start = Date.now()
  send('start', { tools: ['Blender'] })
  expect(await inspect('status')).toMatchObject({
    ...empty, status: 'Planning', open: 1, lastReportAt: new Date(start).toISOString(),
  })
  vi.setSystemTime(start + 1000)
  const { sessionId, eventId } = send(kind)
  const lastReportAt = new Date().toISOString()
  const held = { open: 1, blocked: 1, stale: 0, pendingStops: 0, lastReportAt }
  expect(await inspect('diagnose')).toMatchObject(held)
  vi.setSystemTime(start + 2000)
  expect(await service.controlSession(game, {
    type: 'request-stop', sessionId, lastEventId: eventId,
  })).toMatchObject({ ok: true })
  const pending = { ...held, pendingStops: 1 }
  vi.setSystemTime(start + 1000 + signalTTL - 1)
  expect(await inspect('status')).toMatchObject(pending)
  vi.setSystemTime(start + 1000 + signalTTL)
  const tasks = db.tasks(game, { type: 'read' })
  const stale = { ...pending, stale: 1 }
  expect(await inspect('diagnose')).toMatchObject(stale)
  await createGame('Other game')
  expect(await inspect('diagnose')).toMatchObject(empty)
  db.select(game)
  expect(await inspect('status')).toMatchObject(stale)
  expect(db.tasks(game, { type: 'read' })).toEqual(tasks)
  const lastEventId = db.activityPage(game).records[0]!.event.eventId
  expect(await service.controlSession(game, {
    type: 'release', sessionId, lastEventId, confirmedStopped: true,
  })).toMatchObject({ ok: true })
  expect(await inspect('diagnose')).toMatchObject({ ...empty, lastReportAt })
})

it('keeps technical approval gated after successful diagnostics and preference changes', async () => {
  const { game, taskId, db, send, reviewer, inspect, invoke, service } = await assigned()
  send('start')
  send('checklist', { criteria: [1] })
  const evidence = send('evidence', { files: ['Documentation/Palette.md'] })
  send('submit', { reportIds: [evidence.eventId] })
  send('start', {}, reviewer)
  send('review', { decision: 'pass' }, reviewer)
  const pending = db.tasks(game, { type: 'read' })
  if (!pending.ok) throw Error(pending.error)
  expect(pending.snapshot.tasks[0]!.status).toBe('Awaiting approval')
  const events = db.activityPage(game).records
  expect((await invoke({ type: 'save', preferences: saved })).ok).toBe(true)
  expect((await invoke({ type: 'diagnose', projectId: game, approve: true })).ok).toBe(false)
  expect(await inspect('diagnose')).toMatchObject({ ...empty, lastReportAt: events[0]!.receivedAt })
  expect(await service.tasks(game, {
    type: 'transition', id: taskId, version: pending.snapshot.version,
    to: 'Completed', reason: 'Check technical approval.',
  })).toMatchObject({ ok: false, error: expect.stringMatching(/desktop confirmation/) })
  expect(db.tasks(game, { type: 'read' })).toEqual(pending)
  expect(db.activityPage(game).records).toEqual(events)
})
