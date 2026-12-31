import { mkdtempSync, readdirSync, realpathSync, rmSync } from 'node:fs'
import { mkdir, rename, symlink, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { expect, it, onTestFinished } from 'vitest'
import { manageLibrary } from '../src/main/projects/cleanup'
import { ProjectDatabase } from '../src/main/projects/database'
import type { BuildChange, BuildReply, FileNote, FileScene } from '../src/shared/game-build'
import { fixture } from './team-fixture'

const image = 'Art/Scene.PNG'
const mesh = 'Art/Door.glb'
const sound = 'Audio/Creek.wav'
const note: FileNote = {
  path: 'Content/Door.uasset', purpose: 'Door', reason: 'Guard the path.',
  origin: 'modified', inputs: [sound, mesh],
}
const tables = ['scene_pins', 'feature_scenes', 'feature_packs', 'file_inputs', 'file_notes']

function read(reply: BuildReply) {
  if (!reply.ok) throw Error(reply.error)
  return reply.build
}

function inspect(file: string, check: (db: DatabaseSync) => void) {
  const db = new DatabaseSync(file)
  try { check(db) } finally { db.close() }
}

async function library() {
  const folder = realpathSync(mkdtempSync(join(tmpdir(), 'studio-file-notes-')))
  const file = join(folder, 'studio.sqlite')
  const { db, service, createGame } = fixture(file)
  onTestFinished(async () => {
    await service.close()
    rmSync(folder, { recursive: true, force: true, maxRetries: 3 })
  })
  const game = await createGame('River')
  const snapshot = () => read(db.gameBuild(game, { type: 'read' }))
  const save = (change: BuildChange) => read(db.gameBuild(game, { ...change, version: snapshot().version }))
  const featureId = snapshot().features[0]!.id
  const scene: FileScene = { featureId, image, pins: [{ path: mesh, x: 0, y: 100 }, { path: sound, x: 25.5, y: 9 }] }
  function attach() {
    for (const path of [image, mesh, sound]) save({ type: 'link', featureId, path })
    save({ type: 'pack', featureId, enabled: true })
    save({ type: 'file-note', value: note })
    save({ type: 'scene', featureId, value: scene })
  }
  return { folder, file, db, game, service, createGame, snapshot, save, featureId, scene, attach }
}

it('keeps ordered inputs independent of feature links and removes only affected markers on unlink', async () => {
  const { db, game, file, attach, snapshot, save, featureId, scene } = await library()
  attach()
  const second = snapshot().features[1]!.id
  for (const path of [image, mesh, sound]) save({ type: 'link', featureId: second, path })
  const other = { ...scene, featureId: second }
  save({ type: 'scene', featureId: second, value: other })
  expect(snapshot()).toMatchObject({ packIds: [featureId], scenes: [scene, other], fileNotes: [note] })

  const partial = save({ type: 'unlink', featureId, path: mesh.toUpperCase() })
  expect(partial.scenes).toEqual([{ ...scene, pins: [scene.pins[1]] }, other])
  expect(save({ type: 'unlink', featureId, path: image }).scenes).toEqual([other])
  expect(snapshot().fileNotes).toEqual([note])
  expect(save({ type: 'scene', featureId: second, value: null }).scenes).toEqual([])
  expect(save({ type: 'pack', featureId, enabled: false }).packIds).toEqual([])
  const cleared = { ...note, purpose: '', reason: '', origin: 'unknown' as const, inputs: [] }
  expect(save({ type: 'file-note', value: cleared }).fileNotes).toEqual([])
  save({ type: 'file-note', value: note })
  save({ type: 'scene', featureId: second, value: other })
  save({ type: 'pack', featureId: second, enabled: true })
  const preview = manageLibrary(file, ['projects', game])
  for (const table of tables) expect(preview).toContain(table + ': ')
  expect(snapshot().scenes).toEqual([other])
  db.remove(game)
  inspect(file, raw => {
    for (const table of tables) expect(raw.prepare('SELECT 1 FROM ' + table).get()).toBeUndefined()
  })
})

it('rejects malformed data, unlinked files and stale or cross-game replacements atomically', async () => {
  const { db, game, featureId, scene, attach, snapshot, createGame } = await library()
  attach()
  const before = snapshot()
  const replace = (value: unknown) => ({ type: 'scene', featureId, value })
  const annotate = (fields: object) => ({ type: 'file-note', value: { ...note, ...fields } })
  const pin = scene.pins[0]!
  for (const change of [
    { type: 'pack', featureId, enabled: 1 },
    { type: 'pack', featureId, enabled: true, game },
    { type: 'pack', featureId, enabled: false, version: before.version - 1 },
    annotate({ purpose: 'x'.repeat(4001) }), annotate({ reason: null }), annotate({ origin: 'copied' }),
    annotate({ extra: true }), annotate({ path: 'Config/Credentials.ini' }), annotate({ inputs: ['../Door.md'] }),
    annotate({ inputs: [mesh, mesh.toLowerCase()] }), annotate({ inputs: [note.path.toUpperCase()] }),
    annotate({ inputs: Array.from({ length: 101 }, (_, i) => i + '.wav') }),
    replace({ ...scene, featureId: before.features[1]!.id }), replace({ ...scene, image: mesh }),
    replace({ ...scene, image: 'Missing.jpg' }), replace({ ...scene, pins: [pin, { ...pin, path: 'Missing.wav' }] }),
    replace({ ...scene, pins: [pin, { ...pin, path: mesh.toUpperCase() }] }),
    replace({ ...scene, pins: [{ ...pin, path: image.toLowerCase() }] }),
    ...[-1, 101, NaN, Infinity, null, '10'].map(x => replace({ ...scene, pins: [{ ...pin, x }] })),
  ]) {
    expect(db.gameBuild(game, { version: before.version, ...change }).ok).toBe(false)
  }
  expect(snapshot()).toEqual(before)
  const different = await createGame('Hill')
  expect(db.gameBuild(game, { ...annotate({}), version: before.version }).ok).toBe(false)
  expect(db.gameBuild(different, { type: 'pack', featureId, enabled: true, version: 0 }).ok).toBe(false)
  expect(db.gameBuild(different, { ...replace(scene), version: 0 }).ok).toBe(false)
  expect(read(db.gameBuild(different, { type: 'read' }))).toMatchObject({
    version: 0, packIds: [], scenes: [], fileNotes: [],
  })
  db.select(game)
  expect(snapshot()).toEqual(before)
})

it('protects shared files linked to an approved milestone without locking unrelated records', async () => {
  const { attach, snapshot, save, featureId } = await library()
  attach()
  const plan = snapshot()
  const milestone = plan.milestones[0]!.id
  save({ type: 'link', featureId, path: note.path })
  for (const { id, title, kind, category, description, milestoneId } of plan.features)
    save({ type: 'feature', id, value: { title, kind, category, description, milestoneId, status: 'Done' } })
  const shared = save({ type: 'feature', id: null, value: {
    title: 'Independent lock', description: '', kind: 'Minor change', category: 'Gameplay',
    status: 'Planned', milestoneId: null,
  } }).features.at(-1)!
  save({ type: 'link', featureId: shared.id, path: note.path })
  save({ type: 'approve', id: milestone })
  const locked = snapshot()
  expect(() => save({ type: 'pack', featureId, enabled: false })).toThrow(/Reopen/)
  expect(() => save({ type: 'scene', featureId, value: null })).toThrow(/Reopen/)
  const edit = { type: 'file-note' as const, value: { ...note, path: note.path.toUpperCase(), inputs: [] } }
  expect(() => save(edit)).toThrow(/Reopen/)
  expect(snapshot()).toEqual(locked)
  save({ type: 'file-note', value: { ...note, path: 'Other.uasset' } })
  save({ type: 'reopen', id: milestone })
  expect(save(edit).fileNotes?.[0]).toEqual({ ...note, inputs: [] })
})

it('upgrades v26, verifies round-trip backups and rejects altered records without touching originals', async () => {
  const { folder, file, db, game, attach, snapshot } = await library()
  const old = join(folder, 'previous.sqlite')
  db.backup(old)
  inspect(old, sql => sql.exec(tables.map(name => 'DROP TABLE ' + name + ';').join(' ') + 'PRAGMA user_version=26'))
  const upgraded = new ProjectDatabase(old)
  try {
    expect(read(upgraded.gameBuild(game, { type: 'read' }))).toEqual(snapshot())
    const backup = readdirSync(folder).find(name => name.startsWith('previous.sqlite.before-v27-'))!
    ProjectDatabase.restoreBackup(join(folder, backup), join(folder, 'recovered-v26.sqlite'))
  } finally { upgraded.close() }

  attach()
  const saved = snapshot()
  const backup = join(folder, 'test.sqlite')
  db.backup(backup)
  const recovered = join(folder, 'recovered.sqlite')
  ProjectDatabase.restoreBackup(backup, recovered)
  const restored = new ProjectDatabase(recovered)
  try {
    expect(read(restored.gameBuild(game, { type: 'read' }))).toEqual(saved)
  } finally { restored.close() }
  inspect(backup, sql => sql.exec("UPDATE file_inputs SET path='../other.wav', input_key='../other.wav' WHERE position=0"))
  expect(() => ProjectDatabase.restoreBackup(backup, join(folder, 'unsafe.sqlite'))).toThrow()
  expect(snapshot()).toEqual(saved)
  expect(readdirSync(folder)).not.toContain('unsafe.sqlite')
  inspect(file, raw => expect(raw.prepare('PRAGMA foreign_key_check').get()).toBeUndefined())
})

it('checks new unassigned paths, inputs and scene images against the selected project folder', async () => {
  const { folder, db, game, service, snapshot, featureId } = await library()
  const root = join(folder, 'Game')
  const descriptor = join(root, 'Game.uproject')
  const art = join(root, 'Art')
  const elsewhere = join(folder, 'Other')
  await mkdir(art, { recursive: true })
  await mkdir(elsewhere)
  await mkdir(join(root, 'Audio'))
  await writeFile(descriptor, '{"FileVersion":3}')
  await writeFile(join(root, sound), 'sound')
  await writeFile(join(root, mesh), 'mesh')
  await writeFile(join(elsewhere, 'Door.glb'), 'outside')
  await writeFile(join(root, image), 'pretend image')
  db.update({ ...db.get(game), kind: 'import', root, descriptor })
  const submit = (action: BuildChange) => service.gameBuild(game, { ...action, version: snapshot().version })
  const annotate = (path: string, inputs: string[]) => submit({ type: 'file-note', value: { ...note, path, inputs } })
  expect((await annotate(note.path, [])).ok).toBe(false)
  expect((await annotate(sound, [note.path])).ok).toBe(false)
  expect((await annotate(sound, [mesh])).ok).toBe(true)
  for (const path of [image, mesh]) expect((await submit({ type: 'link', featureId, path })).ok).toBe(true)
  const scene = { type: 'scene' as const, featureId, value: { featureId, image, pins: [{ path: mesh, x: 25, y: 80 }] } }
  expect((await submit(scene)).ok).toBe(false)
  await writeFile(join(root, image), Buffer.from(
    'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=', 'base64',
  ))
  expect((await submit(scene)).ok).toBe(true)
  await rename(art, join(root, 'Old'))
  await symlink(elsewhere, art, 'junction')
  expect((await annotate(mesh, [])).ok).toBe(false)
  expect((await annotate(sound, [])).ok).toBe(true)
  expect((await annotate(sound, [mesh])).ok).toBe(false)
  expect((await submit({ type: 'scene', featureId, value: null })).ok).toBe(true)
})
