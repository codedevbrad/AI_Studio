import { randomUUID } from 'node:crypto'
import { mkdtempSync, readdirSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { expect, it, onTestFinished } from 'vitest'
import { ProjectDatabase } from '../src/main/projects/database'
import { manageLibrary } from '../src/main/projects/cleanup'
import type { BuildChange, FeatureInput } from '../src/shared/game-build'
import { effectiveSkills, type SkillMutation } from '../src/shared/skills'
import type { Assignment, HoldKind, TaskChange, TaskFields, TaskStatus } from '../src/shared/tasks'
import { fixture, profile } from './team-fixture'

const tables = ['task_holds', 'task_dependencies', 'task_history', 'task_checks', 'task_skills', 'tasks']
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
    inspect((db) =>
      db.exec(tables.map((t) => 'DROP TABLE ' + t + ';').join(' ') + ' PRAGMA user_version=13'),
    )
  }
  return { folder, file, open, inspect, downgrade }
}

it('upgrades a v13 game with its build intact and no invented work, preserving a recoverable backup', async () => {
  const { open, inspect, downgrade, folder } = library()
  const old = open()
  const id = await old.createGame('Woodland')
  const result = old.db.gameBuild(id, {
    type: 'milestone',
    id: null,
    value: { title: 'Cabin', description: '' },
    version: 0,
  })
  expect(result.ok).toBe(true)
  const before = old.build()
  await old.service.close()
  downgrade()
  const current = open()
  expect(current.build()).toEqual(before)
  expect(current.snapshot()).toEqual({ projectId: id, version: 1, tasks: [], history: [] })
  const backups = () =>
    readdirSync(folder).filter((name) => name.startsWith('library.sqlite.before-v14-'))
  expect(backups()).toHaveLength(1)
  const copy = join(folder, 'recovered.sqlite')
  ProjectDatabase.restoreBackup(join(folder, backups()[0]!), copy)
  inspect((db) => {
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
  inspect((db) => db.exec('CREATE TABLE task_history(unrelated TEXT)'))
  expect(() => open()).toThrow()
  inspect((db) => {
    expect(db.prepare('PRAGMA user_version').get()?.user_version).toBe(13)
    expect(db.prepare("SELECT 1 FROM sqlite_schema WHERE name='tasks'").get()).toBeUndefined()
    db.exec('DROP TABLE task_history')
  })
  const recovered = open()
  expect(recovered.build()).toEqual(before)
  await recovered.service.close()
  inspect((db) => db.exec('ALTER TABLE task_history RENAME COLUMN reason TO unexpected'))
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
  inspect((db) => {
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
    db.prepare(
      `INSERT INTO task_history
      (project_id,task_id,at,actor,message,reason,feature_title,milestone_title)
      VALUES(?,?,?,'Local user','Created','Prepare art','Game Art Direction','Concept & Planning')`,
    ).run(a, taskId, now)
  })
  expect(f.db.tasks(a, read).ok).toBe(false)
  for (const input of [
    null,
    { type: 'read', projectId: a },
    { type: 'read', version: 0 },
    { type: 'unknown' },
  ])
    expect(f.db.tasks(b, input).ok).toBe(false)
  expect(f.snapshot()).toEqual({ projectId: b, version: 0, tasks: [], history: [] })
  f.db.select(a)
  const snapshot = f.snapshot()
  expect(snapshot.tasks).toEqual([
    {
      id: taskId,
      number: 1,
      featureId,
      title: 'Palette',
      description: '',
      category: 'Art & Assets',
      priority: 'Medium',
      status: 'Backlog',
      assignment: null,
      position: 0,
      locked: false,
      dependencies: [],
      hold: null,
      dueDate: null,
      effortMinutes: null,
      tokenEstimate: null,
      subtasks: [
        { text: 'Choose colours', done: true },
        { text: 'Compare', done: false },
      ],
      criteria: [],
      createdAt: now,
      updatedAt: now,
    },
  ])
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
  inspect((db) => {
    for (const table of tables) expect(db.prepare('SELECT 1 FROM ' + table).get()).toBeUndefined()
    expect(db.prepare('PRAGMA foreign_key_check').all()).toEqual([])
  })
  const remaining = open()
  remaining.db.select(b)
  expect(remaining.build()).toEqual(original)
})

function save(featureId: string, fields: Partial<TaskFields> = {}, id: string | null = null) {
  const value: TaskFields = {
    title: 'Paint the sky',
    description: '',
    category: 'Art & Assets',
    priority: 'Medium',
    dueDate: null,
    effortMinutes: null,
    tokenEstimate: null,
    subtasks: [],
    criteria: [],
    ...fields,
  }
  return { type: 'save', id, featureId, value, reason: '' } as const
}

function feature(milestoneId: string | null, id: string | null = null) {
  const value: FeatureInput = {
    milestoneId,
    title: 'Sunset',
    category: 'Art & Assets',
    kind: 'Asset creation',
    status: 'Done',
    description: '',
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
    number: 1,
    featureId: parent.id,
    status: 'Backlog',
    assignment: null,
    dueDate: null,
    effortMinutes: null,
    tokenEstimate: null,
    createdAt: task.updatedAt,
  })
  expect(first.history[0]).toMatchObject({
    taskId: task.id,
    at: task.createdAt,
    actor: 'Local user',
    featureTitle: 'Sunset',
    milestoneTitle: milestone.title,
  })
  expect(first.history[0]!.reason).toBeTruthy()
  f.plan(feature(null, parent.id))
  const update: TaskFields = {
    title: 'Evening sky',
    priority: 'High',
    category: 'World Design',
    description: 'Set the cloud colours.',
    dueDate: '2028-02-29',
    effortMinutes: 45,
    tokenEstimate: 1500,
    subtasks: [
      { text: 'Sketch', done: true },
      { text: 'Texture', done: false },
    ],
    criteria: [{ text: 'Warm highlights', done: false }],
  }
  const next = f.change({ ...save(parent.id, update, task.id), reason: 'Match the new reference.' })
  expect(next.tasks[0]).toEqual({
    ...task,
    ...update,
    updatedAt: next.history[0]!.at,
    status: 'Planning',
  })
  expect(next.history[1]).toEqual(first.history[0])
  expect(next.history[0]).toMatchObject({
    milestoneTitle: null,
    reason: 'Match the new reference.',
  })
  const subtasks = [...update.subtasks].reverse().map((check) => ({ ...check, done: true }))
  const edited = f.change(save(parent.id, { ...update, subtasks, criteria: [] }, task.id))
  expect(edited.tasks[0]).toMatchObject({ status: 'Planning', subtasks, criteria: [] })
  expect(edited.history[0]!.message).toContain('subtasks')
  expect(f.build().features.find((c) => c.id === parent.id)?.status).toBe('Done')
  const more = f.change(save(parent.id))
  expect(more.tasks.map((t) => t.number)).toEqual([1, 2])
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
  expect(() => f.plan(approval)).toThrow(/tasks/i)
  expect(f.snapshot()).toEqual(first)
  const taskId = first.tasks[0]!.id
  f.change({ type: 'transition', id: taskId, to: 'Cancelled', reason: 'Out of scope.' })
  f.plan(approval)
  expect(f.db.tasks(game, { ...edit, version: first.version }).ok).toBe(false)
  expect(() => f.change(edit)).toThrow(/reopen/i)
  expect(() => f.change(save(parent.id))).toThrow(/reopen/i)
  f.plan({ type: 'reopen', id })
  f.change({ type: 'transition', id: taskId, to: 'Backlog', reason: 'Restore the follow-up.' })
  const reopened = f.snapshot()
  inspect((sql) =>
    sql.exec(`CREATE TRIGGER refuse_history BEFORE INSERT ON task_history
    BEGIN SELECT RAISE(ABORT, 'temporary failure'); END;`),
  )
  expect(() => f.change(edit)).toThrow()
  expect(() => f.change(save(parent.id))).toThrow()
  expect(f.snapshot()).toEqual(reopened)
  inspect((sql) => sql.exec('DROP TRIGGER refuse_history'))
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
    save(foreign),
    save(first!.id, { title: 'Moved' }, foreignTask),
    save(second!.id, { title: 'Moved' }, id),
    { ...action, projectId: b },
    ...[
      { title: ' ' },
      { title: 'x'.repeat(121) },
      { category: 'Unknown' },
      { priority: 'Urgent' },
      { effortMinutes: 0 },
      { tokenEstimate: 1.5 },
      { dueDate: '2027-02-29' },
      { status: 'Completed' },
      { criteria: [{ text: 'Test', done: 1 }] },
      { subtasks: [{ text: '', done: true }] },
      { criteria: Array(51).fill({ text: 'X', done: true }) },
    ].map((patch) => ({ ...action, value: { ...action.value, ...patch } })),
  ])
    expect(f.db.tasks(b, { ...bad, version: snapshot.version }).ok).toBe(false)
  expect(f.snapshot()).toEqual(snapshot)
})

