import { randomUUID } from 'node:crypto'
import { mkdtempSync, readdirSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { expect, it, onTestFinished } from 'vitest'
import { ProjectDatabase } from '../src/main/projects/database'
import { manageLibrary } from '../src/main/projects/cleanup'
import type { BuildChange, FeatureInput } from '../src/shared/game-build'
import type { TaskChange, TaskFields } from '../src/shared/tasks'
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
    function plan(action: BuildChange) {
      const result = f.db.gameBuild(f.db.active()!, { ...action, version: build().version })
      if (!result.ok) throw new Error(result.error)
      return result.build
    }
    function change(action: TaskChange) {
      const result = f.db.tasks(f.db.active()!, { ...action, version: snapshot().version })
      if (!result.ok) throw new Error(result.error)
      return result.snapshot
    }
    return { ...f, snapshot, build, plan, change }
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

function save(featureId: string, fields: Partial<TaskFields> = {}, id: string | null = null) {
  const value: TaskFields = {
    title: 'Paint the sky', description: '', category: 'Art & Assets', priority: 'Medium',
    dueDate: null, effortMinutes: null, tokenEstimate: null, subtasks: [], criteria: [], ...fields,
  }
  return { type: 'save', id, featureId, value, reason: '' } as const
}

function feature(milestoneId: string | null, id: string | null = null) {
  const value: FeatureInput = {
    milestoneId, title: 'Sunset', category: 'Art & Assets', kind: 'Asset creation', status: 'Done', description: '',
  }
  return { type: 'feature', id, value } as const
}

it('numbers work per game, edits checklists in order and preserves original context after a feature moves', async () => {
  const { open } = library()
  const f = open()
  const game = await f.createGame('Island')
  const milestone = f.build().milestones[1]!
  const parent = f.plan(feature(milestone.id)).features.at(-1)!
  const first = f.change(save(parent.id))
  const task = first.tasks[0]!
  expect(task).toMatchObject({
    number: 1, featureId: parent.id, status: 'Backlog', assignment: null, dueDate: null,
    effortMinutes: null, tokenEstimate: null, createdAt: task.updatedAt,
  })
  expect(first.history[0]).toMatchObject({
    taskId: task.id, at: task.createdAt, actor: 'Local user', featureTitle: 'Sunset', milestoneTitle: milestone.title,
  })
  expect(first.history[0]!.reason).toBeTruthy()
  f.plan(feature(null, parent.id))
  const update: TaskFields = {
    title: 'Evening sky', priority: 'High', category: 'World Design', description: 'Set the cloud colours.',
    dueDate: '2028-02-29', effortMinutes: 45, tokenEstimate: 1500,
    subtasks: [{ text: 'Sketch', done: true }, { text: 'Texture', done: false }],
    criteria: [{ text: 'Warm highlights', done: false }],
  }
  const next = f.change({ ...save(parent.id, update, task.id), reason: 'Match the new reference.' })
  expect(next.tasks[0]).toEqual({
    ...task, ...update, updatedAt: next.history[0]!.at, status: 'Planning',
  })
  expect(next.history[1]).toEqual(first.history[0])
  expect(next.history[0]).toMatchObject({ milestoneTitle: null, reason: 'Match the new reference.' })
  const subtasks = [...update.subtasks].reverse().map(check => ({ ...check, done: true }))
  const edited = f.change(save(parent.id, { ...update, subtasks, criteria: [] }, task.id))
  expect(edited.tasks[0]).toMatchObject({ status: 'Planning', subtasks, criteria: [] })
  expect(edited.history[0]!.message).toContain('subtasks')
  expect(f.build().features.find(c => c.id === parent.id)?.status).toBe('Done')
  const more = f.change(save(parent.id))
  expect(more.tasks.map(t => t.number)).toEqual([1, 2])
  await f.createGame('Bay')
  expect(f.change(save(f.build().features[0]!.id)).tasks[0]!.number).toBe(1)
  f.db.select(game)
  await f.service.close()
  expect(open().snapshot()).toEqual(more)
})

it('rejects stale requests on both sides of Game Build, protects approved work and rolls back history failures', async () => {
  const { open, inspect } = library()
  const f = open()
  const game = await f.createGame('Dune')
  const id = f.build().milestones[1]!.id
  const before = f.plan(feature(id))
  const parent = before.features.at(-1)!
  const first = f.change(save(parent.id))
  const edit = save(parent.id, { description: 'Updated' }, first.tasks[0]!.id)
  const approval = { type: 'approve', id } as const
  expect(f.db.gameBuild(game, { ...approval, version: before.version }).ok).toBe(false)
  f.plan(approval)
  expect(f.db.tasks(game, { ...edit, version: first.version }).ok).toBe(false)
  expect(() => f.change(edit)).toThrow(/reopen/i)
  expect(() => f.change(save(parent.id))).toThrow(/reopen/i)
  f.plan({ type: 'reopen', id })
  const reopened = f.snapshot()
  inspect(sql => sql.exec(`CREATE TRIGGER refuse_history BEFORE INSERT ON task_history
    BEGIN SELECT RAISE(ABORT, 'temporary failure'); END;`))
  expect(() => f.change(edit)).toThrow()
  expect(() => f.change(save(parent.id))).toThrow()
  expect(f.snapshot()).toEqual(reopened)
  inspect(sql => sql.exec('DROP TRIGGER refuse_history'))
  expect(f.change(edit).tasks[0]!.description).toBe('Updated')
})

it('rejects cross-game and cross-feature edits, forged fields and out-of-range values without consuming a version', async () => {
  const f = library().open()
  const a = await f.createGame('Orchard')
  const foreign = f.build().features[0]!.id
  const foreignTask = f.change(save(foreign)).tasks[0]!.id
  const b = await f.createGame('Vineyard')
  const [first, second] = f.build().features
  const action = save(first!.id)
  const snapshot = f.change(action)
  const id = snapshot.tasks[0]!.id
  expect(f.db.tasks(a, { ...save(foreign), version: snapshot.version }).ok).toBe(false)
  for (const bad of [
    save(foreign), save(first!.id, { title: 'Moved' }, foreignTask),
    save(second!.id, { title: 'Moved' }, id), { ...action, projectId: b },
    ...[
      { title: ' ' }, { title: 'x'.repeat(121) }, { category: 'Unknown' }, { priority: 'Urgent' },
      { effortMinutes: 0 }, { tokenEstimate: 1.5 }, { dueDate: '2027-02-29' }, { status: 'Completed' },
      { criteria: [{ text: 'Test', done: 1 }] }, { subtasks: [{ text: '', done: true }] },
      { criteria: Array(51).fill({ text: 'X', done: true }) },
    ].map(patch => ({ ...action, value: { ...action.value, ...patch } })),
  ]) expect(f.db.tasks(b, { ...bad, version: snapshot.version }).ok).toBe(false)
  expect(f.snapshot()).toEqual(snapshot)
})
