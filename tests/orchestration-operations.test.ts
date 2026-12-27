import { expect, it } from 'vitest'
import { setup } from './orchestration-fixture'
import type { RunAction } from '../src/shared/runs'

async function studio() {
  const f = await setup()
  await f.enable()
  const run = async (action: RunAction = { type: 'read' }) => {
    const reply = await f.service.runs(f.game, action)
    if (!reply.ok) throw Error(reply.error)
    return reply.snapshot
  }
  const scope = { ...f.scope, outputs: [] }
  const reply = await f.send({ ...scope, type: 'preview' })
  if (!reply.ok) throw Error(reply.error)
  const propose = { type: 'propose', ...scope, revision: reply.brief.revision } as const
  const plan = await run(propose)
  const id = plan.runs[0]!.id
  return { ...f, run, id, propose, approve: { type: 'approve' as const, ids: [id] } }
}
it('queues an approved rehearsal during pause and keeps stop pending until confirmed', async () => {
  const f = await studio()
  expect((await f.run(f.propose)).runs).toHaveLength(1)
  const before = f.tasks()
  await f.run({ type: 'pause', paused: true })
  const queued = await f.run(f.approve)
  expect(queued.runs[0]?.state).toBe('queued')
  expect(queued.waiting[f.id]).toContain('paused')
  expect((await f.run({ type: 'advance' })).runs[0]?.startedAt).toBeNull()
  const start = await f.run({ type: 'pause', paused: false })
  expect(start.runs[0]?.state).toBe('running')
  expect((await f.run({ type: 'cancel', id: f.id })).runs[0]?.state).toBe('stopping')
  expect(f.db.runs.active()).toHaveLength(1)
  expect((await f.run({ type: 'advance' })).runs[0]?.state).toBe('cancelled')
  expect(f.db.runs.active()).toEqual([])
  expect(f.tasks()).toEqual(before)
})
it('requires approval for every addition, rejects stale and malformed actions and keeps games isolated', async () => {
  const f = await studio()
  for (const action of [
    null,
    {},
    { type: 'run' },
    { type: 'advance', id: f.id },
    { type: 'approve', ids: [f.id, f.id] },
    { ...f.propose, tools: ['Blender'] },
    { type: 'pause', paused: 1 },
    { type: 'approve', ids: [f.id, f.game] },
  ])
    expect((await f.service.runs(f.game, action)).ok).toBe(false)
  expect((await f.run()).runs[0]?.state).toBe('proposed')
  await f.service.provider({ type: 'set', mode: 'disabled' })
  expect((await f.run()).waiting[f.id]).toContain('Scope changed')
  await expect(f.run(f.approve)).rejects.toThrow()
  expect((await f.run({ type: 'decline', id: f.id })).runs[0]?.state).toBe('declined')
  const next = await f.createGame('Other')
  expect((await f.service.runs(f.game, { type: 'read' })).ok).toBe(false)
  expect(await f.service.runs(next, { type: 'read' })).toMatchObject({ snapshot: { runs: [] } })
  expect((await f.service.runs(next, f.approve)).ok).toBe(false)
})
it('shows only an anonymous count for reserved slots elsewhere', async () => {
  const f = await studio()
  const started = await f.run(f.approve)
  expect(started.runs[0]?.state).toBe('running')
  const next = await f.createGame('Ridge')
  const other = await f.service.runs(next, { type: 'read' })
  expect(other).toEqual({
    ok: true,
    snapshot: { projectId: next, runs: [], otherActive: 1, paused: false, waiting: {}, limit: 2 },
  })
  f.db.select(f.game)
  expect((await f.run({ type: 'advance' })).runs[0]?.state).toBe('delivered')
})