async function staffed() {
  const files = library()
  const f = files.open()
  const game = await f.createGame('Night')
  const team = f.write({ type: 'fillDepartments' })
  const owner = team.members.find((m) => m.departmentId)!
  const reviewer = team.members.find((m) => m.employeeId !== owner.employeeId)!
  const value: Assignment = {
    ownerId: owner.employeeId,
    reviewerId: reviewer.employeeId,
    departmentId: owner.departmentId!,
    instructions: 'Check the game brief.',
    skillIds: [],
  }
  const skills = () => f.db.skills(game, read)
  const skill = (action: SkillMutation) =>
    f.db.skills(game, { ...action, revision: skills().revision })
  function assign(id: string, value: Assignment | null, reason = '') {
    return {
      type: 'assign',
      id,
      value,
      reason,
      teamRevision: f.read().revision,
      skillRevision: skills().revision,
    } as const
  }
  return { ...f, ...files, game, value, skills, skill, assign }
}

async function workflow() {
  const f = await staffed()
  const featureId = f.build().features[0]!.id
  const skill = effectiveSkills(f.skills(), f.value.ownerId)[0]!
  const assignment = { ...f.value, skillIds: [skill.skill.id] }
  const add = (title: string, fields: Partial<TaskFields> = {}, parent = featureId) => {
    const task = f.change(save(parent, { title, description: 'Check the build.', ...fields })).tasks.at(-1)!
    f.change(f.assign(task.id, assignment))
    return task.id
  }
  const current = (id: string) => f.snapshot().tasks.find(task => task.id === id)!
  const transition = (id: string, to: TaskStatus, reason = '') =>
    f.change({ type: 'transition', id, to, reason })
  const hold = (id: string, hold: HoldKind | null, reason = '') =>
    f.change({ type: 'hold', id, hold, reason })
  const depend = (id: string, ...dependencies: string[]) =>
    f.change({ type: 'dependencies', id, dependencies, reason: '' })
  const finish = (id: string) => {
    transition(id, 'In progress')
    transition(id, 'Internal review', 'Attached test results.')
    transition(id, 'Awaiting approval', 'Reviewed the test run.')
    return transition(id, 'Completed', 'Accepted the results.')
  }
  return { ...f, add, current, transition, hold, depend, finish, featureId }
}

it('upgrades v14 assignments without changing saved work and restores old and current backups', async () => {
  const f = await workflow()
  f.add('Clouds', { subtasks: [{ text: 'Draw', done: false }] })
  const before = f.snapshot()
  const build = f.build()
  await f.service.close()
  f.inspect(db => db.exec('DROP TABLE task_dependencies; DROP TABLE task_holds; PRAGMA user_version=14'))
  const upgraded = f.open()
  expect(upgraded.snapshot()).toEqual(before)
  expect(upgraded.build()).toEqual(build)
  const backups = readdirSync(f.folder).filter(name => name.startsWith('library.sqlite.before-v15-'))
  expect(backups).toHaveLength(1)
  const copy = join(f.folder, 'v14-copy.sqlite')
  ProjectDatabase.restoreBackup(join(f.folder, backups[0]!), copy)
  f.inspect(db => {
    expect(db.prepare('PRAGMA user_version').get()?.user_version).toBe(14)
    expect(db.prepare("SELECT 1 FROM sqlite_schema WHERE name='task_dependencies'").get()).toBeUndefined()
  }, copy)
  expect(f.open(copy).snapshot()).toEqual(before)
  await upgraded.service.close()
  f.inspect(db => db.exec('ALTER TABLE task_dependencies RENAME COLUMN position TO invalid'))
  expect(() => ProjectDatabase.restoreBackup(f.file, join(f.folder, 'bad.sqlite'))).toThrow()
})

