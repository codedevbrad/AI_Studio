import { expect, it, onTestFinished } from 'vitest'
import { fixture } from './team-fixture'

it('validates task requests and checks project selection when the queued operation runs', async () => {
  const { service, createGame } = fixture()
  onTestFinished(() => service.close())
  const a = await createGame('Meadows')
  const b = await createGame('Moon')
  const switching = service.request({ type: 'select', id: a })
  const late = service.tasks(b, { type: 'read' })
  expect((await switching).ok).toBe(true)
  expect((await late).ok).toBe(false)
  expect(await service.tasks(a, { type: 'read' })).toEqual({
    ok: true,
    snapshot: { projectId: a, version: 0, tasks: [], history: [] },
  })
  for (const bad of [
    null,
    [],
    {},
    { type: 'read', actor: 'spoof' },
    { type: 'execute' },
    { type: 'read', projectId: b },
  ])
    expect((await service.tasks(a, bad)).ok).toBe(false)
  await service.close()
  expect((await service.tasks(a, { type: 'read' })).ok).toBe(false)
})
