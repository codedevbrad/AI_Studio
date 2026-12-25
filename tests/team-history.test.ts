import { expect, it, onTestFinished } from 'vitest'
import { presets } from '../src/shared/workforce'
import { fixture, profile } from './team-fixture'

it('keeps profile history tied to employee IDs through namesakes, renames and departure', async () => {
  const { service, createGame, write } = fixture()
  onTestFinished(() => service.close())
  await createGame('Studio')
  const first = write({ type: 'create', profile, join: true }).members[0]!.employeeId
  const second = write({ type: 'create', profile, join: true }).members[1]!.employeeId
  write({ type: 'edit', employeeId: first, profile: { ...profile, name: 'Rin' } })
  write({ type: 'remove', employeeId: first })
  const { history } = write({ type: 'addDepartment', fields: presets[0]! })
  expect(history.map((event) => event.employeeId)).toEqual([null, first, first, second, first])
  expect(history[3]!.message).toEqual(history[4]!.message)
  expect(first).not.toBe(second)
})

it('returns only the selected game’s events when an employee works on two games', async () => {
  const { db, service, createGame, write, read } = fixture()
  onTestFinished(() => service.close())
  const first = await createGame('A')
  const original = write({ type: 'create', profile, join: true })
  const employeeId = original.members[0]!.employeeId
  const second = await createGame('B')
  write({ type: 'recruit', employeeId })
  const later = write({ type: 'seat', employeeId, desk: null })
  expect(later.history.map((event) => event.employeeId)).toEqual([employeeId, employeeId])
  db.select(first)
  expect(read().history).toEqual(original.history)
  expect(db.team(second, { type: 'read' })).toMatchObject({ ok: false })
  db.select(second)
  expect(read().history).toEqual(later.history)
})
