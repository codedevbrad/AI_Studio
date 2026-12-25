import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { randomUUID } from 'node:crypto'
import { expect, it, onTestFinished } from 'vitest'
import { fixture, profile } from './team-fixture'

const fields = { name: 'Art', description: 'World art', icon: 'Palette', colour: '#75babe' }
function assignment(
  employeeId: string,
  departmentId: string | null,
  managerId: string | null = null,
) {
  return {
    type: 'assign',
    employeeId,
    departmentId,
    managerId,
    role: 'Artist',
    allocation: 60,
  } as const
}
function lead(employeeId: string | null, departmentId: string | null = null) {
  return { type: 'lead', employeeId, departmentId } as const
}
async function setup() {
  const dir = mkdtempSync(join(tmpdir(), 'studio-hierarchy-'))
  const file = join(dir, 'test.sqlite')
  const f = fixture(file)
  onTestFinished(async () => {
    await f.service.close()
    rmSync(dir, { recursive: true, force: true, maxRetries: 3 })
  })
  const game = await f.createGame('Island')
  const hire = (name: string) =>
    f.write({ type: 'create', join: true, profile: { ...profile, name } }).members.at(-1)!
      .employeeId
  const maya = hire('Maya'),
    ben = hire('Ben'),
    zoe = hire('Zoe')
  const art = f.write({ type: 'addDepartment', fields }).departments[0]!.id
  const tech = f.write({ type: 'addDepartment', fields: { ...fields, name: 'Tech' } })
    .departments[1]!.id
  return { ...f, game, file, maya, ben, zoe, art, tech }
}

it('records transfers, clears ineligible leads and persists the exact structure', async () => {
  const { write, read, service, file, maya, ben, art, tech } = await setup()
  write(assignment(maya, art, ben))
  write(lead(ben))
  write(lead(maya, art))
  expect(read().departments[0]?.leadId).toBe(maya)
  const count = read().history.length
  write(assignment(maya, tech, ben))
  expect(read().departments[0]?.leadId).toBeNull()
  expect(read().leadId).toBe(ben)
  expect(read().history.length).toBeGreaterThan(count)
  expect(read().members.find((m) => m.employeeId === maya)).toMatchObject({
    departmentId: tech,
    managerId: ben,
    allocation: 60,
  })
  write(lead(maya, tech))
  const before = read()
  await service.close()
  const reopened = fixture(file)
  try {
    expect(reopened.read()).toEqual(before)
  } finally {
    await reopened.service.close()
  }
})

it('rejects cycles, foreign IDs, nonmembers, invalid allocations and nonempty retirement atomically', async () => {
  const { write, tryWrite, read, db, createGame, game, maya, ben, zoe, art, tech } = await setup()
  write(assignment(maya, art, ben))
  write(assignment(ben, tech, zoe))
  await createGame('Moon')
  const outsider = write({ type: 'create', join: true, profile }).members[0]!.employeeId
  const foreign = write({ type: 'addDepartment', fields }).departments[0]!.id
  db.select(game)
  const before = read()
  for (const change of [
    assignment(zoe, null, maya),
    assignment(ben, art, ben),
    assignment(maya, foreign),
    assignment(maya, art, outsider),
    assignment(outsider, art),
    assignment(maya, art, randomUUID()),
    { ...assignment(maya, art), allocation: 101 },
    lead(outsider),
    lead(maya, tech),
    lead(maya, foreign),
    { type: 'retireDepartment', departmentId: art } as const,
  ]) {
    expect(tryWrite(change).ok, JSON.stringify(change)).toBe(false)
    expect(read()).toEqual(before)
  }
})

it('orders and edits departments and allows retirement only after reassignment', async () => {
  const { write, read, tryWrite, art, tech, maya } = await setup()
  expect(tryWrite({ type: 'addDepartment', fields: { ...fields, name: ' art ' } }).ok).toBe(false)
  write({ type: 'editDepartment', departmentId: tech, fields: { ...fields, name: 'Engineering' } })
  write({ type: 'moveDepartment', departmentId: tech, direction: -1 })
  expect(read().departments.map((d) => d.name)).toEqual(['Engineering', 'Art'])
  write(assignment(maya, art))
  write(assignment(maya, null))
  expect(
    write({ type: 'retireDepartment', departmentId: art }).departments.map((d) => d.id),
  ).toEqual([tech])
})

it('keeps roles and history separate across games and clears reporting links on removal', async () => {
  const { write, read, db, createGame, game, maya, ben, art, tech } = await setup()
  write(assignment(maya, art, ben))
  write(lead(ben))
  const other = await createGame('Moon')
  write({ type: 'recruit', employeeId: maya })
  write({ ...assignment(maya, null), role: 'Designer', allocation: 40 })
  write(lead(maya))
  const before = read()
  db.select(game)
  write(assignment(maya, tech, ben))
  write({ type: 'remove', employeeId: ben })
  expect(read().leadId).toBeNull()
  expect(read().members.find((m) => m.employeeId === maya)).toMatchObject({
    role: 'Artist',
    managerId: null,
    allocation: 60,
  })
  db.select(other)
  expect(read().members).toEqual(before.members)
  expect(read().history).toEqual(before.history)
  expect(read().leadId).toBe(maya)
})

it('keeps desk and lead references unique and releases archived managers without erasing history', async () => {
  const { write, read, file, game, maya, ben, art } = await setup()
  write(assignment(maya, art, ben))
  write(assignment(ben, art))
  write(lead(ben))
  write({ type: 'seat', employeeId: maya, desk: null })
  write({ type: 'seat', employeeId: ben, desk: 5 })
  const before = write(lead(ben, art))
  const sql = new DatabaseSync(file)
  try {
    const seat = sql.prepare(
      'INSERT INTO desk_assignments(id,project_id,employee_id,desk) VALUES(?,?,?,?)',
    )
    expect(() => seat.run(randomUUID(), game, maya, 5)).toThrow(/UNIQUE/)
    expect(() => seat.run(randomUUID(), game, ben, 6)).toThrow(/UNIQUE/)
    write({ type: 'archive', employeeId: ben })
    seat.run(randomUUID(), game, maya, 5)
    expect(sql.prepare('PRAGMA foreign_key_check').all()).toEqual([])
  } finally {
    sql.close()
  }
  const after = read()
  expect(after.history.map((e) => e.id)).toEqual(
    expect.arrayContaining(before.history.map((e) => e.id)),
  )
  expect(after.leadId).toBeNull()
  expect(after.departments[0]?.leadId).toBeNull()
  expect(after.members.find((m) => m.employeeId === maya)).toMatchObject({
    managerId: null,
    desk: 5,
  })
})
