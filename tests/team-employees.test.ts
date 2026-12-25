import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { randomUUID } from 'node:crypto'
import { it, expect, onTestFinished } from 'vitest'
import { fixture, profile } from './team-fixture'

function library() {
  const folder = mkdtempSync(join(tmpdir(), 'ai-team-'))
  const file = join(folder, 'library.sqlite')
  const setup = fixture(file)
  onTestFinished(async () => {
    await setup.service.close()
    rmSync(folder, { recursive: true, force: true, maxRetries: 3 })
  })
  return { ...setup, file }
}

it('retains eight distinct identities, edits and per-game roles on restart', async () => {
  const { file, write, createGame, service, read } = library()
  await createGame('Island')
  const starters = new Set(read().employees.map((e) => e.id))
  for (let n = 0; n < 8; n++)
    write({ type: 'create', join: n < 7, profile: { ...profile, name: 'Artist ' + n } })
  const before = read()
  expect(new Set(before.employees.filter((e) => !starters.has(e.id)).map((e) => e.id)).size).toBe(8)
  expect(before.members).toHaveLength(7)
  const employeeId = before.members[0]!.employeeId
  const updated = write({ type: 'edit', employeeId, profile: { ...profile, role: 'Director' } })
  expect(updated.members.find((m) => m.employeeId === employeeId)?.role).toBe(profile.role)
  expect(updated.employees.find((e) => e.id === employeeId)?.role).toBe('Director')
  await service.close()
  const reopened = fixture(file)
  try {
    expect(reopened.read()).toEqual(updated)
  } finally {
    await reopened.service.close()
  }
})

it('keeps other memberships when removing from a game and restores archived profiles unseated', async () => {
  const { file, write, tryWrite, createGame, db, read } = library()
  const first = await createGame('Rain')
  const employeeId = write({ type: 'create', profile, join: true }).members[0]!.employeeId
  const second = await createGame('Sun')
  expect(read().members).toHaveLength(0)
  expect(tryWrite({ type: 'remove', employeeId }).ok).toBe(false)
  write({ type: 'recruit', employeeId })
  expect(tryWrite({ type: 'recruit', employeeId }).ok).toBe(false)
  expect(write({ type: 'remove', employeeId }).members).toHaveLength(0)
  db.select(first)
  expect(read().members).toHaveLength(1)
  db.select(second)
  write({ type: 'recruit', employeeId })
  const assignDesk = (id: string) => {
    const raw = new DatabaseSync(file)
    try {
      raw
        .prepare('INSERT INTO desk_assignments(id,project_id,employee_id,desk) VALUES(?,?,?,0)')
        .run(randomUUID(), second, id)
    } finally {
      raw.close()
    }
  }
  assignDesk(employeeId)
  const oldEvents = read().history.map((e) => e.id)
  const archived = write({ type: 'archive', employeeId })
  expect(archived.employees.find((e) => e.id === employeeId)?.archived).toBe(true)
  expect(archived.members).toHaveLength(0)
  expect(tryWrite({ type: 'recruit', employeeId }).ok).toBe(false)
  const other = write({ type: 'create', profile: { ...profile, name: 'Rae' }, join: true })
    .members[0]!.employeeId
  assignDesk(other)
  const restored = write({ type: 'restore', employeeId })
  expect(restored.members).toMatchObject([{ employeeId: other, desk: 0 }])
  expect(restored.history.map((e) => e.id)).toEqual(expect.arrayContaining(oldEvents))
  expect(
    write({ type: 'recruit', employeeId }).members.find((m) => m.employeeId === employeeId)?.desk,
  ).toBeNull()
  db.select(first)
  expect(read().members).toHaveLength(0)
  expect(read().employees.find((e) => e.id === employeeId)?.archived).toBe(false)
})
