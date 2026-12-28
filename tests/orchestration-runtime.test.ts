import { randomUUID } from 'node:crypto'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { expect, it, onTestFinished } from 'vitest'
import {
  applyRuntimeAction,
  checkRuntimeSchema,
  parseRuntimeAction,
  RuntimeError,
} from '../src/main/orchestration/runtime'
import { ProjectDatabase } from '../src/main/projects/database'
import { defaultRuntime, runtimeTools, type RuntimePreferences } from '../src/shared/agent-runtime'
import { fixture, profile } from './legacy/fixture'

const custom: RuntimePreferences = {
  provider: 'codex',
  model: 'gpt-5.4',
  effort: 'high',
  minutes: 45,
  tools: ['Blender', 'Python', 'Mesh validation'],
  scope: 'staged',
  approval: 'per-action',
}

async function studio() {
  const folder = mkdtempSync(join(tmpdir(), 'studio-runtime-'))
  const file = join(folder, 'studio.sqlite')
  const f = fixture(file)
  let db = new DatabaseSync(file, { enableForeignKeyConstraints: true })
  onTestFinished(async () => {
    if (db.isOpen) db.close()
    await f.service.close()
    rmSync(folder, { recursive: true, force: true, maxRetries: 3 })
  })
  const game = await f.createGame('Forest')
  const employeeId = f.write({ type: 'create', profile, join: true }).members[0]!.employeeId
  const teammate = f.write({
    type: 'create',
    profile: { ...profile, name: 'Sam' },
    join: true,
  }).members[1]!.employeeId
  function run(action: unknown, projectId = game) {
    db.exec('BEGIN IMMEDIATE')
    try {
      const result = applyRuntimeAction(db, projectId, action)
      db.exec('COMMIT')
      return result
    } catch (error) {
      db.exec('ROLLBACK')
      throw error
    }
  }
  function open(path: string) {
    if (db.isOpen) db.close()
    db = new DatabaseSync(path, { enableForeignKeyConstraints: true })
    checkRuntimeSchema(db)
  }
  const read = { type: 'read', employeeId }
  const save = { type: 'save', employeeId, preferences: custom, revision: 0 }
  const reset = { type: 'reset', employeeId, revision: 1 }
  return { f, game, employeeId, teammate, read, save, reset, run, open, folder, file, sql: db }
}

it('stores independent requests, keeping staffing, skills, tasks and reports unchanged', async () => {
  const { f, game, employeeId, teammate, read, save, run, sql } = await studio()
  const unrelated = () => ({
    team: f.read(),
    skills: f.db.skills(game, { type: 'read' }),
    tasks: f.db.tasks(game, { type: 'read' }),
    activity: f.db.activityPage(game),
  })
  const before = unrelated()
  const initial = run(read)
  expect(initial).toEqual({
    employeeId,
    custom: false,
    revision: 0,
    preferences: {
      provider: 'inherit',
      model: '',
      effort: 'default',
      minutes: 20,
      tools: [],
      scope: 'read-only',
      approval: 'always',
    },
  })
  initial.preferences.tools.push('Python')
  expect(run(read).preferences.tools).toEqual([])
  expect(sql.prepare('SELECT COUNT(*) AS count FROM employee_runtime').get()?.count).toBe(0)
  const result = run(save)
  expect(result).toEqual({ employeeId, preferences: custom, revision: 1, custom: true })
  result.preferences.tools.pop()
  expect(run(read).preferences).toEqual(custom)
  expect(run({ ...read, employeeId: teammate })).toEqual({
    employeeId: teammate,
    preferences: defaultRuntime,
    revision: 0,
    custom: false,
  })
  expect(unrelated()).toEqual(before)
})

it('shares only the member profile across games and keeps stale edits invalid after reset and restart', async () => {
  const { f, game, employeeId, read, save, reset, run, open, folder, file } = await studio()
  const saved = run(save)
  const other = await f.createGame('Harbour')
  for (const request of [read, save, reset]) {
    expect(() => run(request, game)).toThrow(RuntimeError)
    expect(() => run(request, other)).toThrow(RuntimeError)
  }
  f.write({ type: 'recruit', employeeId })
  expect(run(read, other)).toEqual(saved)
  expect(() => run(save, other)).toThrow(/changed/)
  const backup = join(folder, 'backup.sqlite')
  const restored = join(folder, 'restored.sqlite')
  f.db.backup(backup)
  const cleared = run(reset, other)
  expect(cleared).toEqual({ employeeId, revision: 2, custom: false, preferences: defaultRuntime })
  f.db.select(game)
  expect(run(read)).toEqual(cleared)
  expect(() => run(reset)).toThrow(/changed/)
  expect(() => run(save)).toThrow(/changed/)
  await f.service.close()
  open(file)
  expect(run(read)).toEqual(cleared)
  expect(run({ ...save, revision: 2 }).revision).toBe(3)
  open(file)
  expect(run(read)).toEqual({ ...saved, revision: 3 })
  ProjectDatabase.restoreBackup(backup, restored)
  open(restored)
  expect(run(read, other)).toEqual(saved)
})