it('upgrades and restores v16 pending reviews without inferring approval from earlier notes', async () => {
  const f = await workflow()
  const submitted = f.add('Water')
  const passed = f.add('Sky')
  for (const id of [submitted, passed]) {
    f.transition(id, 'In progress')
    f.transition(id, 'Internal review', 'Attached captures.')
  }
  f.transition(passed, 'Awaiting approval', 'Compared captures.')
  const before = f.snapshot()
  const legacy = { ...before, history: before.history.map(event => {
    const copy = { ...event }
    delete copy.review
    return copy
  }) }
  await f.service.close()
  f.inspect(db => db.exec('ALTER TABLE task_history DROP COLUMN review; PRAGMA user_version=16'))
  const upgraded = f.open()
  expect(upgraded.snapshot()).toEqual(legacy)
  const backups = readdirSync(f.folder).filter(name => name.startsWith('library.sqlite.before-v17-'))
  expect(backups).toHaveLength(1)
  const copy = join(f.folder, 'v16-copy.sqlite')
  ProjectDatabase.restoreBackup(join(f.folder, backups[0]!), copy)
  f.inspect(db => {
    expect(db.prepare('PRAGMA user_version').get()?.user_version).toBe(16)
    expect(db.prepare("SELECT 1 FROM pragma_table_info('task_history') WHERE name='review'").get()).toBeUndefined()
  }, copy)
  expect(f.open(copy).snapshot()).toEqual(legacy)
  const transition = (id: string, to: TaskStatus, reason: string) =>
    upgraded.change({ type: 'transition', id, to, reason })
  expect(() => transition(submitted, 'Awaiting approval', 'Compared.')).toThrow(/evidence/i)
  expect(() => upgraded.change(move(passed, 'Completed', null, 'Approved.'))).toThrow(/evidence/i)
  expect(upgraded.snapshot()).toEqual(legacy)
  transition(passed, 'In progress', 'Request current evidence.')
  transition(passed, 'Internal review', 'Shared a capture.')
  transition(passed, 'Awaiting approval', 'Compared with the approved palette.')
  const done = transition(passed, 'Completed', 'Meets the brief.')
  expect(done.history[0]?.review?.kind).toBe('Approved')
  expect(done.history.slice(4)).toEqual(legacy.history)
  await upgraded.service.close()
  const current = join(f.folder, 'v17-copy.sqlite')
  ProjectDatabase.restoreBackup(f.file, current)
  expect(f.open(current).snapshot()).toEqual(done)
  f.inspect(db => db.exec("UPDATE task_history SET review='{}' WHERE review IS NOT NULL"))
  expect(() => ProjectDatabase.restoreBackup(f.file, join(f.folder, 'bad.sqlite'))).toThrow(/review/i)
})

it('requires matching review evidence on board moves and rolls back failed sign-off', async () => {
  const f = await workflow()
  const criteria = [{ text: 'Matches the reference', done: true }]
  const id = f.add('Night sky', { priority: 'Critical', criteria })
  const anchor = f.add('Stars', { priority: 'High' })
  const submit = (taskId: string, reason: string) =>
    f.change(move(taskId, 'Internal review', null, reason))
  for (const task of [id, anchor]) f.transition(task, 'In progress')
  expect(() => submit(id, 'Attached captures.')).toThrow(/subtask/i)
  expect(() => submit(anchor, 'Attached captures.')).toThrow(/acceptance/i)
  f.change(save(f.featureId, {
    title: 'Stars', description: 'Inspect the stars.', priority: 'High', criteria,
  }, anchor))
  expect(submit(anchor, 'Attached star map.').history[0]?.review?.policy).toBe('Significant')
  f.change(save(f.featureId, {
    title: 'Night sky', description: 'Check the sky.', priority: 'Critical', criteria,
    subtasks: [{ text: 'Record the night sky', done: true }],
  }, id))
  expect(() => submit(id, '')).toThrow()
  const submitted = submit(id, 'Recorded the scene.').history[0]!
  expect(submitted.review).toMatchObject({ kind: 'Submitted', policy: 'Critical' })
  const reordered = f.change(move(id, 'Internal review', anchor))
  expect(reordered.history[0]).not.toHaveProperty('review')
  const pass = (reason: string) => f.change(move(id, 'Awaiting approval', null, reason))
  expect(() => pass('')).toThrow()
  const replace = (value: unknown) => f.inspect(db => {
    db.prepare('UPDATE task_history SET review=? WHERE task_id=? AND review IS NOT NULL')
      .run(JSON.stringify(value), id)
  })
  for (const field of [
    { reviewerName: 'Different reviewer' }, { ownerName: 'Different owner' },
    { policy: 'Routine' }, { kind: 'Rejected' },
  ]) {
    replace({ ...submitted.review, ...field })
    expect(() => pass('Checked.')).toThrow(/evidence/i)
  }
  replace(submitted.review)
  const passed = pass('Checked the capture.')
  expect(passed.history[0]?.review?.kind).toBe('Review passed')
  const approve = (reason: string) => f.change(move(id, 'Completed', null, reason))
  expect(() => approve('')).toThrow()
  f.inspect(db => db.exec(`CREATE TRIGGER refuse_signoff BEFORE INSERT ON task_history
    WHEN json_extract(NEW.review,'$.kind')='Approved' BEGIN SELECT RAISE(ABORT,'interrupted'); END;`))
  expect(() => approve('Looks good.')).toThrow()
  expect(f.snapshot()).toEqual(passed)
  f.inspect(db => db.exec('DROP TRIGGER refuse_signoff'))
  expect(approve('Looks good.').history[0]).toMatchObject({
    taskId: id, actor: 'Local user', reason: 'Looks good.',
    review: { ...submitted.review, kind: 'Approved' },
  })
  expect(f.current(id).assignment).toBeNull()
})

