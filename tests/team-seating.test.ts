import { randomUUID } from 'node:crypto'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { expect, it, onTestFinished } from 'vitest'
import { defaultView } from '../src/shared/loft'
import { seatPlan, requiredDesks } from '../src/shared/seating'
import { presets, workforce } from '../src/shared/workforce'
import { fixture, profile } from './team-fixture'

function sessions() {
  const folder = mkdtempSync(join(tmpdir(), 'studio-desks-'))
  const file = join(folder, 'library.sqlite')
  const instances: ReturnType<typeof fixture>[] = []
  onTestFinished(async () => {
    for (const f of instances) await f.service.close()
    rmSync(folder, { recursive: true, force: true, maxRetries: 3 })
  })
  function open() {
    const f = fixture(file)
    instances.push(f)
    return f
  }
  function inspect<T>(fn: (sql: DatabaseSync) => T) {
    const sql = new DatabaseSync(file)
    try {
      return fn(sql)
    } finally {
      sql.close()
    }
  }
  return { open, inspect }
}

const seat = (employeeId: string, desk: number | null) =>
  ({ type: 'seat', employeeId, desk }) as const
const arrange = { type: 'autoSeat' } as const
const hire = (index: number) =>
  ({ type: 'create', profile: { ...profile, name: 'Member ' + index }, join: true }) as const

it('places up to 48 employees and keeps overflow unseated until a desk is available', async () => {
  const { createGame, read, write, service } = sessions().open()
  const project = await createGame('A')
  expect(read().members).toHaveLength(0)
  expect(service.loft(project, null)?.count).toBe(12)
  let current = read()
  for (let count = 1; count <= 49; count++) {
    current = write(hire(count))
    if (![1, 8, 12, 24, 48, 49].includes(count)) continue
    const occupied = current.members.flatMap((m) => (m.desk === null ? [] : [m.desk]))
    expect(new Set(occupied).size).toBe(Math.min(count, 48))
    expect(occupied.every((d) => d >= 0 && d < 48)).toBe(true)
    expect(service.loft(project, null)?.count).toBe(requiredDesks(current))
  }
  const waiting = current.members.at(-1)!
  expect(waiting.desk).toBeNull()
  const first = current.members[0]!
  write({ type: 'archive', employeeId: first.employeeId })
  const placed = write(seat(waiting.employeeId, first.desk))
  expect(placed.members.find((m) => m.employeeId === waiting.employeeId)?.desk).toBe(first.desk)
  expect(write({ type: 'restore', employeeId: first.employeeId }).members).toEqual(placed.members)
})

it('rejects conflicts, stale revisions and invalid moves with all assignments intact', async () => {
  const { open, inspect } = sessions()
  const { createGame, read, write, db } = open()
  const game = await createGame('A')
  const first = write(hire(1)).members[0]!
  const before = write(hire(2))
  const second = before.members[1]!
  const action = { ...seat(first.employeeId, 47), revision: before.revision }
  for (const invalid of [
    { ...action, desk: second.desk },
    { ...action, desk: -1 },
    { ...action, desk: 48 },
    { ...action, desk: 1.1 },
    { ...action, desk: '3' },
    { ...action, employeeId: randomUUID() },
    { ...action, revision: before.revision - 1 },
    { ...action, swap: true },
    { ...arrange, revision: before.revision, force: true },
  ]) {
    expect(db.team(game, invalid).ok).toBe(false)
  }
  inspect((sql) =>
    sql.exec(
      "CREATE TRIGGER fail_seat BEFORE INSERT ON desk_assignments BEGIN SELECT RAISE(ABORT,'stop'); END",
    ),
  )
  expect(db.team(game, action).ok).toBe(false)
  expect(read()).toEqual(before)
  inspect((sql) => sql.exec('DROP TRIGGER fail_seat'))
  const moved = write(seat(first.employeeId, 47))
  expect(moved.members[0]?.desk).toBe(47)
  expect(moved.members[1]).toEqual(second)
  expect(write(seat(first.employeeId, 47))).toEqual(moved)
})

