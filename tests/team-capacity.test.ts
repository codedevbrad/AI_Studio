import { mkdtempSync, readdirSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { dropSkillSchema } from './skill-schema-fixture'
import { expect, it, onTestFinished } from 'vitest'
import { ProjectDatabase } from '../src/main/projects/database'
import { manualStatuses } from '../src/shared/team'
import { fixture, profile } from './team-fixture'

function allocate(employeeId: string, allocation: number, role = profile.role) {
  return {
    type: 'assign' as const,
    employeeId,
    managerId: null,
    departmentId: null,
    role,
    allocation,
  }
}

it('sums other active allocations without sharing game details, status or history', async () => {
  const { db, service, createGame, write, read } = fixture()
  onTestFinished(() => service.close())
  const first = await createGame('Rain')
  const employeeId = write({ type: 'create', profile, join: true }).members[0]!.employeeId
  const original = write(allocate(employeeId, 60))
  expect(original.members[0]).toMatchObject({ otherAllocation: 0, status: null })

  const second = await createGame('Hidden game')
  write({ type: 'recruit', employeeId })
  write({ type: 'status', employeeId, status: 'blocked' })
  const full = write(allocate(employeeId, 40, 'Private role'))
  expect(full.members[0]).toMatchObject({ allocation: 40, otherAllocation: 60, status: 'blocked' })
  db.select(first)
  expect(read().members).toEqual([{ ...original.members[0], otherAllocation: 40 }])
  const overloaded = write(allocate(employeeId, 70))
  expect(overloaded.members[0]).toMatchObject({ allocation: 70, otherAllocation: 40 })
  expect(JSON.stringify(overloaded)).not.toContain(second)
  expect(JSON.stringify(overloaded)).not.toMatch(/Hidden game|Private role|blocked/)

  const third = await createGame('Snow')
  write({ type: 'recruit', employeeId })
  const total = write(allocate(employeeId, 90))
  expect(total.members[0]).toMatchObject({ allocation: 90, otherAllocation: 110 })
  db.select(first)
  const before = read()
  expect(before.members[0]?.otherAllocation).toBe(130)
  db.update({ ...db.get(second), archived: true })
  expect(read().members[0]?.otherAllocation).toBe(90)
  expect(
    db.team(first, {
      type: 'status',
      employeeId,
      status: 'available',
      revision: before.revision,
    }),
  ).toMatchObject({ ok: false })
  const archived = read().revision
  db.update({ ...db.get(second), archived: false })
  expect(read().revision).toBeGreaterThan(archived)
  expect(read().members).toEqual(before.members)
  db.remove(third)
  expect(read().members[0]?.otherAllocation).toBe(40)
  db.select(second)
  expect(read().members[0]?.status).toBe('blocked')
})

it('stores only manual labels and clears them on request or when a membership ends', async () => {
  const { service, createGame, write } = fixture()
  onTestFinished(() => service.close())
  await createGame('Rain')
  const initial = write({ type: 'create', profile, join: true })
  const employeeId = initial.members[0]!.employeeId
  for (const status of manualStatuses) {
    const action = { type: 'status' as const, employeeId, status }
    const changed = write(action)
    expect(changed.members).toEqual([{ ...initial.members[0], status }])
    expect(changed.history[0]).toMatchObject({
      employeeId,
      message: expect.stringMatching(/manual/),
    })
    expect(write(action)).toEqual(changed)
  }
  const cleared = write({ type: 'status', employeeId, status: null })
  expect(cleared.members).toEqual(initial.members)
  write({ type: 'status', employeeId, status: 'working' })
  write({ type: 'remove', employeeId })
  const rejoined = write({ type: 'recruit', employeeId })
  expect(rejoined.members[0]?.status).toBeNull()
})

it('rejects malformed and cross-game updates without changing revision or creating history', async () => {
  const { db, service, createGame, write, read } = fixture()
  onTestFinished(() => service.close())
  const other = await createGame('Snow')
  const foreign = write({ type: 'create', profile, join: true }).members[0]!.employeeId
  const game = await createGame('Rain')
  const before = write({ type: 'create', profile, join: true })
  const employeeId = before.members[0]!.employeeId
  const action = { type: 'status', employeeId, revision: before.revision, status: 'working' }
  for (const invalid of [
    { ...action, status: 'running' },
    { ...action, status: ['working'] },
    { ...action, status: undefined },
    { ...action, otherAllocation: 25 },
    { ...action, employeeId: foreign },
    { ...action, revision: before.revision - 1 },
  ]) {
    expect(db.team(game, invalid)).toMatchObject({ ok: false })
  }
  expect(db.team(other, { ...action, employeeId: foreign })).toMatchObject({ ok: false })
  expect(read()).toEqual(before)
})

it('preserves a v6 roster and backup, rolls back a failed log and restores saved manual status', async () => {
  const folder = mkdtempSync(join(tmpdir(), 'studio-capacity-'))
  const file = join(folder, 'library.sqlite')
  const sessions: ReturnType<typeof fixture>[] = []
  onTestFinished(async () => {
    for (const session of sessions) await session.service.close()
    rmSync(folder, { recursive: true, force: true, maxRetries: 3 })
  })
  function open(path = file) {
    const session = fixture(path)
    sessions.push(session)
    return session
  }
  function exec(sql: string) {
    const conn = new DatabaseSync(file)
    try {
      conn.exec(sql)
    } finally {
      conn.close()
    }
  }
  const first = open()
  await first.createGame('Rain')
  const employeeId = first.write({ type: 'create', profile, join: true }).members[0]!.employeeId
  const original = first.write(allocate(employeeId, 45))
  await first.service.close()
  exec(`${dropSkillSchema}
    ALTER TABLE memberships DROP COLUMN manual_status; PRAGMA user_version=6`)
  const upgraded = open()
  expect(upgraded.read()).toEqual(original)
  const backup = readdirSync(folder).find((name) => name.startsWith('library.sqlite.before-v7-'))!
  const restored = join(folder, 'restored.sqlite')
  ProjectDatabase.restoreBackup(join(folder, backup), restored)
  expect(open(restored).read()).toEqual(original)
  exec(
    "CREATE TRIGGER block_status BEFORE INSERT ON team_history BEGIN SELECT RAISE(ABORT, 'stop'); END;",
  )
  const action = { type: 'status', employeeId, status: 'reviewing' } as const
  expect(upgraded.tryWrite(action)).toMatchObject({ ok: false })
  expect(upgraded.read()).toEqual(original)
  exec('DROP TRIGGER block_status')
  expect(() => exec("UPDATE memberships SET manual_status='running'")).toThrow()
  const saved = upgraded.write(action)
  await upgraded.service.close()
  expect(open().read()).toEqual(saved)
  const current = join(folder, 'current.sqlite')
  ProjectDatabase.restoreBackup(file, current)
  expect(open(current).read()).toEqual(saved)
})