it('checks current membership, archived records and active selection before every operation', async () => {
  const { f, game, employeeId, read, save, reset, run, sql } = await studio()
  const saved = run(save)
  function denied() {
    for (const request of [read, { ...save, revision: 1 }, reset])
      expect(() => run(request)).toThrow(/current employee/)
  }
  f.db.select(null)
  denied()
  f.db.select(game)
  f.write({ type: 'remove', employeeId })
  denied()
  f.write({ type: 'recruit', employeeId })
  // Simulate an older library retaining links to archived rows.
  sql.prepare('UPDATE employees SET archived=1 WHERE id=?').run(employeeId)
  denied()
  sql.prepare('UPDATE employees SET archived=0 WHERE id=?').run(employeeId)
  sql.prepare('UPDATE projects SET archived=1 WHERE id=?').run(game)
  denied()
  sql.prepare('UPDATE projects SET archived=0 WHERE id=?').run(game)
  expect(run(read)).toEqual(saved)
  expect(() => run({ ...read, employeeId: randomUUID() })).toThrow(RuntimeError)
  f.db.remove(game)
  const row = sql.prepare('SELECT revision FROM employee_runtime WHERE employee_id=?')
  expect(row.get(employeeId)?.revision).toBe(1)
  sql.prepare('DELETE FROM employees WHERE id=?').run(employeeId)
  expect(row.get(employeeId)).toBeUndefined()
})

it('rejects malformed actions, credentials, commands and invented permissions without persisting private data', async () => {
  const { run, read, save, reset, sql } = await studio()
  const secret = 'sk-' + 'x'.repeat(30)
  const malformed = [
    { provider: 'openai' },
    { scope: 'full-access' },
    { approval: 'never' },
    { effort: 'maximum' },
    { tools: ['Terminal'] },
    { tools: ['Blender', 'Blender'] },
    { tools: Array(2) },
    { tools: Object.assign(['Blender'], { token: secret }) },
    { tools: ['Python --version'] },
    { apiKey: secret },
    { minutes: 0 },
    { minutes: 121 },
    { minutes: 1.5 },
    { minutes: Infinity },
    { minutes: '20' },
    { model: secret },
    { model: 'gpt-5.4 ' },
    { model: 'https://my-host.invalid' },
    { model: 'C:/MyGame/config' },
    { model: '--api-key=' + secret },
    { model: 'gpt-5.4\n' },
    { model: 'gpt-5.4-' + secret },
    { model: 'my private instructions' },
    { model: null },
  ]
  const invalid = [
    null,
    [],
    {},
    { ...read, type: 'run' },
    { ...read, revision: 0 },
    { ...read, employeeId: 'bad' },
    Object.create(save),
    { ...save, custom: true },
    { ...reset, preferences: custom },
    { ...save, revision: -1 },
    { ...save, revision: Number.MAX_SAFE_INTEGER + 1 },
    { ...save, preferences: {} },
    { ...save, preferences: null },
    ...malformed.map((patch) => ({ ...save, preferences: { ...custom, ...patch } })),
  ]
  for (const action of invalid) {
    expect(() => run(action)).toThrow(RuntimeError)
    expect(() => run(action)).not.toThrow(secret)
  }
  expect(run(read).revision).toBe(0)
  expect(sql.prepare('SELECT * FROM employee_runtime').get()).toBeUndefined()
})

it('accepts bounded requests as data, and rejects damaged records or a missing employee cascade', async () => {
  const { run, save, read, sql, employeeId } = await studio()
  const full = { ...custom, minutes: 120, effort: 'xhigh', tools: [...runtimeTools] }
  expect(run({ ...save, preferences: full }).preferences).toEqual(full)
  for (const provider of ['inherit', 'manual', 'disabled', 'codex']) {
    const preferences = { ...defaultRuntime, provider, minutes: 1 }
    expect(parseRuntimeAction({ ...save, preferences })).toEqual({ ...save, preferences })
  }
  checkRuntimeSchema(sql)
  const update = sql.prepare('UPDATE employee_runtime SET preferences=? WHERE employee_id=?')
  for (const text of [
    JSON.stringify({ ...custom, scope: 'unrestricted' }),
    JSON.stringify({ ...custom, command: 'not allowed' }),
    '{"model":"untrusted",' + JSON.stringify(custom).slice(1),
  ]) {
    update.run(text, employeeId)
    expect(() => checkRuntimeSchema(sql)).toThrow(RuntimeError)
    expect(() => run(read)).toThrow(RuntimeError)
  }
  sql.exec(`DROP TABLE employee_runtime;
    CREATE TABLE employee_runtime(employee_id TEXT PRIMARY KEY, revision INTEGER NOT NULL, preferences TEXT) STRICT`)
  expect(() => checkRuntimeSchema(sql)).toThrow(RuntimeError)
})
