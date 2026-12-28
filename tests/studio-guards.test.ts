import { randomUUID } from 'node:crypto'
import { mkdtempSync, readFileSync, readdirSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { expect, it, onTestFinished, vi } from 'vitest'
import { signalTTL } from '../src/shared/activity-state'
import { manageLibrary } from '../src/main/projects/cleanup'
import { studioCommand } from '../src/main/studio/command'
import { reviewedScope } from './legacy/rehearsal'
import { setup } from './orchestration-fixture'
import { fixture } from './team-fixture'

function scratch() {
  const folder = mkdtempSync(join(tmpdir(), 'studio-guards-'))
  onTestFinished(() => rmSync(folder, { recursive: true, force: true, maxRetries: 3 }))
  return { folder, file: join(folder, 'studio.sqlite') }
}

async function openSession() {
  const { folder, file } = scratch()
  const app = await setup()
  const { game, owner, scope } = app
  const other = await app.createGame('Other game')
  app.db.select(game)
  app.db.backup(file)
  const ids = { projectId: game, taskId: scope.taskId }
  function withClient<T>(read: (client: DatabaseSync) => T) {
    const client = new DatabaseSync(file)
    try {
      return read(client)
    } finally {
      client.close()
    }
  }
  function report(command: string, sessionId?: string) {
    return withClient(client => {
      const { revision } = studioCommand(client, 'context', ids) as { revision: string }
      return studioCommand(client, command, {
        ...ids, employeeId: owner, summary: 'Palette check ' + command + '.',
        revision, requestId: randomUUID(), ...(sessionId ? { sessionId } : { outputs: scope.outputs }),
      })
    })
  }
  const { sessionId } = report('start') as { sessionId: string }
  expect(sessionId).toEqual(expect.any(String))
  const update = (command: string) => report(command, sessionId)
  const session = () => withClient(client => studioCommand(client, 'session', { projectId: game, sessionId }))
  const reserved = () => withClient(client =>
    client.prepare('SELECT resource FROM studio_reservations WHERE session_id=?').all(sessionId),
  )
  expect(reserved()).toHaveLength(1)
  return { folder, file, game, other, update, session, reserved }
}

it('protects only the game with an open session until a separate client finishes it', async () => {
  const { game, file, other, update } = await openSession()
  const { db, service } = fixture(file)
  onTestFinished(() => service.close())
  db.select(other)
  const action = (type: string, id: string) => service.request({ type, id })
  for (const type of ['archive', 'remove']) {
    expect(await action(type, game)).toMatchObject({
      ok: false, error: expect.stringMatching(/open work sessions/),
    })
    expect(db.active()).toBe(other)
  }
  expect((await action('archive', other)).ok).toBe(true)
  expect((await action('remove', other)).ok).toBe(true)
  db.select(game)
  update('finish')
  expect((await action('archive', game)).ok).toBe(true)
  expect((await action('remove', game)).ok).toBe(true)
  expect(db.list()).toEqual([])
})

it.each(['block', 'interrupt', 'stale'])('protects an unfinished session after %s and reopen', async (command) => {
  const { game, file, update, session, reserved } = await openSession()
  if (command === 'stale') {
    const clock = vi.spyOn(Date, 'now').mockReturnValue(Date.now() + signalTTL + 1)
    onTestFinished(() => { clock.mockRestore() })
    expect(session()).toMatchObject({ session: { stale: true, ended: null } })
  } else {
    update(command)
  }
  const { db, service } = fixture(file)
  onTestFinished(() => service.close())
  expect(() => db.update({ ...db.get(game), archived: true })).toThrow(/open work sessions/)
  expect(() => db.remove(game)).toThrow(/open work sessions/)
  expect(() => manageLibrary(file, ['projects', game, '--apply'])).toThrow(/open work sessions/)
  expect(db.active()).toBe(game)
  expect(reserved()).toHaveLength(1)
})

it('prevents destructive cleanup but allows unrelated work and reports finished session counts', async () => {
  const { folder, game, file, other, update, reserved } = await openSession()
  const before = readFileSync(file)
  for (const args of [['projects', game], ['projects', 'all'], ['reset'], ['empty']]) {
    expect(() => manageLibrary(file, args)).toThrow(/open work sessions/)
    expect(() => manageLibrary(file, [...args, '--apply'])).toThrow(/open work sessions/)
  }
  expect(manageLibrary(file, ['seats', game])).toContain('Preview only')
  expect(readdirSync(folder)).toEqual(['studio.sqlite'])
  expect(readFileSync(file).equals(before)).toBe(true)
  expect(manageLibrary(file, ['projects', other, '--apply'])).toContain('projects: 2 -> 1')
  expect(reserved()).toHaveLength(1)
  update('finish')
  expect(reserved()).toHaveLength(0)
  for (const args of [['projects', game], ['projects', game, '--apply']]) {
    const summary = manageLibrary(file, args)
    expect(summary).toContain('studio_sessions: 1 -> 0')
    expect(summary).toContain('studio_events: 2 -> 0')
    expect(summary).toContain('studio_receipts: 2 -> 0')
  }
})

it.each(['rehearsal', 'provider'])('archives an unresolved historical %s without changing its record', async (kind) => {
  const { file } = scratch()
  const legacy = await setup()
  await legacy.enable()
  const { game } = legacy
  const scope = reviewedScope(legacy.db, game, {
    type: 'propose', ...legacy.scope, revision: (await legacy.preview()).revision,
  })
  if (kind === 'rehearsal') {
    const { runs } = legacy.db
    const { id } = runs.propose(scope)
    runs.move(game, id, 'queued')
    runs.move(game, id, 'running')
    runs.interruptSessions()
  } else {
    legacy.db.live.begin(scope, {
      owner: scope.owner, reviewer: scope.reviewer, minutes: 5, model: 'gpt-5.4', effort: 'medium',
    })
    legacy.db.live.interrupt()
  }
  const history = (db: typeof legacy.db) => [...db.runs.list(game), ...db.live.list(game)]
  const original = history(legacy.db)
  expect(original).toMatchObject([{ state: 'interrupted' }])
  legacy.db.backup(file)
  const { db, service } = fixture(file)
  onTestFinished(() => service.close())
  for (const type of ['archive', 'restore', 'select']) {
    expect((await service.request({ type, id: game })).ok).toBe(true)
  }
  expect(history(db)).toEqual(original)
})
