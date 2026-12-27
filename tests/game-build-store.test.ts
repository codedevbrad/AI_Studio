import { mkdtempSync, readdirSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { expect, it, onTestFinished } from 'vitest'
import { ProjectDatabase } from '../src/main/projects/database'
import type { BuildChange, BuildReply, FeatureInput, RevisionInput } from '../src/shared/game-build'
import { fixture, profile } from './team-fixture'

const tables = [
  'build_revision_paths',
  'build_revisions',
  'build_links',
  'build_features',
  'build_milestones',
  'build_state',
]
const read = { type: 'read' } as const

function checked(reply: BuildReply) {
  if (!reply.ok) throw new Error(reply.error)
  return reply.build
}

function sessions() {
  const folder = mkdtempSync(join(tmpdir(), 'studio-build-'))
  const file = join(folder, 'library.sqlite')
  const instances: ReturnType<typeof fixture>[] = []
  onTestFinished(async () => {
    for (const f of instances) await f.service.close()
    rmSync(folder, { recursive: true, force: true, maxRetries: 3 })
  })
  function open(path = file) {
    const f = fixture(path)
    instances.push(f)
    const snapshot = () => checked(f.db.gameBuild(f.db.active()!, read))
    const change = (action: BuildChange) =>
      checked(f.db.gameBuild(f.db.active()!, { ...action, version: snapshot().version }))
    return { ...f, snapshot, change }
  }
  function inspect(fn: (db: DatabaseSync) => void, path = file) {
    const db = new DatabaseSync(path)
    try {
      fn(db)
    } finally {
      db.close()
    }
  }
  function downgrade() {
    inspect((sql) =>
      sql.exec(tables.map((t) => 'DROP TABLE ' + t + ';').join(' ') + ' PRAGMA user_version=11'),
    )
  }
  return { open, inspect, downgrade, folder, file }
}

function milestone(title: string, id: string | null = null) {
  return { type: 'milestone', id, value: { title, description: '' } } as const
}

function card(title: string, milestoneId: string | null, id: string | null = null) {
  const value: FeatureInput = {
    title,
    description: '',
    milestoneId,
    category: 'Programming',
    kind: 'Major feature',
    status: 'Planned',
  }
  return { type: 'feature', id, value } as const
}

function report(featureId: string, extra: Partial<RevisionInput> = {}) {
  const value: RevisionInput = {
    featureId,
    title: 'Change input',
    kind: 'Fix',
    independent: false,
    reason: 'Avoid repeating the action.',
    verification: '',
    employeeId: null,
    commit: null,
    paths: [],
    ...extra,
  }
  return { type: 'revision', value } as const
}

it('backs up v11, seeds plans once on first valid read and restores the edited cards after restart', async () => {
  const { open, folder, inspect, downgrade } = sessions()
  const old = open()
  const game = await old.createGame('Harbour')
  const original = old.db.get(game)
  await old.service.close()
  downgrade()
  const f = open()
  expect(f.db.get(game)).toEqual(original)
  const backups = () =>
    readdirSync(folder).filter((x) => x.startsWith('library.sqlite.before-v12-'))
  expect(backups()).toHaveLength(1)
  inspect(
    (sql) => {
      expect(sql.prepare('PRAGMA user_version').get()?.user_version).toBe(11)
      expect(
        sql.prepare("SELECT name FROM sqlite_schema WHERE name='build_state'").get(),
      ).toBeUndefined()
    },
    join(folder, backups()[0]!),
  )
  expect(f.db.gameBuild(game, { type: 'read', version: 0 }).ok).toBe(false)
  expect(f.db.gameBuild(game, { ...milestone('Unopened'), version: 0 }).ok).toBe(false)
  inspect((sql) => expect(sql.prepare('SELECT 1 FROM build_state').get()).toBeUndefined())
  const initial = f.snapshot()
  expect(initial).toMatchObject({
    projectId: game,
    version: 0,
    revisions: [],
    links: [],
    milestones: [{ foundation: true, title: 'Concept & Planning' }],
    features: [
      { foundation: 'art', title: 'Game Art Direction', category: 'Art & Assets' },
      { foundation: 'gameplay', title: 'Core Gameplay Ideas', category: 'Gameplay' },
    ],
  })
  expect(f.snapshot()).toEqual(initial)
  const planning = initial.milestones[0]!
  f.change({
    type: 'milestone',
    id: planning.id,
    value: { title: planning.title, description: 'Check the brief.' },
  })
  const { id, title, category, kind, milestoneId } = initial.features[0]!
  const edited = f.change({
    type: 'feature',
    id,
    value: {
      title,
      category,
      kind,
      milestoneId,
      status: 'In review',
      description: 'Foggy harbour',
    },
  })
  expect(edited.features[0]).toMatchObject({
    id,
    status: 'In review',
    description: 'Foggy harbour',
  })
  expect(edited.milestones[0]?.description).toBe('Check the brief.')
  const backup = join(folder, 'after.sqlite'),
    restored = join(folder, 'restored.sqlite')
  f.db.backup(backup)
  await f.service.close()
  expect(open().snapshot()).toEqual(edited)
  expect(backups()).toHaveLength(1)
  ProjectDatabase.restoreBackup(backup, restored)
  expect(open(restored).snapshot()).toEqual(edited)
})

it('rolls back an incompatible migration and a partially seeded build without replacing the original state', async () => {
  const { open, inspect, downgrade, file } = sessions()
  const original = open()
  const game = await original.createGame('Rain')
  await original.service.close()
  downgrade()
  inspect((sql) => sql.exec('CREATE TABLE build_links(unrelated TEXT)'))
  expect(() => new ProjectDatabase(file)).toThrow()
  inspect((sql) => {
    expect(sql.prepare('PRAGMA user_version').get()?.user_version).toBe(11)
    expect(
      sql.prepare("SELECT 1 FROM sqlite_schema WHERE name='build_state'").get(),
    ).toBeUndefined()
    sql.exec('ALTER TABLE build_links RENAME TO unrelated')
  })
  const f = open()
  inspect((sql) =>
    sql.exec(`CREATE TRIGGER stop_seed BEFORE INSERT ON build_features
    WHEN NEW.foundation='gameplay' BEGIN SELECT RAISE(ABORT,'temporary failure'); END;`),
  )
  expect(f.db.gameBuild(game, read)).toMatchObject({ ok: false })
  inspect((sql) => {
    for (const table of tables) expect(sql.prepare('SELECT 1 FROM ' + table).get()).toBeUndefined()
    sql.exec('DROP TRIGGER stop_seed')
  })
  expect(f.snapshot().features).toHaveLength(2)
})

it('reports invalid restored categories instead of breaking the overview', async () => {
  const { open, inspect } = sessions()
  const f = open()
  const game = await f.createGame('Damaged')
  f.snapshot()
  inspect((sql) => sql.exec("UPDATE build_features SET category='Invalid'"))
  expect(f.db.gameBuild(game, read)).toMatchObject({ ok: false })
})

it('orders milestones and siblings, preserves card IDs on transfer and protects the pinned slots', async () => {
  const f = sessions().open()
  const game = await f.createGame('Rain')
  const initial = f.snapshot()
  const planning = initial.milestones[0]!.id
  const art = initial.features[0]!
  const first = f.change(milestone('Prototype')).milestones.at(-1)!.id
  const second = f.change(milestone('Release')).milestones.at(-1)!.id
  const order = f.change({ type: 'move', target: 'milestone', id: second, direction: -1 })
  expect(order.milestones.map((m) => m.id)).toEqual([planning, second, first])
  const a = f.change(card('Jump', first)).features.at(-1)!.id
  const b = f.change(card('Run', first)).features.at(-1)!.id
  const c = f.change(card('Save', null)).features.at(-1)!.id
  const reordered = f.change({ type: 'move', target: 'feature', id: a, direction: 1 })
  expect(reordered.features.slice(2).map((v) => v.id)).toEqual([b, a, c])
  expect(f.change(report(c)).revisions[0]).toMatchObject({
    independent: true,
    milestoneTitle: null,
  })
  const moved = f.change(card('Leap', null, a))
  expect(moved.features.slice(2).map((v) => v.id)).toEqual([b, c, a])
  const pinned = f.change(card('Leap', planning, a))
  expect(pinned.features[2]).toMatchObject({ id: a, title: 'Leap', milestoneId: planning })
  const edit = {
    title: art.title,
    description: '',
    milestoneId: planning,
    kind: art.kind,
    status: art.status,
    category: art.category,
  }
  for (const action of [
    milestone('Rename planning', planning),
    { type: 'move', target: 'milestone', id: second, direction: -1 },
    { type: 'move', target: 'feature', id: a, direction: -1 },
    { type: 'move', target: 'feature', id: art.id, direction: 1 },
    ...[{ title: 'Rename' }, { kind: 'Fix' }, { category: 'Audio' }, { milestoneId: null }].map(
      (fields) => ({ type: 'feature', id: art.id, value: { ...edit, ...fields } }),
    ),
  ])
    expect(f.db.gameBuild(game, { ...action, version: pinned.version }).ok).toBe(false)
  expect(f.snapshot()).toEqual(pinned)
})

it('preserves revision context through moves, renames, departure, unlink and restart', async () => {
  const { open } = sessions()
  const f = open()
  const game = await f.createGame('Rain')
  const employeeId = f.write({ type: 'create', profile, join: true }).members[0]!.employeeId
  const milestoneId = f.change(milestone('Playable')).milestones.at(-1)!.id
  const featureId = f.change(card('Jump', milestoneId)).features.at(-1)!.id
  const paths = ['Source/Player.cpp', 'Content/Élan.uasset']
  for (const path of paths) f.change({ type: 'link', featureId, path })
  const commit = 'A'.repeat(40)
  const first = f.change(report(featureId, { employeeId, paths: [...paths].reverse(), commit }))
  expect(first.revisions[0]).toMatchObject({
    number: 1,
    employeeId,
    employeeName: profile.name,
    featureId,
    featureTitle: 'Jump',
    milestoneTitle: 'Playable',
    paths: [...paths].reverse(),
    commit: commit.toLowerCase(),
  })
  expect(Date.parse(first.revisions[0]!.createdAt)).toBeGreaterThan(0)
  f.write({ type: 'edit', employeeId, profile: { ...profile, name: 'Eden' } })
  f.write({ type: 'remove', employeeId })
  f.change(milestone('Released', milestoneId))
  f.change({ type: 'unlink', featureId, path: 'source/player.cpp' })
  const fixed = f.change(report(featureId, { independent: true, verification: 'Manual review' }))
  expect(fixed.revisions.map((r) => r.number)).toEqual([2, 1])
  expect(fixed.revisions[0]).toMatchObject({
    independent: true,
    milestoneTitle: null,
    verification: 'Manual review',
  })
  const moved = f.change(card('Leap', null, featureId))
  expect(moved.revisions[1]).toEqual(first.revisions[0])
  expect(moved.links).toEqual([{ featureId, path: paths[1] }])
  for (const value of [{ employeeId }, { paths }]) {
    expect(f.db.gameBuild(game, { ...report(featureId, value), version: moved.version }).ok).toBe(
      false,
    )
  }
  await f.service.close()
  expect(open().snapshot()).toEqual(moved)
})

it('rejects inactive games, stale forms and foreign IDs, then cascades removal only inside the selected project', async () => {
  const { open, inspect } = sessions()
  const f = open()
  const a = await f.createGame('Rain')
  const first = f.snapshot()
  const employeeId = f.write({ type: 'create', profile, join: true }).members[0]!.employeeId
  const mid = f.change(milestone('Secret')).milestones.at(-1)!.id
  const featureId = f.change(card('Hidden', mid)).features.at(-1)!.id
  const path = 'Source/Test.cpp'
  f.change({ type: 'link', featureId, path })
  const saved = f.change(report(featureId, { employeeId, paths: [path] }))
  expect(f.db.gameBuild(a, { ...milestone('Stale'), version: first.version }).ok).toBe(false)
  const b = await f.createGame('Rain')
  const other = f.snapshot()
  const local = other.features[0]!.id
  expect(f.db.gameBuild(a, read).ok).toBe(false)
  for (const action of [
    milestone('Replace', mid),
    card('Other', mid),
    card('Replace', null, featureId),
    report(featureId),
    report(local, { employeeId }),
    report(local, { paths: [path] }),
    { type: 'link', featureId, path },
    { type: 'unlink', featureId, path },
    { type: 'move', target: 'feature', id: featureId, direction: 1 },
  ])
    expect(f.db.gameBuild(b, { ...action, version: other.version }).ok).toBe(false)
  expect(f.snapshot()).toEqual(other)
  f.db.select(a)
  expect(f.snapshot()).toEqual(saved)
  f.db.update({ ...f.db.get(a), archived: true })
  expect(f.db.gameBuild(a, read).ok).toBe(false)
  f.db.remove(a)
  inspect((sql) => {
    for (const table of tables)
      expect(sql.prepare('SELECT 1 FROM ' + table + ' WHERE project_id=?').get(a)).toBeUndefined()
    expect(sql.prepare('PRAGMA foreign_key_check').all()).toEqual([])
  })
  f.db.select(b)
  expect(f.snapshot()).toEqual(other)
})

it('rejects malformed requests and rolls back a revision if any file belongs to another feature', async () => {
  const f = sessions().open()
  const game = await f.createGame('Rain')
  const [art, gameplay] = f.snapshot().features
  const featureId = art!.id
  const path = 'Content/Player.uasset'
  f.change({ type: 'link', featureId, path })
  const second = 'Content/Other.uasset'
  const current = f.change({ type: 'link', featureId: gameplay!.id, path: second })
  const version = current.version
  const value = report(featureId).value
  const create = card('Sprint', null)
  for (const action of [
    null,
    [],
    {},
    { type: 'read', version },
    { ...create, version: -1 },
    { ...create, version: 1.5 },
    { ...create, version, projectId: game },
    { ...create, version, id: 'other' },
    { type: 'unknown', version },
    ...[
      { status: 'working' },
      { kind: 'task' },
      { category: 'Scripts' },
      { title: ' ' },
      { title: 'a'.repeat(121) },
      { description: 'a'.repeat(4001) },
      { foundation: 'art' },
    ].map((patch) => ({ ...create, version, value: { ...create.value, ...patch } })),
    ...[
      '../outside',
      'D:/outside',
      'Content//file',
      'a\\b',
      '.git/config',
      'NUL.txt',
      '/etc/hosts',
      path.toLowerCase(),
    ].map((p) => ({ type: 'link', featureId, path: p, version })),
    ...[
      { reason: ' ' },
      { verification: 'a'.repeat(4001) },
      { commit: 'abc123' },
      { employeeName: 'Forged' },
      { paths: [path, second] },
      { paths: [path, path.toUpperCase()] },
      { paths: [...Array(101).keys()].map((i) => 'file' + i) },
    ].map((patch) => ({ type: 'revision', version, value: { ...value, ...patch } })),
  ])
    expect(f.db.gameBuild(game, action).ok).toBe(false)
  expect(f.snapshot()).toEqual(current)
  expect(f.change(report(featureId, { paths: [path] })).revisions[0]!.number).toBe(1)
})