it('places only new recruits, preserves transfers and rearranges departments on explicit request', async () => {
  const { open, inspect } = sessions()
  const { createGame, write, read } = open()
  await createGame('A')
  const production = write({ type: 'addDepartment', fields: presets[0]! }).departments[0]!.id
  const design = write({ type: 'addDepartment', fields: presets[1]! }).departments[1]!.id
  const designer = workforce[1]!.id,
    producer = workforce[0]!.id,
    other = workforce[2]!.id
  write({ type: 'recruitToDepartment', departmentId: design, employeeId: designer })
  write({ type: 'recruitToDepartment', departmentId: production, employeeId: producer })
  write(seat(producer, null))
  const next = write({ type: 'recruitToDepartment', departmentId: design, employeeId: other })
  expect(next.members.map((m) => m.desk)).toEqual([0, null, 1])
  const changed = write({
    type: 'assign',
    employeeId: other,
    departmentId: production,
    managerId: null,
    role: 'Producer',
    allocation: 30,
  })
  expect(changed.members.map((m) => m.desk)).toEqual([0, null, 1])
  const before = write({ type: 'fillDepartments' })
  expect(before.members.find((m) => m.employeeId === producer)?.desk).toBeNull()
  const identities = () =>
    inspect((sql) =>
      sql.prepare('SELECT employee_id,id FROM desk_assignments ORDER BY employee_id').all(),
    )
  const originalIds = identities()
  const expected = seatPlan(before, false)
  const arranged = write(arrange)
  expect(arranged.members.every((m) => m.desk === expected.get(m.employeeId))).toBe(true)
  expect(identities()).toEqual(expect.arrayContaining(originalIds))
  expect(write(arrange)).toEqual(arranged)
  expect(read().members).toHaveLength(workforce.length)
})

it('keeps desks and camera state separate across games and refuses layouts hiding an assigned desk', async () => {
  const { open } = sessions()
  const { createGame, db, write, service } = open()
  const a = await createGame('A')
  const person = write(hire(1)).members[0]!.employeeId
  const view = { ...defaultView, zoom: 2, x: 0.3, y: 0.4 }
  db.setSetting('loft:' + a, JSON.stringify({ ...view, count: 16 }))
  expect(service.loft(a, null)).toEqual({ ...view, count: 24 })
  write(seat(person, 47))
  expect(service.loft(a, null)).toEqual({ ...view, count: 48 })
  for (const count of [0, 12, 24, 36, 47]) expect(service.loft(a, { ...view, count })).toBeNull()
  expect(service.loft(a, { ...view, count: 48 })?.count).toBe(48)
  const b = await createGame('B')
  write({ type: 'recruit', employeeId: person })
  expect(service.loft(b, null)).toEqual(defaultView)
  expect(service.loft(a, view)).toBeNull()
  await service.close()
  const again = open()
  expect(again.read().members[0]?.desk).toBe(0)
  again.db.select(a)
  expect(again.read().members[0]?.desk).toBe(47)
  expect(again.service.loft(a, null)).toEqual({ ...view, count: 48 })
  again.write(seat(person, null))
  expect(again.service.loft(a, view)).toEqual(view)
})

it('backfills legacy projects once and leaves manually unseated employees alone on later opens', async () => {
  const { open, inspect } = sessions()
  const first = open()
  const game = await first.createGame('A')
  const occupied = first.write(hire(1)).members[0]!
  first.write(seat(occupied.employeeId, 35))
  const other = first.write(hire(2)).members[1]!
  const initial = first.write(seat(other.employeeId, null))
  await first.service.close()
  inspect((sql) => sql.exec("DELETE FROM settings WHERE key='team:initial-seating'"))
  const second = open()
  const backfilled = second.read()
  expect(backfilled.members[0]?.desk).toBe(35)
  expect(backfilled.members[1]?.desk).not.toBeNull()
  expect(backfilled.history).toEqual(initial.history)
  expect(backfilled.revision).toBe(initial.revision + 1)
  expect(second.service.loft(game, null)?.count).toBe(36)
  const unseated = second.write(seat(other.employeeId, null))
  await second.service.close()
  expect(open().read()).toEqual(unseated)
})
