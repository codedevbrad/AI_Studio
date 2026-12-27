import { mkdtempSync, readdirSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { expect, it, onTestFinished } from 'vitest'
import { ProjectDatabase } from '../src/main/projects/database'
import { milestonePlan } from '../src/shared/milestone-plan'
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

it('backs up v11, seeds plans during migration and restores the edited cards after restart', async () => {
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
  inspect((sql) => expect(sql.prepare('SELECT version FROM build_state').get()?.version).toBe(0))
  const initial = f.snapshot()
  expect(initial).toMatchObject({
    projectId: game,
    version: 0,
    revisions: [],
    links: [],
  })
  expect(initial.milestones[0]).toMatchObject({ foundation: true, title: 'Concept & Planning' })
  expect(initial.features.slice(0, 2)).toMatchObject([
    { foundation: 'art', title: 'Game Art Direction', category: 'Art & Assets' },
    { foundation: 'gameplay', title: 'Core Gameplay Ideas', category: 'Gameplay' },
  ])
  expect(initial.milestones).toHaveLength(8)
  expect(initial.features).toHaveLength(7)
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
  await original.createGame('Rain')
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
  const originalBuild = f.snapshot()
  inspect((sql) =>
    sql.exec(`CREATE TRIGGER stop_seed BEFORE INSERT ON build_features
    WHEN NEW.foundation='gameplay' BEGIN SELECT RAISE(ABORT,'temporary failure'); END;`),
  )
  await expect(f.createGame('Rain II')).rejects.toThrow()
  inspect((sql) => {
    expect(sql.prepare('SELECT count(*) AS n FROM projects').get()?.n).toBe(1)
    expect(sql.prepare('SELECT count(*) AS n FROM build_state').get()?.n).toBe(1)
    sql.exec('DROP TRIGGER stop_seed')
  })
  expect(f.snapshot()).toEqual(originalBuild)
  await f.createGame('Rain II')
  expect(f.snapshot().features).toHaveLength(7)
})

it('reports invalid restored categories instead of breaking the overview', async () => {
  const { open, inspect } = sessions()
  const f = open()
  const game = await f.createGame('Damaged')
  f.snapshot()
  inspect((sql) => sql.exec("UPDATE build_features SET category='Invalid'"))
  expect(f.db.gameBuild(game, read)).toMatchObject({ ok: false })
})

it('upgrades only unopened and pristine v12 games, keeping IDs, edited work and a restorable backup', async () => {
  const { open, inspect, folder } = sessions()
  const old = open()
  const unopened = await old.createGame('Unopened')
  const pristine = await old.createGame('Pristine')
  const initial = old.snapshot()
  const edited = await old.createGame('Custom')
  const custom = old.change(milestone('Private preview')).milestones.at(-1)!
  const cardId = old.change(card('Check controls', custom.id)).features.at(-1)!.id
  const recorded = old.change(report(cardId))
  await old.service.close()
  inspect((sql) => {
    sql.prepare('DELETE FROM build_state WHERE project_id=?').run(unopened)
    sql.exec(`
      DELETE FROM build_features WHERE suggestion_key IS NOT NULL AND foundation IS NULL;
      DELETE FROM build_milestones WHERE template_key IS NOT NULL AND foundation=0;
      UPDATE build_features SET description='' WHERE foundation IS NOT NULL;
      UPDATE build_milestones SET description='' WHERE foundation=1;
      DROP INDEX build_template_key;
      DROP INDEX build_suggestion_key;
      ALTER TABLE build_features DROP COLUMN suggestion_key;
      ALTER TABLE build_milestones DROP COLUMN approved_at;
      ALTER TABLE build_milestones DROP COLUMN template_key;
      PRAGMA user_version=12;
    `)
  })
  const f = open()
  expect(f.db.active()).toBe(edited)
  const preserved = f.snapshot()
  expect(preserved.milestones.map((m) => m.title)).toEqual([
    'Concept & Planning',
    'Private preview',
  ])
  expect(preserved.milestones.at(-1)).toEqual(custom)
  expect(preserved.features.map((c) => c.title)).toEqual([
    'Game Art Direction',
    'Core Gameplay Ideas',
    'Check controls',
  ])
  expect(preserved.revisions).toEqual(recorded.revisions)
  expect(preserved.version).toBe(recorded.version)
  expect(preserved.milestones.every((m) => !m.templateKey && !m.approvedAt)).toBe(true)
  expect(() => f.change({ type: 'suggest', id: custom.id, key: null })).toThrow()
  f.db.select(unopened)
  expect(f.snapshot().milestones).toHaveLength(8)
  expect(f.snapshot().features).toHaveLength(7)
  f.db.select(pristine)
  const upgraded = f.snapshot()
  expect(upgraded.milestones).toHaveLength(8)
  expect(upgraded.milestones[0]).toEqual(initial.milestones[0])
  expect(upgraded.features).toHaveLength(7)
  expect(upgraded.features.slice(0, 2)).toEqual(initial.features.slice(0, 2))
  await f.service.close()
  expect(open().snapshot()).toEqual(upgraded)
  const backups = readdirSync(folder).filter((name) =>
    name.startsWith('library.sqlite.before-v13-'),
  )
  expect(backups).toHaveLength(1)
  const copy = join(folder, 'recovered.sqlite')
  ProjectDatabase.restoreBackup(join(folder, backups[0]!), copy)
  inspect((sql) => {
    expect(sql.prepare('PRAGMA user_version').get()?.user_version).toBe(12)
    expect(
      sql.prepare('SELECT 1 FROM build_state WHERE project_id=?').get(unopened),
    ).toBeUndefined()
  }, copy)
  expect(open(copy).snapshot()).toEqual(preserved)
})

it('registers the full ordered plan immediately and accepts each suggested card only once even after edits', async () => {
  const { open, inspect } = sessions()
  const f = open()
  const game = await f.createGame('Orchard')
  inspect((sql) => {
    for (const [table, expected] of [
      ['build_milestones', 8],
      ['build_features', 7],
    ] as const)
      expect(
        sql.prepare('SELECT count(*) AS n FROM ' + table + ' WHERE project_id=?').get(game)?.n,
      ).toBe(expected)
  })
  const initial = f.snapshot()
  expect(initial.milestones.map((m) => m.templateKey)).toEqual([
    'planning',
    'prototype',
    'slice',
    'production',
    'alpha',
    'beta',
    'candidate',
    'release',
  ])
  expect(initial.features.map((c) => c.title)).toEqual([
    'Game Art Direction',
    'Core Gameplay Ideas',
    'Game Design Document',
    'Technical Architecture',
    'Game World & Setting',
    'Target Platforms',
    'Project Scope & Requirements',
  ])
  expect(
    initial.features.every(
      (c) => c.status === 'Planned' && c.milestoneId === initial.milestones[0]!.id,
    ),
  ).toBe(true)
  const id = initial.milestones[1]!.id
  const suggest = (key: string | null) => f.change({ type: 'suggest', id, key })
  f.change(milestone('Try the game loop', id))
  const moved = f.change({ type: 'move', target: 'milestone', id, direction: 1 })
  expect(moved.milestones[2]).toMatchObject({ id, templateKey: 'prototype' })
  const added = suggest('setup').features.at(-1)!
  expect(added).toMatchObject({ milestoneId: id, suggestionKey: 'setup', status: 'Planned' })
  f.change(card('Renamed and moved', null, added.id))
  f.change(card('CORE    gameplay Loop', id))
  for (const key of ['setup', 'loop', 'art', 'missing']) expect(() => suggest(key)).toThrow()
  const before = f.snapshot()
  inspect((sql) =>
    sql.exec(`CREATE TRIGGER stop_bulk BEFORE INSERT ON build_features
    WHEN NEW.suggestion_key='camera' BEGIN SELECT RAISE(ABORT,'temporary failure'); END;`),
  )
  expect(() => suggest(null)).toThrow()
  expect(f.snapshot()).toEqual(before)
  inspect((sql) => sql.exec('DROP TRIGGER stop_bulk'))
  const bulk = suggest(null)
  expect(bulk.version).toBe(before.version + 1)
  expect(bulk.features.filter((c) => c.milestoneId === id).map((c) => c.suggestionKey)).toEqual([
    null,
    ...milestonePlan[1]!.cards.slice(2).map((c) => c.key),
  ])
  expect(bulk.features.filter((c) => c.suggestionKey === 'setup')).toHaveLength(1)
  expect(() => suggest(null)).toThrow()
  expect(f.snapshot()).toEqual(bulk)
  await f.service.close()
  expect(open().snapshot()).toEqual(bulk)
})

it('requires finished work and explicit approval, locks both sides of moves and keeps independent fixes available', async () => {
  const { open } = sessions()
  const f = open()
  const game = await f.createGame('Breeze')
  const [planning, prototype, next] = f.snapshot().milestones
  const id = prototype!.id
  const approve = { type: 'approve', id } as const
  expect(() => f.change(approve)).toThrow()
  expect(() => f.change({ type: 'approve', id: planning!.id })).toThrow()
  const first = f.change(card('Jump', id)).features.at(-1)!.id
  const second = f.change(card('Land', id)).features.at(-1)!.id
  const path = 'Source/Movement.cpp'
  f.change({ type: 'link', featureId: first, path })
  const finish = (title: string, featureId: string) => {
    const edit = card(title, id, featureId)
    return f.change({ ...edit, value: { ...edit.value, status: 'Done' } })
  }
  finish('Jump', first)
  expect(() => f.change(approve)).toThrow()
  expect(finish('Land', second).milestones[1]!.approvedAt).toBeNull()
  const approved = f.change(approve)
  expect(Date.parse(approved.milestones[1]!.approvedAt!)).toBeGreaterThan(0)
  for (const action of [
    approve,
    milestone('Changed', id),
    card('New', id),
    card('Edited', id, first),
    card('Transferred', next!.id, first),
    card('Moved in', id, approved.features[2]!.id),
    { type: 'move', target: 'milestone', id, direction: 1 },
    { type: 'move', target: 'milestone', id: next!.id, direction: -1 },
    { type: 'move', target: 'feature', id: second, direction: -1 },
    { type: 'suggest', id, key: 'setup' },
    { type: 'unlink', featureId: first, path },
    { type: 'link', featureId: second, path },
    report(first),
  ])
    expect(f.db.gameBuild(game, { ...action, version: approved.version }).ok).toBe(false)
  expect(f.snapshot()).toEqual(approved)
  f.change(card('Separate work', null))
  const fixed = f.change(report(first, { independent: true, paths: [path] }))
  expect(fixed.revisions[0]).toMatchObject({ independent: true, milestoneTitle: null })
  expect(fixed.milestones).toEqual(approved.milestones)
  await f.service.close()
  const reopened = open()
  expect(reopened.snapshot()).toEqual(fixed)
  expect(reopened.change({ type: 'reopen', id }).milestones[1]!.approvedAt).toBeNull()
  expect(() => reopened.change({ type: 'reopen', id })).toThrow()
  expect(
    reopened.change(card('Jump again', id, first)).features.find((c) => c.id === first)?.status,
  ).toBe('Planned')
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
  expect(order.milestones.map((m) => m.id)).toEqual([
    ...initial.milestones.map((m) => m.id),
    second,
    first,
  ])
  const a = f.change(card('Jump', first)).features.at(-1)!.id
  const b = f.change(card('Run', first)).features.at(-1)!.id
  const c = f.change(card('Save', null)).features.at(-1)!.id
  const reordered = f.change({ type: 'move', target: 'feature', id: a, direction: 1 })
  expect(reordered.features.slice(-3).map((v) => v.id)).toEqual([b, a, c])
  expect(f.change(report(c)).revisions[0]).toMatchObject({
    independent: true,
    milestoneTitle: null,
  })
  const moved = f.change(card('Leap', null, a))
  expect(moved.features.slice(-3).map((v) => v.id)).toEqual([b, c, a])
  const pinned = f.change(card('Leap', planning, a))
  expect(pinned.features[initial.features.length]).toMatchObject({
    id: a,
    title: 'Leap',
    milestoneId: planning,
  })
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
    { type: 'move', target: 'milestone', id: initial.milestones[1]!.id, direction: -1 },
    { type: 'move', target: 'feature', id: initial.features[2]!.id, direction: -1 },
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
    { type: 'approve', id: mid },
    { type: 'reopen', id: mid },
    { type: 'suggest', id: first.milestones[1]!.id, key: null },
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
