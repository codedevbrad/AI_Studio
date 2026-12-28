import { skillTemplates } from '../src/shared/skill-templates'
import { execFileSync } from 'node:child_process'
import { mkdirSync, copyFileSync } from 'node:fs'
import { mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { expect, it, onTestFinished } from 'vitest'
import { manageLibrary } from '../src/main/projects/cleanup'
import { ProjectDatabase } from '../src/main/projects/database'
import { fixture, profile } from './team-fixture'

async function library() {
  const folder = mkdtempSync(join(tmpdir(), 'studio-cleanup-test-'))
  const file = join(folder, 'studio.sqlite')
  const f = fixture(file)
  onTestFinished(async () => {
    f.db.close()
    rmSync(folder, { recursive: true, force: true })
  })
  const a = await f.createGame('Alpha')
  f.write({ type: 'fillDepartments' })
  const b = await f.createGame('Beta')
  const team = f.write({ type: 'fillDepartments' })
  const employee = team.members[0]!.employeeId
  const department = team.members[0]!.departmentId!
  f.write({ type: 'status', employeeId: employee, status: 'working' })
  f.write({ type: 'create', profile, join: false })
  const snapshot = f.db.skills(b, { type: 'read' })
  const skill = snapshot.skills[0]!.id
  const direct = f.db.skills(b, {
    type: 'assign',
    skillId: skill,
    employeeId: employee,
    assigned: true,
    revision: snapshot.revision,
  })
  f.db.skills(b, {
    type: 'override',
    skillId: skill,
    employeeId: employee,
    instructions: 'Golden trees',
    revision: direct.revision,
  })
  f.db.setSetting('orchestration:mode', 'manual')
  f.db.setSetting('loft:' + b, 'camera')
  f.db.setSetting('gamesRoot', folder)
  await f.service.close()
  const run = (...args: string[]) => manageLibrary(file, args)
  const apply = (...args: string[]) => run(...args, '--apply')
  function count(table: string, where = '1', ...values: string[]) {
    const db = new DatabaseSync(file, { readOnly: true })
    try {
      return db.prepare('SELECT count(*) AS n FROM ' + table + ' WHERE ' + where).get(...values)?.n
    } finally {
      db.close()
    }
  }
  function restart() {
    new ProjectDatabase(file).close()
  }
  return { a, b, folder, file, employee, department, skill, run, apply, count, restart }
}

it('lists IDs, previews changes without changing bytes, and rejects malformed requests', async () => {
  const { file, folder, run, b } = await library()
  const before = readFileSync(file)
  expect(run('list')).toContain(b)
  expect(run('projects', b)).toContain('projects: 2 -> 1')
  for (const args of [
    ['projects'],
    ['employees', '--apply'],
    ['department', 'all'],
    ['reset', 'extra'],
    ['list', '--apply'],
    ['oops'],
    ['projects', 'bogus'],
  ])
    expect(() => run(...args)).toThrow()
  expect(readFileSync(file)).toEqual(before)
  expect(readdirSync(folder)).toEqual(['studio.sqlite'])
})

it('backs up before deleting a game, preserves unrelated projects and files, and can recover', async () => {
  const { apply, b, a, folder, count } = await library()
  const sentinel = join(folder, 'Game.uproject')
  writeFileSync(sentinel, 'intact')
  const output = apply('projects', b)
  expect(count('projects')).toBe(1)
  expect(count('memberships', 'project_id=?', a)).toBe(16)
  expect(count('settings', 'key=?', 'loft:' + b)).toBe(0)
  expect(count('employees')).toBe(17)
  expect(readFileSync(sentinel, 'utf8')).toBe('intact')
  const restored = join(folder, 'restored.sqlite')
  ProjectDatabase.restoreBackup(output.split('Backup: ')[1]!, restored)
  const db = new ProjectDatabase(restored)
  try {
    expect(db.list()).toHaveLength(2)
    expect(db.active()).toBe(b)
  } finally {
    db.close()
  }
})

it('keeps individual starter removals across launches and restores missing defaults on request', async () => {
  const { apply, count, restart, employee, skill } = await library()
  apply('skills', skill)
  expect(count('employee_skills', 'skill_id=?', skill)).toBe(0)
  expect(count('skill_overrides')).toBe(0)
  apply('employees', employee)
  restart()
  expect(count('employees', 'id=?', employee)).toBe(0)
  expect(count('skills')).toBe(skillTemplates.length - 1)
  expect(count('memberships')).toBe(30)
  apply('defaults')
  restart()
  expect(count('employees')).toBe(17)
  expect(count('skills')).toBe(skillTemplates.length)
  expect(count('memberships')).toBe(30)
})

it('scopes department changes to one group or game and keeps employees seated', async () => {
  const { apply, b, count, department } = await library()
  apply('department', department)
  expect(count('departments')).toBe(15)
  apply('departments', b)
  expect(count('departments')).toBe(8)
  expect(count('memberships', 'department_id IS NULL')).toBe(16)
  expect(count('desk_assignments')).toBe(32)
})

it.each([
  ['workload', 'memberships', 'manual_status IS NOT NULL'],
  ['seats', 'desk_assignments', '1'],
  ['team', 'memberships', '1'],
  ['history', 'team_history', '1'],
  ['overrides', 'skill_overrides', '1'],
])('clears only one game for %s', async (scope, table, where) => {
  const { apply, a, b, count, restart } = await library()
  const original = count(table, 'project_id=?', a)
  expect(count(table, where + ' AND project_id=?', b)).toBeGreaterThan(0)
  apply(scope, b)
  restart()
  expect(count(table, where + ' AND project_id=?', b)).toBe(0)
  expect(count(table, 'project_id=?', a)).toBe(original)
})

it('clears assignments or settings without deleting the directory', async () => {
  const { apply, count } = await library()
  apply('assignments')
  expect(count('employee_skills')).toBe(0)
  expect(count('skill_overrides')).toBe(0)
  expect(count('skills')).toBe(skillTemplates.length)
  apply('settings')
  expect(count('settings', 'key=?', 'orchestration:mode')).toBe(0)
  expect(count('settings', "key='gamesRoot' OR key LIKE 'loft:%'")).toBe(0)
  expect(count('selection', 'project_id IS NOT NULL')).toBe(0)
  expect(count('employees')).toBe(17)
})

it('distinguishes empty and factory resets on restart', async () => {
  const { apply, count, restart } = await library()
  apply('empty')
  restart()
  for (const table of [
    'projects',
    'departments',
    'employees',
    'skills',
    'agent_identities',
    'team_history',
  ])
    expect(count(table)).toBe(0)
  apply('reset')
  restart()
  expect(count('employees')).toBe(16)
  expect(count('skills')).toBe(skillTemplates.length)
  expect(count('projects')).toBe(0)
})

it('rolls back earlier deletes if a later statement fails', async () => {
  const { file, apply, count } = await library()
  const db = new DatabaseSync(file)
  db.exec("CREATE TRIGGER fail BEFORE DELETE ON skills BEGIN SELECT RAISE(ABORT,'stop'); END")
  db.close()
  expect(() => apply('empty')).toThrow('stop')
  expect(count('projects')).toBe(2)
  expect(count('employees')).toBe(17)
  expect(count('memberships')).toBe(32)
})

it('supports clearing complete categories and replenishing only missing profiles', async () => {
  const { apply, count, restart } = await library()
  apply('employees', 'all')
  apply('skills', 'all')
  restart()
  expect(count('employees')).toBe(0)
  expect(count('skills')).toBe(0)
  expect(count('projects')).toBe(2)
  expect(count('memberships')).toBe(0)
  apply('defaults')
  expect(count('employees')).toBe(16)
  expect(count('skills')).toBe(skillTemplates.length)
  expect(count('memberships')).toBe(0)
  apply('projects', 'all')
  expect(count('projects')).toBe(0)
  expect(count('departments')).toBe(0)
  expect(count('employees')).toBe(16)
})

it('uses the current Windows profile and requires an explicit apply flag in the CLI', async () => {
  const { file, folder } = await library()
  const local = join(folder, 'AI Studio')
  mkdirSync(local)
  const target = join(local, 'studio.sqlite')
  copyFileSync(file, target)
  const cli = (...args: string[]) =>
    execFileSync(process.execPath, ['scripts/data.mjs', ...args], {
      env: { ...process.env, APPDATA: folder },
      encoding: 'utf8',
    })
  expect(cli('list')).toContain('Alpha')
  expect(cli('projects', 'all')).toContain('Preview only')
  expect(cli('list')).toContain('Alpha')
  expect(cli('projects', 'all', '--apply')).toContain('Backup:')
  expect(cli('list')).not.toContain('Alpha')
  expect(readdirSync(local)).toHaveLength(2)
})
