import { expect, it } from 'vitest'
import { setup } from './orchestration-fixture'

it('projects rehearsal status across surfaces without exposing prompts or inactive projects', async () => {
  const f = await setup()
  await f.enable()
  const { game, service } = f
  const scope = { ...f.scope, outputs: [] }
  const preview = await f.send({ ...scope, type: 'preview' })
  if (!preview.ok) throw Error(preview.error)
  const plan = await service.runs(game, {
    type: 'propose',
    ...scope,
    revision: preview.brief.revision,
  })
  if (!plan.ok) throw Error(plan.error)
  const { id } = plan.snapshot.runs[0]!
  expect((await service.runs(game, { type: 'approve', ids: [id] })).ok).toBe(true)
  const reply = await service.runTimeline(game)
  if (!reply.ok) throw Error(reply.error)
  expect(reply.runs).toMatchObject([
    {
      id,
      projectId: game,
      taskId: scope.taskId,
      employeeId: f.owner,
      reviewerId: f.reviewer,
      source: 'simulation',
      state: 'running',
    },
  ])
  for (const key of ['brief', 'inputs', 'outputs', 'sessionId', 'revision', 'reason', 'events'])
    expect(reply.runs[0]).not.toHaveProperty(key)
  expect(await service.activitySignals(game)).toMatchObject({
    ok: true,
    signals: [{ runId: id, source: 'simulation', employeeId: f.owner, state: 'running' }],
  })
  await service.runs(game, { type: 'cancel', id })
  expect(await service.runTimeline(game)).toMatchObject({
    ok: true,
    runs: [{ id, state: 'stopping' }],
  })
  const next = await f.createGame('Next')
  expect(await service.runTimeline(next)).toEqual({ ok: true, projectId: next, runs: [] })
  expect((await service.runTimeline(game)).ok).toBe(false)
  expect((await service.activitySignals(game)).ok).toBe(false)
})
