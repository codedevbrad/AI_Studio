import { mkdtempSync, readdirSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { dropSkillSchema } from './skill-schema-fixture'
import { expect, it, onTestFinished } from 'vitest'
import { ProjectDatabase } from '../src/main/projects/database'
import { defaultAppearance, type Appearance } from '../src/shared/appearance'
import { fixture, profile } from './team-fixture'

const appearance: Appearance = {
  skin: '#bd6544',
  hair: 'waves',
  hairColour: '#211733',
  clothing: 'hoodie',
  headwear: 'cap',
  glasses: true,
  headphones: false,
}

function sessions() {
  const folder = mkdtempSync(join(tmpdir(), 'ai-studio-appearance-'))
  const file = join(folder, 'studio.sqlite')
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
  return { file, folder, open, exec }
}

it('upgrades v5 without materialising the default appearance and restores its original backup', async () => {
  const { folder, open, exec } = sessions()
  const first = open()
  await first.createGame('Harbour')
  const before = first.write({ type: 'create', profile, join: true })
  const employeeId = before.members[0]!.employeeId
  const look = defaultAppearance(employeeId)
  await first.service.close()
  exec(`${dropSkillSchema}
    ALTER TABLE memberships DROP COLUMN manual_status;
    ALTER TABLE employees DROP COLUMN appearance; PRAGMA user_version=5`)
  const upgraded = open()
  expect(upgraded.read()).toEqual(before)
  expect(upgraded.read().employees.every((e) => !Object.hasOwn(e, 'appearance'))).toBe(true)
  const renamed = upgraded.write({
    type: 'edit',
    employeeId,
    profile: { ...profile, name: 'River' },
  })
  const employee = renamed.employees.find((e) => e.id === employeeId)!
  expect(employee).not.toHaveProperty('appearance')
  expect(defaultAppearance(employee.id)).toEqual(look)
  const backup = readdirSync(folder).find((name) => name.startsWith('studio.sqlite.before-v6-'))!
  const destination = join(folder, 'legacy.sqlite')
  ProjectDatabase.restoreBackup(join(folder, backup), destination)
  expect(open(destination).read()).toEqual(before)
})

it('shares one edited appearance across games, restart, archive and recovery without changing local roles', async () => {
  const { folder, open } = sessions()
  const first = open()
  const game = await first.createGame('North')
  const created = first.write({ type: 'create', profile: { ...profile, appearance }, join: true })
  const member = created.members[0]!
  const employeeId = member.employeeId
  expect(created.employees.find((e) => e.id === employeeId)?.appearance).toEqual(appearance)
  const other = await first.createGame('South')
  first.write({ type: 'recruit', employeeId })
  first.write({
    type: 'assign',
    employeeId,
    departmentId: null,
    managerId: null,
    role: 'Animator',
    allocation: 70,
  })
  const updated = {
    ...appearance,
    hair: 'long',
    clothing: 'jacket',
    headwear: 'beanie',
    glasses: false,
    headphones: true,
  } as const
  first.write({ type: 'edit', employeeId, profile: { ...profile, appearance: updated } })
  const colour = '#f09ac3'
  const legacyEdit = first.write({ type: 'edit', employeeId, profile: { ...profile, colour } })
  expect(legacyEdit.employees.find((e) => e.id === employeeId)).toMatchObject({
    appearance: updated,
    colour,
  })
  expect(legacyEdit.members[0]).toMatchObject({ role: 'Animator', allocation: 70 })
  await first.service.close()

  const second = open()
  expect(second.db.active()).toBe(other)
  expect(second.read()).toEqual(legacyEdit)
  second.db.select(game)
  const team = second.read()
  expect(team.members).toEqual([{ ...member, otherAllocation: 70 }])
  expect(team.history).toEqual(created.history)
  expect(team.employees).toEqual(legacyEdit.employees)
  expect(second.db.workforce().employees.find((e) => e.id === employeeId)?.appearance).toEqual(
    updated,
  )
  const backup = join(folder, 'snapshot.sqlite'),
    restored = join(folder, 'restored.sqlite')
  second.db.backup(backup)
  second.write({ type: 'archive', employeeId })
  const active = second.write({ type: 'restore', employeeId })
  expect(active.employees.find((e) => e.id === employeeId)?.appearance).toEqual(updated)
  ProjectDatabase.restoreBackup(backup, restored)
  expect(open(restored).read()).toEqual(team)
})

it('refuses malformed appearance fields on creation and edit without changing the profile, history or revision', async () => {
  const { open } = sessions()
  const { db, createGame, read } = open()
  const game = await createGame('Dawn')
  const before = read()
  const employeeId = before.employees[0]!.id
  for (const invalid of [
    null,
    [],
    {},
    { ...appearance, extra: true },
    { ...appearance, clothing: 'unknown' },
    { ...appearance, skin: 'red' },
    { ...appearance, hairColour: '#123' },
    { ...appearance, hair: 'short' },
    { ...appearance, headwear: 'hat' },
    { ...appearance, glasses: 1 },
    { ...appearance, headphones: 'on' },
  ]) {
    const changes = { profile: { ...profile, appearance: invalid }, revision: before.revision }
    for (const action of [
      { type: 'create', join: true },
      { type: 'edit', employeeId },
    ]) {
      expect(db.team(game, { ...action, ...changes })).toMatchObject({
        ok: false,
        error: expect.stringMatching(/appearance/i),
      })
    }
  }
  expect(read()).toEqual(before)
})

it('rolls back appearance changes on a failed history write and rejects invalid saved data on recovery', async () => {
  const { folder, file, open, exec } = sessions()
  const { createGame, write, tryWrite, read, service } = open()
  await createGame('Cove')
  const before = write({ type: 'create', profile: { ...profile, appearance }, join: true })
  const employeeId = before.members[0]!.employeeId
  exec(
    `CREATE TRIGGER block_edit BEFORE INSERT ON team_history BEGIN SELECT RAISE(ABORT, 'stop'); END;`,
  )
  expect(
    tryWrite({
      type: 'edit',
      employeeId,
      profile: { ...profile, name: 'Different', appearance: { ...appearance, hair: 'bun' } },
    }).ok,
  ).toBe(false)
  expect(read()).toEqual(before)
  await service.close()
  exec("UPDATE employees SET appearance='{}' WHERE appearance IS NOT NULL")
  expect(() => ProjectDatabase.restoreBackup(file, join(folder, 'invalid.sqlite'))).toThrow(
    /appearance/i,
  )
})