it('checks holds and reviews on every write, preserves progress and releases terminal assignments with credit', async () => {
  const f = await workflow()
  const fields = {
    title: 'Dawn', description: 'Review the colours.',
    subtasks: [{ text: 'Choose colours', done: false }],
    criteria: [{ text: 'Visible in fog', done: false }],
  }
  const id = f.add(fields.title, fields)
  const assigned = f.current(id).assignment!
  const move = (to: TaskStatus, reason = '') => f.transition(id, to, reason)
  expect(() => move('Completed')).toThrow()
  expect(() => f.hold(id, 'Waiting')).toThrow()
  f.hold(id, 'Waiting', 'Awaiting concept art.')
  expect(() => move('In progress')).toThrow()
  f.hold(id, null)
  move('In progress')
  f.hold(id, 'Blocked', 'Art pack missing.')
  const updated = { ...fields, subtasks: [{ text: 'Choose colours', done: true }] }
  f.change(save(f.featureId, updated, id))
  expect(f.current(id)).toMatchObject({
    status: 'In progress', hold: { kind: 'Blocked', reason: 'Art pack missing.' }, assignment: assigned,
  })
  expect(() => f.change(f.assign(id, null, 'Skip stop.'))).toThrow()
  expect(() => move('Assigned')).toThrow()
  move('Assigned', 'Pause until art arrives.')
  expect(() => move('In progress')).toThrow()
  f.hold(id, null)
  move('In progress')
  expect(() => move('Internal review', 'Compared fog colours.')).toThrow()
  f.change(save(f.featureId, { ...updated, criteria: [{ text: 'Visible in fog', done: true }] }, id))
  move('Internal review', 'Compared fog colours.')
  for (const stage of ['Internal review', 'Awaiting approval'] as const) {
    const before = f.snapshot()
    expect(f.current(id).status).toBe(stage)
    expect(() => f.change(save(f.featureId, fields, id))).toThrow()
    expect(() => f.change(f.assign(id, null, 'Skip review.'))).toThrow()
    expect(() => move('In progress')).toThrow()
    expect(f.snapshot()).toEqual(before)
    move('In progress', 'Change the colour balance.')
    move('Internal review', 'Balanced warm and cool colours.')
    move('Awaiting approval', 'Checked against the reference.')
  }
  const completed = move('Completed', 'Approved for the next build.')
  expect(completed.history.flatMap(event => event.review ? [event.review.kind] : [])).toEqual([
    'Approved', 'Review passed', 'Submitted', 'Rejected',
    'Review passed', 'Submitted', 'Changes requested', 'Submitted',
  ])
  expect(completed.history[0]).toMatchObject({
    actor: 'Local user',
    reason: 'Approved for the next build.',
    review: { policy: 'Routine', ownerName: assigned.ownerName, reviewerName: assigned.reviewerName },
  })
  expect(f.current(id)).toMatchObject({ status: 'Completed', assignment: null, hold: null })
  const message = completed.history[0]!.message
  expect(message).toContain(assigned.ownerName)
  expect(message).toContain(assigned.reviewerName)
  expect(message).toContain(assigned.skills[0]!.name + ' v' + assigned.skills[0]!.version)
  expect(() => move('Planning')).toThrow()
  expect(() => f.change(save(f.featureId, fields, id))).toThrow()
  expect(() => f.change(f.assign(id, f.value))).toThrow()
  expect(() => f.hold(id, 'Blocked', 'Too late')).toThrow()
  expect(f.snapshot()).toEqual(completed)
  f.inspect(db => expect(db.prepare('SELECT 1 FROM task_skills').get()).toBeUndefined())
  move('Planning', 'Check after the weather change.')
  expect(f.current(id).assignment).toBeNull()
  expect(() => move('In progress')).toThrow()
  f.write({ type: 'remove', employeeId: assigned.ownerId })
  expect(f.snapshot().history[1]).toEqual(completed.history[0])
})

it('keeps parallel tasks independent and records one downstream risk per affected task without changing their state', async () => {
  const f = await workflow()
  const root = f.add('Foundation')
  const left = f.add('Left branch')
  const right = f.add('Right branch')
  const end = f.add('Assembly')
  const parallel = f.add('Separate task')
  f.depend(left, root)
  f.depend(right, root)
  f.depend(end, right, left)
  expect(() => f.transition(end, 'In progress')).toThrow()
  expect(() => f.transition(left, 'In progress')).toThrow()
  f.transition(parallel, 'In progress')
  f.finish(root)
  f.finish(left)
  f.finish(right)
  f.finish(end)
  const before = f.snapshot()
  const after = f.transition(root, 'Planning', 'Revisit the foundation.')
  const events = after.history.slice(0, after.history.length - before.history.length)
  expect(events).toHaveLength(4)
  expect(events[0]!.taskId).toBe(root)
  expect(events.slice(1).map(event => event.taskId).sort()).toEqual([left, right, end].sort())
  expect(events.slice(1).every(event => event.message.includes('risk'))).toBe(true)
  expect(after.tasks.slice(1)).toEqual(before.tasks.slice(1).map(t => ({
    ...t, position: t.status === 'Completed' ? t.position - 1 : t.position,
  })))
  expect(f.current(parallel).status).toBe('In progress')
  expect(f.current(end).dependencies).toEqual([right, left])
  await f.service.close()
  const copy = join(f.folder, 'workflow-backup.sqlite')
  ProjectDatabase.restoreBackup(f.file, copy)
  expect(f.open(copy).snapshot()).toEqual(after)
  expect(f.open().snapshot()).toEqual(after)
})

