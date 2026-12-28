import { randomUUID } from 'node:crypto'
import { expect, it, vi } from 'vitest'
import { setup } from './orchestration-fixture'
import { reviewedScope } from './legacy/rehearsal'
import { parseActivity } from '../src/shared/activity'
import { reconcileEmployee, type Signal } from '../src/shared/activity-state'
import { manualStatuses } from '../src/shared/team'
import { deskActivity, manualPose, sampleState } from '../src/renderer/src/features/studio/loft/motion'
import { followSignals } from '../src/renderer/src/features/activity/follow-signals'
import { occupiedDesks } from '../src/renderer/src/features/studio/loft/occupancy'

async function studio() {
  const f = await setup()
  await f.enable()
  const proposal = { ...f.scope, outputs: [] }
  const reply = await f.send({ ...proposal, type: 'preview' })
  if (!reply.ok) throw Error(reply.error)
  const scope = reviewedScope(f.db, f.game, {
    ...proposal, type: 'propose', revision: reply.brief.revision,
  })
  const { id } = f.db.runs.propose(scope)
  const signals = () => f.db.activitySignals(f.game)
  const start = () => {
    f.db.runs.move(f.game, id, 'queued')
    return f.db.runs.move(f.game, id, 'running')
  }
  return { ...f, id, signals, start }
}

it('projects only the active game’s acknowledged rehearsal without exposing its brief or task', async () => {
  const { db, game, id, owner, reviewer, signals, createGame, tasks } = await studio()
  const before = tasks()
  expect(signals()).toEqual([])
  db.runs.move(game, id, 'queued')
  expect(signals()).toEqual([])
  const run = db.runs.move(game, id, 'running')
  const deadline = Date.parse(run.startedAt!) + run.minutes * 60_000
  expect(signals()).toEqual([{
    employeeId: owner, source: 'simulation', runId: id, deadline, state: 'running',
  }])
  expect(reconcileEmployee(reviewer, null, true, signals(), Date.now()).origin).toBe('idle')
  const other = await createGame('Second')
  expect(() => signals()).toThrow()
  expect(db.activitySignals(other)).toEqual([])
  db.select(game)
  expect(signals()[0]?.source).toBe('simulation')
  db.runs.move(game, id, 'delivered')
  expect(signals()).toEqual([])
  expect(tasks()).toEqual(before)
})

it('preserves the original deadline, marks the exact limit as stale and never infers a result', async () => {
  const { db, game, id, owner, signals, start } = await studio()
  const run = start()
  const deadline = Date.parse(run.startedAt!) + run.minutes * 60_000
  const read = (time: number) => reconcileEmployee(owner, 'working', true, signals(), time)
  db.runs.move(game, id, 'waiting')
  expect(read(deadline - 1)).toMatchObject({
    origin: 'simulation', runState: 'waiting', expiresAt: deadline, mode: 'waiting', sessions: 0,
  })
  const stale = read(deadline)
  expect(stale).toMatchObject({
    runState: 'stale', mode: 'attention', label: 'Rehearsal · Limit reached · Check status',
  })
  expect(stale).not.toHaveProperty('expiresAt')
  expect(db.runs.get(game, id).state).toBe('waiting')
  db.runs.move(game, id, 'interrupted')
  expect(read(deadline)).toMatchObject({ runState: 'interrupted', mode: 'attention' })
  expect(read(deadline).label).toContain('Unknown')
  db.runs.move(game, id, 'failed')
  expect(read(deadline).origin).toBe('manual')
})

it('labels a pending stop and restores an unexpired report only after acknowledgement', async () => {
  const { db, game, id, owner, signals, start } = await studio()
  start()
  const report = {
    schemaVersion: 1, eventId: randomUUID(), projectId: game, employeeId: owner,
    source: 'tool', type: 'work.progress', runId: id, timestamp: new Date().toISOString(),
    payload: { summary: 'Updating the scene', mode: 'modelling' },
  }
  expect(() => parseActivity({ ...report, source: 'simulation' }, game)).toThrow()
  db.appendActivity(game, [{ origin: 'report', input: report }])
  db.runs.move(game, id, 'stopping')
  const read = () => reconcileEmployee(owner, null, true, signals().reverse(), Date.now())
  expect(read()).toMatchObject({ origin: 'simulation', label: 'Rehearsal · Stop pending', mode: 'waiting' })
  expect(read()).not.toHaveProperty('eventId')
  db.runs.move(game, id, 'cancelled')
  expect(read()).toMatchObject({ origin: 'report', eventId: report.eventId, mode: 'modelling' })
})

it('ignores archived rehearsal and provider records for desk activity, manual status and previews', async () => {
  const { db, owner, game } = await studio()
  const reply = db.team(game, { type: 'read' })
  if (!reply.ok) throw Error(reply.error)
  const team = reply.team
  const member = team.members.find((item) => item.employeeId === owner)!
  const report: Signal = {
    source: 'tool', type: 'work.progress', employeeId: owner, mode: 'modelling',
    sequence: 1, eventId: randomUUID(), timestamp: new Date(0).toISOString(),
    receivedAt: new Date(0).toISOString(),
  }
  const old = { employeeId: owner, state: 'running', deadline: 60_000 } as const
  const receive = vi.fn()
  const watcher = followSignals(game, {
    activitySignals: async () => ({
      ok: true,
      signals: [
        { ...old, source: 'simulation', runId: randomUUID() },
        { ...old, source: 'live', runId: randomUUID() },
        report,
      ],
    }),
    onActivityChanged: () => () => {},
  }, receive)
  try {
    await vi.waitFor(() => expect(receive).toHaveBeenCalledWith([report]))
  } finally {
    watcher.dispose()
  }
  const signals: Signal[] = receive.mock.calls[0]![0]
  for (const status of manualStatuses) {
    const state = reconcileEmployee(owner, status, true, signals, 1)
    expect(deskActivity(47, 25, false, status, state)).toBe(manualPose(status))
    expect(deskActivity(47, 25, true, status, state)).toBe(sampleState(47, 25))
  }
  const state = reconcileEmployee(owner, null, true, signals, 1)
  const states = new Map([[owner, state]])
  member.desk = 47
  expect(occupiedDesks(team, states).get(47)?.state?.eventId).toBe(report.eventId)
  expect(deskActivity(47, 25, false, null, state)).toBe('modelling')
  member.desk = null
  expect([...occupiedDesks(team, states).values()].some((o) => o.state?.eventId)).toBe(false)
})
