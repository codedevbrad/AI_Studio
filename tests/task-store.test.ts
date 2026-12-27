import { randomUUID } from 'node:crypto'
import { mkdtempSync, readdirSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { expect, it, onTestFinished } from 'vitest'
import { ProjectDatabase } from '../src/main/projects/database'
import { manageLibrary } from '../src/main/projects/cleanup'
import { fixture } from './team-fixture'

const tables = ['task_history', 'task_checks', 'task_skills', 'tasks']
const read = { type: 'read' } as const

function library() {
  const folder = mkdtempSync(join(tmpdir(), 'studio-task-'))
  const file = join(folder, 'library.sqlite')
  const copies: ReturnType<typeof fixture>[] = []
  onTestFinished(async () => {
    for (const copy of copies) await copy.service.close()
    rmSync(folder, { recursive: true, force: true, maxRetries: 5 })
  })
  function open(path = file) {
    const f = fixture(path)
    copies.push(f)
    function snapshot() {
      const result = f.db.tasks(f.db.active()!, read)
      if (!result.ok) throw new Error(result.error)
      return result.snapshot
    }
    function build() {
      const result = f.db.gameBuild(f.db.active()!, read)
      if (!result.ok) throw new Error(result.error)
      return result.build
    }
    return { ...f, snapshot, build }
  }
  function inspect(run: (db: DatabaseSync) => void, path = file) {
    const db = new DatabaseSync(path, { enableForeignKeyConstraints: true })
    try {
      run(db)
    } finally {
      db.close()
    }
  }
  function downgrade() {
    inspect(db => db.exec(tables.map(t => 'DROP TABLE ' + t + ';').join(' ') + ' PRAGMA user_version=13'))
  }
  return { folder, file, open, inspect, downgrade }
}

it('upgrades a v13 game with its build intact and no invented work, preserving a recoverable backup', async () => {
  const { open, inspect, downgrade, folder } = library()
  const old = open()
  const id = await old.createGame('Woodland')
  const result = old.db.gameBuild(id, {
    type: 'milestone', id: null, value: { title: 'Cabin', description: '' }, version: 0,
  })
  expect(result.ok).toBe(true)
  const before = old.build()
  await old.service.close()
  downgrade()
  const current = open()
  expect(current.build()).toEqual(before)
  expect(current.snapshot()).toEqual({ projectId: id, version: 1, tasks: [], history: [] })
  const backups = () => readdirSync(folder).filter(name => name.startsWith('library.sqlite.before-v14-'))
  expect(backups()).toHaveLength(1)
  const copy = join(folder, 'recovered.sqlite')
  ProjectDatabase.restoreBackup(join(folder, backups()[0]!), copy)
  inspect(db => {
    expect(db.prepare('PRAGMA user_version').get()?.user_version).toBe(13)
    expect(db.prepare("SELECT 1 FROM sqlite_schema WHERE name='tasks'").get()).toBeUndefined()
  }, copy)
  const restored = open(copy)
  expect(restored.build()).toEqual(before)
  expect(restored.snapshot()).toEqual(current.snapshot())
  await current.service.close()
  expect(open().build()).toEqual(before)
  expect(backups()).toHaveLength(1)
})

it('rolls back an incompatible task migration and rejects damaged task backup schemas', async () => {
  const { open, inspect, downgrade, folder, file } = library()
  const first = open()
  await first.createGame('Harbour')
  const before = first.build()
  await first.service.close()
  downgrade()
  inspect(db => db.exec('CREATE TABLE task_history(unrelated TEXT)'))
  expect(() => open()).toThrow()
  inspect(db => {
    expect(db.prepare('PRAGMA user_version').get()?.user_version).toBe(13)
    expect(db.prepare("SELECT 1 FROM sqlite_schema WHERE name='tasks'").get()).toBeUndefined()
    db.exec('DROP TABLE task_history')
  })
  const recovered = open()
  expect(recovered.build()).toEqual(before)
  await recovered.service.close()
  inspect(db => db.exec('ALTER TABLE task_history RENAME COLUMN reason TO unexpected'))
  expect(() => ProjectDatabase.restoreBackup(file, join(folder, 'invalid.sqlite'))).toThrow()
})

it('isolates task reads and history by active project and cascades cleanup only to the removed game', async () => {
  const { open, inspect, folder, file } = library()
  const f = open()
  const a = await f.createGame('Forest')
  const featureId = f.build().features[0]!.id
  const b = await f.createGame('Meadow')
  const original = f.build()
  const taskId = randomUUID()
  const now = new Date().toISOString()
  inspect(db => {
    const insert = db.prepare(`INSERT INTO tasks
      (id,project_id,number,feature_id,title,description,category,priority,status,created_at,updated_at)
      VALUES(?,?,1,?,'Palette','','Art & Assets','Medium','Backlog',?,?)`)
    expect(() => insert.run(taskId, b, featureId, now, now)).toThrow()
    insert.run(taskId, a, featureId, now, now)
    expect(() => insert.run(randomUUID(), a, featureId, now, now)).toThrow()
    const check = db.prepare('INSERT INTO task_checks VALUES(?,?,?,?,?,?)')
    expect(() => check.run(b, taskId, 'criteria', 0, 'Wrong game', 1)).toThrow()
    check.run(a, taskId, 'subtasks', 1, 'Compare', 0)
    check.run(a, taskId, 'subtasks', 0, 'Choose colours', 1)
    db.prepare(`INSERT INTO task_history
      (project_id,task_id,at,actor,message,reason,feature_title,milestone_title)
      VALUES(?,?,?,'Local user','Created','Prepare art','Game Art Direction','Concept & Planning')`)
      .run(a, taskId, now)
  })
  expect(f.db.tasks(a, read).ok).toBe(false)
  for (const input of [null, { type: 'read', projectId: a }, { type: 'read', version: 0 }, { type: 'unknown' }])
    expect(f.db.tasks(b, input).ok).toBe(false)
  expect(f.snapshot()).toEqual({ projectId: b, version: 0, tasks: [], history: [] })
  f.db.select(a)
  const snapshot = f.snapshot()
  expect(snapshot.tasks).toEqual([{
    id: taskId, number: 1, featureId, title: 'Palette', description: '', category: 'Art & Assets',
    priority: 'Medium', status: 'Backlog', assignment: null, dueDate: null, effortMinutes: null,
    tokenEstimate: null, subtasks: [{ text: 'Choose colours', done: true }, { text: 'Compare', done: false }],
    criteria: [], createdAt: now, updatedAt: now,
  }])
  expect(snapshot.history).toMatchObject([{ taskId, reason: 'Prepare art' }])
  f.db.update({ ...f.db.get(a), archived: true })
  expect(f.db.tasks(a, read).ok).toBe(false)
  f.db.update({ ...f.db.get(a), archived: false })
  f.db.select(a)
  await f.service.close()
  const preview = manageLibrary(file, ['projects', a])
  for (const line of ['tasks: 1 -> 0', 'task_checks: 2 -> 0', 'task_history: 1 -> 0'])
    expect(preview).toContain(line)
  const backup = join(folder, 'with-tasks.sqlite')
  ProjectDatabase.restoreBackup(file, backup)
  expect(open(backup).snapshot()).toEqual(snapshot)
  manageLibrary(file, ['projects', a, '--apply'])
  inspect(db => {
    for (const table of tables) expect(db.prepare('SELECT 1 FROM ' + table).get()).toBeUndefined()
    expect(db.prepare('PRAGMA foreign_key_check').all()).toEqual([])
  })
  const remaining = open()
  remaining.db.select(b)
  expect(remaining.build()).toEqual(original)
})