it('rejects cycles, duplicates, foreign dependencies and stale commands and rolls back a failed terminal event', async () => {
  const f = await workflow()
  const a = f.add('A')
  const b = f.add('B')
  const c = f.add('C')
  await f.createGame('Elsewhere')
  const foreign = f.change(save(f.build().features[0]!.id)).tasks[0]!.id
  f.db.select(f.game)
  f.depend(a, b)
  const before = f.depend(b, c)
  for (const ids of [[a], [c], [foreign], [randomUUID()], [b, b]])
    expect(() => f.depend(c, ...ids)).toThrow()
  for (const action of [
    { type: 'transition', id: c, to: 'In progress', reason: '' },
    { type: 'hold', id: c, hold: 'Waiting', reason: 'Wait.' },
    { type: 'dependencies', id: b, dependencies: [], reason: '' },
  ]) {
    expect(f.db.tasks(f.game, { ...action, version: before.version - 1 }).ok).toBe(false)
    expect(f.db.tasks(f.game, { ...action, id: foreign, version: before.version }).ok).toBe(false)
  }
  f.inspect(db => {
    const insert = db.prepare('INSERT INTO task_dependencies VALUES(?,?,?,0)')
    for (const id of [c, foreign, a]) expect(() => insert.run(f.game, c, id)).toThrow()
  })
  expect(f.snapshot()).toEqual(before)
  f.hold(c, 'Waiting', 'Missing review notes.')
  expect(() => f.transition(c, 'Cancelled')).toThrow()
  const waiting = f.snapshot()
  f.inspect(db => db.exec(`CREATE TRIGGER refuse_terminal BEFORE INSERT ON task_history
    WHEN NEW.message LIKE '%to Cancelled%' BEGIN SELECT RAISE(ABORT,'interrupted'); END;`))
  expect(() => f.transition(c, 'Cancelled', 'Changed scope.')).toThrow()
  expect(f.snapshot()).toEqual(waiting)
  f.inspect(db => db.exec('DROP TRIGGER refuse_terminal'))
  const credit = f.current(c).assignment!
  const cancelled = f.transition(c, 'Cancelled', 'Changed scope.')
  expect(cancelled.history[0]!.message).toContain(credit.reviewerName)
  expect(f.current(c)).toMatchObject({ status: 'Cancelled', assignment: null, hold: null })
  expect(() => f.transition(b, 'In progress')).toThrow()
  f.transition(c, 'Planning', 'Back in scope.')
  f.depend(b)
  f.transition(b, 'In progress')
  f.depend(b, c)
  expect(f.snapshot().history[1]).toMatchObject({ taskId: a, message: expect.stringContaining('risk') })
  expect(() => f.transition(b, 'Internal review', 'Checked the route.')).toThrow()
  f.hold(b, 'Blocked', 'Check the route.')
  const preview = manageLibrary(f.file, ['projects', f.game])
  expect(preview).toContain('task_dependencies: 2 -> 0')
  expect(preview).toContain('task_holds: 1 -> 0')
  f.db.remove(f.game)
  f.inspect(db => {
    for (const table of ['task_holds', 'task_dependencies'])
      expect(db.prepare('SELECT 1 FROM ' + table).get()).toBeUndefined()
    expect(db.prepare('PRAGMA foreign_key_check').all()).toEqual([])
  })
})

it('checks current feature scope without rewriting follow-up work, history or other games', async () => {
  const f = await workflow()
  const source = f.build().milestones[1]!
  const target = f.build().milestones[2]!
  const parent = f.plan(feature(source.id)).features.at(-1)!
  f.plan(feature(source.id))
  const id = f.add('Check horizon', {}, parent.id)
  const approve = (id: string) => f.plan({ type: 'approve', id })
  const history = f.snapshot().history
  expect(() => approve(source.id)).toThrow(/tasks/i)
  const done = feature(target.id, parent.id)
  f.plan(done)
  expect(f.current(id).featureId).toBe(parent.id)
  expect(f.snapshot().history).toEqual(history)
  expect(history[0]!.milestoneTitle).toBe(source.title)
  expect(approve(source.id).milestones[1]!.approvedAt).toBeTruthy()
  expect(() => approve(target.id)).toThrow(/tasks/i)
  f.plan({ ...done, value: { ...done.value, status: 'In review' } })
  f.hold(id, 'Blocked', 'Check reference files.')
  const build = f.build()
  const tasks = f.snapshot()
  expect(() => f.plan(done)).toThrow(/tasks/i)
  expect(f.build()).toEqual(build)
  expect(f.snapshot()).toEqual(tasks)

  // Unrelated active work and a different game's identically named feature
  // must not participate in this game's completion or approval.
  const unrelated = f.plan(feature(null)).features.at(-1)!
  f.change(save(unrelated.id))
  await f.createGame('Other')
  const elsewhere = f.plan(feature(f.build().milestones[2]!.id)).features.at(-1)!
  const foreign = f.change(save(elsewhere.id))
  f.db.select(f.game)
  f.transition(id, 'Cancelled', 'Dropped the horizon comparison.')
  const closed = f.snapshot()
  f.plan(done)
  const approved = approve(target.id)
  expect(approved.milestones[2]!.approvedAt).toBeTruthy()
  expect(f.snapshot().history).toEqual(closed.history)
  f.db.select(foreign.projectId)
  expect(f.snapshot()).toEqual(foreign)
})

it('blocks new Done and approval decisions after a transitive prerequisite reopens, retaining prior sign-off', async () => {
  const f = await workflow()
  const stage = f.build().milestones[1]!
  const target = f.plan(feature(stage.id)).features.at(-1)!
  const independent = f.plan(feature(null)).features.at(-1)!
  const first = f.add('Input asset', {}, independent.id)
  const middle = f.add('Integrate asset')
  const last = f.add('Test result', {}, target.id)
  f.depend(middle, first)
  f.depend(last, middle)
  f.finish(first)
  f.finish(middle)
  f.transition(last, 'In progress')
  f.transition(last, 'Internal review', 'Rendered with the integrated asset.')
  f.transition(last, 'Awaiting approval', 'Compared against the source asset.')
  const approval = { type: 'approve', id: stage.id } as const
  expect(() => f.plan(approval)).toThrow(/tasks/i)
  f.transition(last, 'Completed', 'Approved the integration.')
  const approvedAt = f.plan(approval).milestones[1]!.approvedAt
  expect(approvedAt).toBeTruthy()
  f.transition(first, 'Planning', 'Update source mesh.')
  expect(f.build().milestones[1]!.approvedAt).toBe(approvedAt)
  expect(f.current(last)).toMatchObject({ status: 'Completed', locked: true })
  f.plan({ type: 'reopen', id: stage.id })
  const open = f.snapshot()
  expect(() => f.plan(approval)).toThrow(/prerequisites/i)
  expect(f.snapshot()).toEqual(open)
  const done = feature(stage.id, target.id)
  f.plan({ ...done, value: { ...done.value, status: 'In review' } })
  expect(() => f.plan(done)).toThrow(/prerequisites/i)
  f.transition(first, 'Cancelled', 'Requires replacement.')
  expect(() => f.plan(done)).toThrow(/prerequisites/i)
  f.transition(first, 'Planning', 'Restored the asset.')
  f.change(f.assign(first, f.value))
  f.finish(first)
  expect(f.build().features.find(t => t.id === target.id)!.status).toBe('In review')
  f.plan(done)
  expect(f.build().milestones[1]!.approvedAt).toBeNull()
  expect(f.plan(approval).milestones[1]!.approvedAt).toBeTruthy()
})

