import { randomUUID } from 'node:crypto'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { expect, it, onTestFinished } from 'vitest'
import { workforce, presets } from '../src/shared/workforce'
import { fixture, profile } from './team-fixture'

function library() {
  const folder = mkdtempSync(join(tmpdir(), 'studio-workforce-'))
  const file = join(folder, 'test.sqlite')
  const sessions: ReturnType<typeof fixture>[] = []
  onTestFinished(async () => {
    for (const session of sessions) await session.service.close()
    rmSync(folder, { recursive: true, force: true, maxRetries: 3 })
  })
  function open() {
    const session = fixture(file)
    sessions.push(session)
    return session
  }
  function inspect(fn: (sql: DatabaseSync) => void) {
    const sql = new DatabaseSync(file)
    try {
      fn(sql)
    } finally {
      sql.close()
    }
  }
  return { open, inspect }
}

it('provides a default and an alternate for every preset without recruiting anyone', async () => {
  const { open } = library()
  const { createGame, read, write } = open()
  await createGame('Library')
  const team = read()
  expect(presets).toHaveLength(12)
  expect(workforce).toHaveLength(presets.length * 2)
  expect(new Set(workforce.map((item) => item.id)).size).toBe(workforce.length)
  const names = presets.map((p) => p.name)
  expect(workforce.map((item) => item.department)).toEqual([...names, ...names])
  expect(team.employees).toEqual(
    workforce.map(({ id, profile }) => ({ id, ...profile, archived: false })),
  )
  expect(team.members).toEqual([])
  expect(team.departments).toEqual([])
  expect(team.history).toEqual([])
  expect(write({ type: 'recruit', employeeId: workforce[0]!.id }).members).toHaveLength(1)
})

it('adds missing IDs once without replacing custom namesakes, edits, archives, assignments or history', async () => {
  const { open, inspect } = library()
  const { createGame, write, service } = open()
  const game = await createGame('Night')
  const first = workforce[0]!,
    second = workforce[1]!
  write({ type: 'edit', employeeId: first.id, profile: { ...first.profile, name: 'My producer' } })
  write({ type: 'archive', employeeId: second.id })
  const custom = write({
    type: 'create',
    join: true,
    profile: { ...profile, name: first.profile.name },
  }).members[0]!
  const before = write({ type: 'lead', employeeId: custom.employeeId, departmentId: null })
  await service.close()
  // Simulate an older release with only the first two starter IDs installed.
  inspect((sql) => {
    const remove = sql.prepare('DELETE FROM employees WHERE id=?')
    for (const entry of workforce.slice(2)) remove.run(entry.id)
  })
  const reopened = open()
  const after = reopened.read()
  expect(after.employees).toHaveLength(before.employees.length)
  expect(after.employees).toEqual(expect.arrayContaining(before.employees))
  expect(after).toEqual({ ...before, employees: after.employees, revision: before.revision + 1 })
  expect(
    reopened.db.team(game, {
      type: 'remove',
      employeeId: custom.employeeId,
      revision: before.revision,
    }).ok,
  ).toBe(false)
  await reopened.service.close()
  expect(open().read()).toEqual(after)
})

it('fills only free directory slots, counting archived records toward capacity', async () => {
  const { open, inspect } = library()
  const first = open()
  await first.service.close()
  inspect((sql) => {
    sql.exec('BEGIN; DELETE FROM employees;')
    const add = sql.prepare(
      `INSERT INTO employees(id,name,role,specialisation,seniority,responsibilities,personality,colour,archived)
       VALUES(?, 'Custom', 'Artist', '', '', '', '', '#ffffff', ?)`,
    )
    for (let i = 0; i < 499; i++) add.run(randomUUID(), i % 2)
    sql.exec('COMMIT')
  })
  const second = open()
  await second.service.close()
  const third = open()
  await third.service.close()
  inspect((sql) => {
    expect(sql.prepare("SELECT count(*) AS n FROM employees WHERE name='Custom'").get()?.n).toBe(
      499,
    )
    expect(sql.prepare("SELECT id FROM employees WHERE name<>'Custom'").all()).toEqual([
      { id: workforce[0]!.id },
    ])
    expect(sql.prepare('SELECT revision FROM team_state').get()?.revision).toBe(2)
  })
})

it('rolls back an interrupted seed batch and retries on the next open', async () => {
  const { open, inspect } = library()
  await open().service.close()
  inspect((sql) =>
    sql.exec(`DELETE FROM employees;
    CREATE TRIGGER stop_seed BEFORE INSERT ON employees WHEN (SELECT count(*) FROM employees)=3
    BEGIN SELECT RAISE(ABORT,'interrupted'); END;`),
  )
  expect(() => open()).toThrow(/interrupted/)
  inspect((sql) => {
    expect(sql.prepare('SELECT count(*) AS total FROM employees').get()?.total).toBe(0)
    expect(sql.prepare('SELECT revision FROM team_state').get()?.revision).toBe(1)
    sql.exec('DROP TRIGGER stop_seed')
  })
  await open().service.close()
  inspect((sql) =>
    expect(sql.prepare('SELECT count(*) AS total FROM employees').get()?.total).toBe(
      workforce.length,
    ),
  )
})
