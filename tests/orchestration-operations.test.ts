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

it('keeps even a saved Codex preference local and rejects live dispatch fields at every step', async () => {
  const { db, service, game, scope, tasks, send } = await setup()
  db.setSetting('orchestration:mode', 'codex')
  const status = () => service.provider({ type: 'read' })
  expect(await status()).toMatchObject({
    ok: true,
    state: { mode: 'codex', last: null, dispatch: false },
  })
  const before = tasks()
  const target = { ...scope, outputs: [] }
  const review = await send({ type: 'preview', ...target })
  if (!review.ok) throw Error(review.error)
  const propose = { type: 'propose', ...target, revision: review.brief.revision }
  const request = (action: unknown) => service.runs(game, action)
  expect((await request({ ...propose, provider: 'codex' })).ok).toBe(false)
  const proposed = await request(propose)
  if (!proposed.ok) throw Error(proposed.error)
  const id = proposed.snapshot.runs[0]!.id
  const approval = { type: 'approve', ids: [id] }
  expect((await request({ ...approval, dispatch: true })).ok).toBe(false)
  expect(db.runs.active()).toEqual([])
  expect(await request(approval)).toMatchObject({
    ok: true,
    snapshot: { runs: [{ id, source: 'simulation', sessionId: expect.stringMatching(/^test-/) }] },
  })
  expect((await request({ type: 'advance', source: 'codex' })).ok).toBe(false)
  expect(await request({ type: 'advance' })).toMatchObject({
    ok: true,
    snapshot: {
      runs: [
        {
          source: 'simulation',
          delivery: {
            missing: expect.arrayContaining(['Live provider execution', 'Unreal playtest']),
          },
        },
      ],
    },
  })
  expect(await status()).toMatchObject({ ok: true, state: { dispatch: false } })
  expect(tasks()).toEqual(before)
})