it('blocks workflow writes under approved milestones and allows them after reopening', async () => {
  const f = await workflow()
  const milestone = f.build().milestones[1]!
  const parent = f.plan(feature(milestone.id)).features.at(-1)!
  const id = f.add('Review', {}, parent.id)
  const other = f.add('Prerequisite')
  f.finish(id)
  f.plan({ type: 'approve', id: milestone.id })
  const locked = f.snapshot()
  expect(locked.tasks.find((t) => t.id === id)?.locked).toBe(true)
  expect(locked.tasks.find((t) => t.id === other)?.locked).toBe(false)
  expect(() => f.hold(id, 'Waiting', 'Not yet')).toThrow(/reopen/i)
  expect(() => f.transition(id, 'In progress')).toThrow(/reopen/i)
  expect(() => f.depend(id, other)).toThrow(/reopen/i)
  expect(f.snapshot()).toEqual(locked)
  f.plan({ type: 'reopen', id: milestone.id })
  f.transition(id, 'Planning', 'Add another review.')
  f.change(f.assign(id, f.value))
  f.transition(id, 'In progress')
  expect(f.current(id).status).toBe('In progress')
})

function move(id: string, to: TaskStatus, beforeId: string | null = null, reason = '') {
  return { type: 'move', id, to, beforeId, reason } as const
}

it('backfills v15 lanes by permanent task number and restores the pre-migration snapshot', async () => {
  const f = await workflow()
  const a = f.add('First')
  const b = f.add('Second')
  const c = f.add('Third')
  f.transition(b, 'In progress')
  f.depend(c, a)
  f.hold(a, 'Waiting', 'Waiting for input.')
  const before = f.snapshot()
  await f.service.close()
  f.inspect(db => db.exec(`
    DROP TRIGGER task_order_insert;
    DROP TRIGGER task_order_transfer;
    DROP INDEX task_lane;
    ALTER TABLE tasks DROP COLUMN position;
    PRAGMA user_version=15;
  `))
  const upgraded = f.open()
  expect(upgraded.snapshot()).toEqual(before)
  expect(upgraded.snapshot().tasks.map(t => t.position)).toEqual([0, 0, 1])
  const backups = readdirSync(f.folder).filter(name => name.startsWith('library.sqlite.before-v16-'))
  expect(backups).toHaveLength(1)
  const copy = join(f.folder, 'restore-order.sqlite')
  ProjectDatabase.restoreBackup(join(f.folder, backups[0]!), copy)
  f.inspect(db => expect(db.prepare('PRAGMA user_version').get()?.user_version).toBe(15), copy)
  expect(f.open(copy).snapshot()).toEqual(before)
})

it('persists board order independently of task numbers and appends ordinary editor and assignment moves', async () => {
  const f = await workflow()
  const a = f.add('A')
  const b = f.add('B')
  const c = f.add('C')
  const lane = (status: TaskStatus) => f.snapshot().tasks.filter(t => t.status === status)
    .sort((x, y) => x.position - y.position).map(t => t.id)
  const initial = f.snapshot()
  const reordered = f.change(move(c, 'Assigned', a))
  expect(reordered.version).toBe(initial.version + 1)
  expect(reordered.history).toHaveLength(initial.history.length + 1)
  expect(lane('Assigned')).toEqual([c, a, b])
  expect(() => f.change(move(c, 'Assigned', a))).toThrow()
  f.change(move(c, 'Assigned', b))
  expect(lane('Assigned')).toEqual([a, c, b])
  f.change(move(a, 'Assigned'))
  expect(lane('Assigned')).toEqual([c, b, a])
  f.transition(c, 'In progress')
  f.change(move(a, 'In progress', c))
  expect(lane('In progress')).toEqual([a, c])
  expect(f.current(b).position).toBe(0)
  f.change(move(c, 'Assigned', b, 'Pause for review.'))
  expect(lane('Assigned')).toEqual([c, b])
  f.change(f.assign(c, null, 'Replan.'))
  f.change(f.assign(c, f.value))
  expect(lane('Assigned')).toEqual([b, c])
  const d = f.change(save(f.featureId)).tasks.at(-1)!.id
  const e = f.change(save(f.featureId, { description: 'A plan.' })).tasks.at(-1)!.id
  f.change(save(f.featureId, { description: 'Ready.' }, d))
  expect(lane('Planning')).toEqual([e, d])
  f.transition(a, 'Cancelled', 'Changed scope.')
  f.transition(c, 'Cancelled', 'Changed scope.')
  const saved = f.change(move(c, 'Cancelled', a))
  expect(lane('Cancelled')).toEqual([c, a])
  expect(saved.tasks.map(t => t.number)).toEqual([1, 2, 3, 4, 5])
  await f.service.close()
  expect(f.open().snapshot()).toEqual(saved)
})

