import { mkdir, mkdtemp, realpath, rename, rm, symlink, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { expect, it, onTestFinished } from 'vitest'
import { fixture } from './team-fixture'

it('rechecks game selection, input and file location before reading or linking', async () => {
  const temp = await realpath(await mkdtemp(join(tmpdir(), 'studio-file-service-')))
  const { db, service, createGame } = fixture()
  onTestFinished(async () => {
    await service.close()
    await rm(temp, { recursive: true, force: true, maxRetries: 5 })
  })
  const root = join(temp, 'Game')
  const descriptor = join(root, 'Game.uproject')
  const docs = join(root, 'Docs')
  const other = join(temp, 'Unrelated')
  await mkdir(docs, { recursive: true })
  await mkdir(other)
  await writeFile(descriptor, '{"FileVersion":3}')
  await writeFile(join(docs, 'Door.md'), 'Open the door')
  await writeFile(join(other, 'Door.md'), 'Outside the game')
  const inactive = await createGame('Hill')
  const id = await createGame('River')
  db.update({ ...db.get(id), kind: 'import', root, descriptor })
  const path = 'Docs/Door.md'
  const text = { type: 'text', path }
  const read = () => service.gameFiles(id, text)
  expect(await read()).toEqual({ ok: true, type: 'text', text: 'Open the door' })
  for (const action of [
    null,
    [],
    { ...text, root: other },
    { type: 'catalog', path },
    { type: 'text', path: '../Unrelated/Door.md' },
    { type: 'text', path: 10 },
  ])
    expect((await service.gameFiles(id, action)).ok).toBe(false)

  const selecting = service.request({ type: 'select', id: inactive })
  const stale = read()
  expect((await selecting).ok).toBe(true)
  expect((await stale).ok).toBe(false)
  expect((await service.request({ type: 'select', id })).ok).toBe(true)
  const before = await service.gameBuild(id, { type: 'read' })
  if (!before.ok) throw new Error(before.error)
  const [first, second] = before.build.features
  const link = { type: 'link', featureId: first!.id, path, version: before.build.version }
  const saved = await service.gameBuild(id, link)
  if (!saved.ok) throw new Error(saved.error)

  await rename(docs, join(root, 'OldDocs'))
  await symlink(other, docs, 'junction')
  expect((await read()).ok).toBe(false)
  const version = saved.build.version
  expect((await service.gameBuild(id, { ...link, featureId: second!.id, version })).ok).toBe(false)
  expect(await service.gameBuild(id, { type: 'read' })).toEqual(saved)

  await rename(descriptor, descriptor + '.old')
  expect((await service.gameFiles(id, { type: 'catalog' })).ok).toBe(false)
  const removed = await service.gameBuild(id, { ...link, type: 'unlink', version })
  expect(removed).toMatchObject({ ok: true, build: { links: [] } })
})
