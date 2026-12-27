import { expect, it, onTestFinished } from 'vitest'
import { fixture } from './team-fixture'

it('rechecks selection in the project queue and serializes competing build edits', async () => {
  const { service, createGame } = fixture()
  onTestFinished(() => service.close())
  const a = await createGame('River')
  const b = await createGame('Hills')
  const selecting = service.request({ type: 'select', id: a })
  const late = service.gameBuild(b, { type: 'read' })
  expect((await selecting).ok).toBe(true)
  expect((await late).ok).toBe(false)
  const before = await service.gameBuild(a, { type: 'read' })
  if (!before.ok) throw new Error(before.error)
  const action = {
    type: 'milestone',
    version: before.build.version,
    id: null,
    value: { title: 'First playable', description: 'Reach the bridge' },
  }
  const first = service.gameBuild(a, action)
  const second = service.gameBuild(a, action)
  expect((await first).ok).toBe(true)
  expect((await second).ok).toBe(false)
  for (const bad of [null, [], { type: 'read', path: '../' }, { type: 'link', path: '../' }])
    expect((await service.gameBuild(a, bad)).ok).toBe(false)
  await service.close()
  expect((await service.gameBuild(a, { type: 'read' })).ok).toBe(false)
})