it('enforces workflow rules, validates anchors and rolls back transitions and order together', async () => {
  const f = await workflow()
  const a = f.add('A')
  const b = f.add('B')
  const c = f.add('C')
  f.transition(c, 'In progress')
  await f.createGame('Other')
  const foreign = f.change(save(f.build().features[0]!.id)).tasks[0]!.id
  f.db.select(f.game)
  const before = f.snapshot()
  for (const action of [
    move(a, 'Assigned', a), move(a, 'Assigned', foreign), move(a, 'In progress', b),
    move(a, 'Completed'), move(foreign, 'Assigned', b), move(c, 'Assigned', a),
    move(b, 'Assigned', randomUUID()), move(c, 'Cancelled'),
  ]) expect(() => f.change(action)).toThrow()
  expect(f.db.tasks(f.game, { ...move(b, 'Assigned', a), version: before.version - 1 }).ok).toBe(false)
  expect(f.snapshot()).toEqual(before)
  f.depend(a, b)
  expect(() => f.change(move(a, 'In progress', c))).toThrow()
  f.hold(b, 'Waiting', 'External review.')
  expect(() => f.change(move(b, 'In progress', c))).toThrow()
  f.hold(b, null)
  const released = f.snapshot()
  f.inspect(db => db.exec(`CREATE TRIGGER refuse_move BEFORE INSERT ON task_history
    BEGIN SELECT RAISE(ABORT, 'interrupted'); END;`))
  expect(() => f.change(move(b, 'In progress', c))).toThrow()
  expect(f.snapshot()).toEqual(released)
})

it('allows an approved task as a destination anchor while protecting it from direct moves', async () => {
  const f = await workflow()
  const milestone = f.build().milestones[1]!
  const parent = f.plan(feature(milestone.id)).features.at(-1)!
  const locked = f.add('Locked', {}, parent.id)
  const other = f.add('Other')
  f.finish(locked)
  f.finish(other)
  f.plan({ type: 'approve', id: milestone.id })
  expect(() => f.change(move(locked, 'Completed'))).toThrow(/reopen/i)
  expect(() => f.change(move(locked, 'Planning', null, 'Recheck.'))).toThrow(/reopen/i)
  f.change(move(other, 'Completed', locked))
  expect(f.current(other).position).toBe(0)
  expect(f.current(locked).position).toBe(1)
})

it('pins effective skill versions, preserves prior credits and restores assignment snapshots with the game', async () => {
  const f = await staffed()
  const { value } = f
  const featureId = f.build().features[0]!.id
  const fields = { description: 'Paint a cloudy evening.' }
  const id = f.change(save(featureId, fields)).tasks[0]!.id
  const draft = {
    name: 'sky-check',
    description: 'Review the sky.',
    discipline: 'Art',
    instructions: 'Check the clouds.',
    tools: [],
    files: [],
  }
  f.skill({ type: 'save', draft, skillId: null })
  const skillId = f.skills().skills.find((s) => s.versions[0]!.name === draft.name)!.id
  expect(() => f.change(f.assign(id, { ...value, skillIds: [skillId] }))).toThrow()
  f.skill({ type: 'assign', skillId, employeeId: value.ownerId, assigned: true })
  const core = effectiveSkills(f.skills(), value.ownerId).find((entry) => entry.source === 'Core')!
  const selected = { ...value, skillIds: [skillId, core.skill.id] }
  const stale = f.assign(id, selected)
  const second = { ...draft, instructions: 'Check clouds and visibility.' }
  f.skill({ type: 'save', draft: second, skillId })
  expect(() => f.change(stale)).toThrow()
  const team = f.read()
  const assigned = f.change(f.assign(id, selected))
  expect(f.read()).toEqual(team)
  expect(assigned.tasks[0]).toMatchObject({
    status: 'Assigned',
    assignment: {
      ...selected,
      skills: [
        { id: skillId, name: draft.name, version: 2 },
        { id: core.skill.id, name: core.version.name, version: core.version.version },
      ],
    },
  })
  const snapshot = assigned.tasks[0]!.assignment!
  expect(assigned.history[0]!.message).toContain(snapshot.ownerName)
  expect(assigned.history[0]!.message).toContain(snapshot.reviewerName)
  expect(assigned.history[0]!.message).toContain('sky-check v2')
  f.skill({ type: 'save', draft: { ...draft, instructions: 'Check contrast.' }, skillId })
  expect(f.snapshot()).toEqual(assigned)
  const edited = f.change(save(featureId, { ...fields, priority: 'High' }, id))
  expect(edited.tasks[0]).toMatchObject({ status: 'Assigned', assignment: snapshot })
  expect(() => f.change(save(featureId, {}, id))).toThrow()
  const reviewerId = team.members.find(
    (m) => m.employeeId !== value.ownerId && m.employeeId !== value.reviewerId,
  )!.employeeId
  const replacement = { ...selected, reviewerId }
  expect(() => f.change(f.assign(id, replacement))).toThrow()
  expect(() => f.change(f.assign(id, null))).toThrow()
  const changed = f.change(f.assign(id, replacement, 'Use another reviewer.'))
  expect(changed.tasks[0]!.assignment!.skills[0]!.version).toBe(3)
  expect(changed.history[0]!.message).toContain(snapshot.reviewerName)
  expect(changed.history[0]!.message).toContain('sky-check v2')
  expect(changed.history[0]!.message).toContain('sky-check v3')
  expect(changed.history.at(-2)).toEqual(assigned.history[0])
  await f.service.close()
  const reopened = f.open()
  expect(reopened.snapshot()).toEqual(changed)
  const back = reopened.change({
    type: 'assign',
    id,
    value: null,
    reason: 'Revise the plan.',
    teamRevision: reopened.read().revision,
    skillRevision: reopened.db.skills(f.game, read).revision,
  })
  expect(back.tasks[0]).toMatchObject({ assignment: null, status: 'Planning' })
  expect(back.history[0]!.reason).toBe('Revise the plan.')
  expect(back.history[1]).toEqual(changed.history[0])
})

