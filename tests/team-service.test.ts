import { expect, it, onTestFinished } from 'vitest'
import { fixture, profile, result } from './team-fixture'

it('serializes competing changes and checks the selected game at execution', async () => {
  const { service, createGame, read } = fixture()
  onTestFinished(() => service.close())
  const first = await createGame('Dusk')
  const second = await createGame('Rain')
  const before = read()
  const action = { type: 'create', revision: before.revision, join: true, profile }
  const switching = service.request({ type: 'select', id: first })
  const queued = service.team(second, action)
  expect((await switching).ok).toBe(true)
  expect((await queued).ok).toBe(false)
  expect(read().employees).toEqual(before.employees)
  const a = service.team(first, action)
  const b = service.team(first, action)
  const committed = result(await a)
  expect(committed.members).toHaveLength(1)
  expect((await b).ok).toBe(false)
  expect(read()).toEqual(committed)
  expect((await service.team('invalid', { type: 'read' })).ok).toBe(false)
  await service.close()
  expect((await service.team(first, { type: 'read' })).ok).toBe(false)
})

it('rejects malformed payloads before creating any records', async () => {
  const { service, createGame, read } = fixture()
  onTestFinished(() => service.close())
  const game = await createGame('Dusk')
  const before = read()
  const create = { type: 'create', revision: before.revision, profile, join: true }
  for (const value of [
    null,
    [],
    { type: 'execute' },
    { ...create, project: game },
    { ...create, revision: -1 },
    { ...create, join: 1 },
    { ...create, profile: { ...profile, colour: 'red' } },
    { ...create, profile: { ...profile, name: '  ' } },
    { ...create, profile: { ...profile, role: 'a'.repeat(81) } },
  ]) {
    expect((await service.team(game, value)).ok).toBe(false)
    expect(read()).toEqual(before)
  }
})
