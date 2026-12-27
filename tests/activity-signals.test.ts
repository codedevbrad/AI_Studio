import { randomUUID } from 'node:crypto'
import { mkdtemp, mkdir, realpath, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { expect, it, vi, onTestFinished } from 'vitest'
import { fixture, profile } from './team-fixture'
import { parseActivity, type SignalsReply } from '../src/shared/activity'
import { reconcileEmployee, signalTTL } from '../src/shared/activity-state'
import { followSignals } from '../src/renderer/src/features/activity/follow-signals'

function report(projectId: string, employeeId: string, offset = 0) {
  return {
    schemaVersion: 1,
    projectId,
    employeeId,
    source: 'tool',
    eventId: randomUUID(),
    timestamp: new Date(Date.now() + offset).toISOString(),
    type: 'work.progress',
    payload: { summary: 'Private modelling update', mode: 'modelling' },
  }
}

it('accepts only explicit modes on attributed start or progress reports', () => {
  const input = report('game', 'artist')
  const parse = (e: unknown) => parseActivity(e, 'game')
  for (const mode of ['typing', 'modelling', 'testing', 'waiting', 'attention'])
    expect(parse({ ...input, payload: { ...input.payload, mode } }).payload.mode).toBe(mode)
  for (const overrides of [
    { type: 'work.failed' },
    { type: 'test.passed' },
    { employeeId: undefined },
    { payload: { ...input.payload, mode: 'running' } },
    { payload: { ...input.payload, mode: false } },
  ])
    expect(() => parse({ ...input, ...overrides })).toThrow()
  const { employeeId, ...anonymous } = input
  expect(employeeId).toBe('artist')
  expect(() => parse(anonymous)).toThrow()
})

it('resolves sessions beyond the visible page, ignores late and future updates and leaves planning intact', async () => {
  const f = fixture()
  onTestFinished(() => f.service.close())
  const id = await f.createGame('Lantern')
  const employee = f.write({ type: 'create', join: true, profile }).members[0]!.employeeId
  const team = f.read()
  const start = report(id, employee, -2000)
  const other = { ...report(id, employee, -1000), sessionId: 'other' }
  const end = {
    ...report(id, employee, -1000),
    type: 'work.completed',
    payload: { summary: 'Done' },
  }
  const add = (...items: unknown[]) =>
    f.db.appendActivity(
      id,
      items.map((input) => ({ origin: 'report', input })),
    )
  add(start, other, end, report(id, employee, -1500), report(id, employee, 60000), {
    ...report(id, employee, -signalTTL),
    runId: 'old',
  })
  add(
    ...Array.from({ length: 115 }, () => ({
      ...report(id, employee),
      type: 'files.changed',
      payload: { summary: 'Save', files: ['Assets/Lamp.png'] },
    })),
  )
  expect(f.db.activityPage(id).records.some((r) => r.event.eventId === other.eventId)).toBe(false)
  const signals = f.db.activitySignals(id)
  expect(signals.map((s) => s.eventId).sort()).toEqual([end.eventId, other.eventId].sort())
  expect(JSON.stringify(signals)).not.toContain('Private')
  expect(reconcileEmployee(employee, null, true, signals, Date.now())).toMatchObject({
    mode: 'modelling',
    sessions: 1,
    eventId: other.eventId,
  })
  expect(f.read()).toEqual(team)
  await f.createGame('Elsewhere')
  expect(() => f.db.activitySignals(id)).toThrow()
})

it('checks selection, local root and manifest at read time', async () => {
  const f = fixture()
  const root = await realpath(await mkdtemp(join(tmpdir(), 'signals-')))
  onTestFinished(async () => {
    await f.service.close()
    await rm(root, { recursive: true, force: true, maxRetries: 3 })
  })
  const id = await f.createGame('Loft')
  expect((await f.service.activitySignals(id)).ok).toBe(false)
  await mkdir(join(root, '.ai-studio'))
  const path = join(root, '.ai-studio', 'project.json')
  await writeFile(path, JSON.stringify({ id, schemaVersion: 1 }))
  f.db.update({ ...f.db.get(id), root, kind: 'workspace' })
  expect(await f.service.activitySignals(id)).toEqual({ ok: true, signals: [] })
  await writeFile(path, JSON.stringify({ id: 'another', schemaVersion: 1 }))
  expect((await f.service.activitySignals(id)).ok).toBe(false)
  await f.createGame('Elsewhere')
  expect((await f.service.activitySignals(id)).ok).toBe(false)
  expect((await f.service.activitySignals({ id })).ok).toBe(false)
})

it('coalesces bursts, ignores other games and drops stale replies after a switch', async () => {
  let notify: (id: string) => void = () => {}
  const stop = vi.fn()
  const receive = vi.fn()
  let resolve!: (value: SignalsReply) => void
  const read = vi.fn(
    () =>
      new Promise<SignalsReply>((done) => {
        resolve = done
      }),
  )
  const watcher = followSignals(
    'game',
    {
      activitySignals: read,
      onActivityChanged(fn) {
        notify = fn
        return stop
      },
    },
    receive,
  )
  notify('elsewhere')
  resolve({ ok: true, signals: [] })
  await vi.waitFor(() => expect(receive).toHaveBeenCalledWith([]))
  expect(read).toHaveBeenCalledTimes(1)
  for (let i = 0; i < 500; i++) notify('game')
  resolve({ ok: false, error: 'Game offline' })
  await vi.waitFor(() => expect(read).toHaveBeenCalledTimes(3))
  expect(receive).toHaveBeenLastCalledWith(null)
  watcher.dispose()
  resolve({ ok: true, signals: [] })
  await watcher.refresh()
  expect(stop).toHaveBeenCalledOnce()
  expect(receive).toHaveBeenCalledTimes(2)
})