it('rejects missing briefs, invalid assignments and stale teams, and blocks unassignment until reopened', async () => {
  const f = await staffed()
  const { value } = f
  const milestoneId = f.build().milestones[1]!.id
  const parent = f.plan(feature(milestoneId)).features.at(-1)!
  const id = f.change(save(parent.id)).tasks[0]!.id
  expect(() => f.change(f.assign(id, value))).toThrow()
  f.change(save(parent.id, { description: 'Set the colours.' }, id))
  const stale = f.assign(id, value)
  const directory = f.write({ type: 'create', join: false, profile })
  const nonMember = directory.employees.find(
    (e) => !directory.members.some((m) => m.employeeId === e.id),
  )!
  expect(() => f.change(stale)).toThrow()
  const others = directory.departments.find((d) => d.id !== value.departmentId)!
  const before = f.snapshot()
  for (const invalid of [
    { reviewerId: value.ownerId },
    { reviewerId: nonMember.id },
    { ownerId: nonMember.id },
    { departmentId: others.id },
    { ownerId: randomUUID() },
    { reviewerId: randomUUID() },
    { skillIds: ['unknown'] },
  ])
    expect(() => f.change(f.assign(id, { ...value, ...invalid }))).toThrow()
  expect(f.snapshot()).toEqual(before)
  f.write({ type: 'recruit', employeeId: nonMember.id })
  f.change(f.assign(id, { ...value, reviewerId: nonMember.id }))
  // An earlier release allowed approval while work was assigned. Preserve
  // those decisions and require explicit reopening before any task change.
  expect(() => f.plan({ type: 'approve', id: milestoneId })).toThrow(/tasks/i)
  f.inspect(db => db.prepare('UPDATE build_milestones SET approved_at=? WHERE project_id=? AND id=?')
    .run(new Date().toISOString(), f.game, milestoneId))
  const unassign = f.assign(id, null, 'Review the design.')
  expect(() => f.change(unassign)).toThrow(/reopen/i)
  f.plan({ type: 'reopen', id: milestoneId })
  expect(f.change(unassign).tasks[0]!.assignment).toBeNull()
  f.change(f.assign(id, value))
  f.db.remove(f.game)
  f.inspect((sql) => {
    for (const table of tables) expect(sql.prepare('SELECT 1 FROM ' + table).get()).toBeUndefined()
    expect(sql.prepare('PRAGMA foreign_key_check').all()).toEqual([])
  })
})

it('rejects a foreign task, forged roles and duplicate skill references, then rolls back a failed reassignment', async () => {
  const f = await staffed()
  const { game, value } = f
  await f.createGame('Unrelated')
  const foreign = f.change(save(f.build().features[0]!.id, { description: 'Another game.' }))
    .tasks[0]!
  f.db.select(game)
  const id = f.change(save(f.build().features[0]!.id, { description: 'Review the art.' })).tasks[0]!
    .id
  const key = effectiveSkills(f.skills(), value.ownerId)[0]!.skill.id
  const assign = f.assign(id, { ...value, skillIds: [key] })
  const before = f.snapshot()
  for (const patch of [
    { id: foreign.id },
    { teamRevision: assign.teamRevision - 1 },
    { value: { ...value, ownerName: 'Other' } },
    { value: { ...value, skillIds: [key, key] } },
    { value: { ...value, instructions: 'a'.repeat(4001) } },
  ])
    expect(f.db.tasks(game, { ...assign, ...patch, version: before.version }).ok).toBe(false)
  expect(f.snapshot()).toEqual(before)
  const assigned = f.change(assign)
  expect(() => f.change({ ...assign, reason: 'No changes' })).toThrow()
  f.inspect((db) =>
    db.exec(`CREATE TRIGGER refuse_event BEFORE INSERT ON task_history
    BEGIN SELECT RAISE(ABORT, 'temporary failure'); END;`),
  )
  expect(() =>
    f.change(f.assign(id, { ...value, instructions: 'Recheck' }, 'Revised plan.')),
  ).toThrow()
  expect(f.snapshot()).toEqual(assigned)
  f.inspect((db) => {
    expect(db.prepare('SELECT skill_id FROM task_skills').all()).toEqual([{ skill_id: key }])
    expect(db.prepare('PRAGMA foreign_key_check').all()).toEqual([])
  })
})

it('keeps ownership, reviewer membership and skill references intact through staffing changes and cleanup', async () => {
  const f = await staffed()
  const { ownerId, reviewerId, departmentId } = f.value
  const task = f.change(save(f.build().features[0]!.id, { description: 'Test the controls.' }))
    .tasks[0]!
  const skillId = f.skills().skills.find((s) => !s.archived)!.id
  f.skill({
    type: 'override',
    skillId,
    employeeId: ownerId,
    instructions: 'Use the selected game only.',
  })
  const assignment = { ...f.value, skillIds: [skillId] }
  const before = f.snapshot()
  for (const patch of [
    { skillIds: [skillId, skillId] },
    { instructions: 'x'.repeat(4001) },
    { ownerName: 'Forged' },
    { skillIds: Array(21).fill(skillId) },
  ])
    expect(() => f.change(f.assign(task.id, { ...assignment, ...patch }))).toThrow()
  expect(f.snapshot()).toEqual(before)
  const assigned = f.change(f.assign(task.id, assignment))
  const owner = f.read().members.find((m) => m.employeeId === ownerId)!
  expect(() =>
    f.write({
      type: 'assign',
      employeeId: ownerId,
      managerId: null,
      departmentId: null,
      role: owner.role,
      allocation: owner.allocation,
    }),
  ).toThrow(/owned tasks/i)
  for (const employeeId of [ownerId, reviewerId]) {
    expect(() => f.write({ type: 'remove', employeeId })).toThrow(/tasks and reviews/i)
    expect(() => f.write({ type: 'archive', employeeId })).toThrow(/tasks and reviews/i)
  }
  const another = await f.createGame('Harbour')
  f.write({ type: 'fillDepartments' })
  const otherTeam = f.read()
  expect(() => f.write({ type: 'archive', employeeId: reviewerId })).toThrow(/across all games/i)
  expect(f.read()).toEqual(otherTeam)
  f.db.select(f.game)
  expect(f.snapshot()).toEqual(assigned)
  for (const args of [
    ['team', f.game],
    ['departments', 'all'],
    ['department', departmentId],
    ['employees', reviewerId],
    ['employees', 'all'],
    ['skills', skillId],
    ['skills', 'all'],
  ])
    expect(() => manageLibrary(f.file, args)).toThrow(/task/i)
  expect(manageLibrary(f.file, ['team', another])).toMatch(/Preview only/i)
  f.change(f.assign(task.id, null, 'Replan before transferring staff.'))
  f.write({ type: 'remove', employeeId: ownerId })
  f.write({ type: 'archive', employeeId: reviewerId })
  expect(f.snapshot().history[1]).toEqual(assigned.history[0])
  expect(manageLibrary(f.file, ['skills', skillId])).toMatch(/Preview only/i)
})
