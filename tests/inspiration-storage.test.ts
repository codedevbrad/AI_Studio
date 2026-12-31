import { createHash } from 'node:crypto'
import { link, mkdir, mkdtemp, readFile, readdir, rename, rm, symlink, unlink, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, expect, it } from 'vitest'
import { metadata } from '../src/shared/inspiration'
import { InspirationError, InspirationStore } from '../src/main/inspiration/store'
import { backupLibrary, importFile, moveLibrary, resolveMedia, restoreLibrary, verifyLibrary } from '../src/main/inspiration/storage'

const gif = Buffer.from('R0lGODlhAQABAIAAAAAAAP///ywAAAAAAQABAAACAUwAOw==', 'base64')
const digest = (data: Buffer | string) => createHash('sha256').update(data).digest('hex')
const fields = { ...metadata('Snow'), source: 'Codex', prompt: 'Winter morning', favourite: true }
let home: string
let root: string
let original: string
let target: string
let backup: string
let store: InspirationStore

beforeEach(async () => {
  home = await mkdtemp(join(tmpdir(), 'inspiration-files-'))
  root = join(home, 'library')
  target = join(home, 'new')
  backup = join(home, 'backup')
  original = join(home, 'source.GIF')
  await writeFile(original, gif)
  store = new InspirationStore(join(home, 'inspiration.sqlite'), root)
})

afterEach(async () => {
  store.close()
  await rm(home, { recursive: true, force: true })
})

it('imports exclusively, rejects duplicate contents, and preserves originals when moving', async () => {
  const item = await importFile(store, original, fields)
  expect(item).toMatchObject({ ...fields, path: 'GIFs/' + item.id + '.gif', bytes: gif.length, hash: digest(gif) })
  await expect(importFile(store, original, metadata('Duplicate'))).rejects.toThrow(item.id)
  expect(await readdir(join(root, 'GIFs'))).toHaveLength(1)
  await mkdir(target)
  await moveLibrary(store, target)
  expect(await resolveMedia(store, item.id)).toEqual({ path: join(target, item.path), mime: 'image/gif' })
  expect(await verifyLibrary(store)).toEqual([])
  for (const path of [original, join(root, item.path), join(target, item.path)])
    expect(await readFile(path)).toEqual(gif)
  await expect(resolveMedia(store, '../source.GIF')).rejects.toThrow(InspirationError)
})

it('restores a portable catalogue and multi-chunk media to a separate location', async () => {
  store.edit({ type: 'collection', name: '', next: 'Climate' })
  const first = await importFile(store, original, { ...fields, collections: ['Climate'] })
  const data = Buffer.concat([gif, Buffer.alloc(1024 * 1024, 42)])
  await writeFile(original, data)
  const second = await importFile(store, original, metadata('Second'))
  const before = store.read()
  await backupLibrary(store, backup)
  expect(await readFile(join(backup, 'catalogue.json'), 'utf8')).not.toContain(home)
  store.edit({ type: 'collection', name: 'Climate', next: null })
  store.edit({ type: 'edit', id: first.id, metadata: metadata('Other') })
  await unlink(join(root, second.path))
  await restoreLibrary(store, backup, target)
  expect(store.read()).toEqual({ ...before, root: target, revision: before.revision + 3 })
  expect(await verifyLibrary(store)).toEqual([])
  expect(digest(await readFile(join(target, second.path)))).toBe(digest(data))
  expect(await readFile(join(root, first.path))).toEqual(gif)
})

it('identifies missing and changed records and rolls back a partially copied destination', async () => {
  const item = await importFile(store, original, fields)
  const altered = Buffer.from(gif)
  altered[13] = 0x42
  await writeFile(original, altered)
  const second = await importFile(store, original, metadata('Second'))
  const before = store.read()
  await writeFile(join(root, item.path), altered)
  expect(await verifyLibrary(store)).toEqual([item.id])
  await mkdir(target)
  await expect(moveLibrary(store, target)).rejects.toThrow(InspirationError)
  expect(await readdir(target)).toEqual([])
  await unlink(join(root, second.path))
  expect(await verifyLibrary(store)).toEqual([second.id, item.id])
  await expect(backupLibrary(store, backup)).rejects.toThrow(InspirationError)
  expect(store.read()).toEqual(before)
})

it('rejects manifest tampering, escaped paths, changed bytes and missing files before switching', async () => {
  const item = await importFile(store, original, fields)
  const before = store.read()
  await backupLibrary(store, backup)
  const manifest = join(backup, 'catalogue.json')
  const checksum = join(backup, 'catalogue.sha256')
  const body = await readFile(manifest, 'utf8')
  const escaped = body.replace(item.path, '../source.GIF')
  await writeFile(manifest, escaped)
  await expect(restoreLibrary(store, backup, target)).rejects.toThrow(InspirationError)
  await writeFile(checksum, digest(escaped))
  await expect(restoreLibrary(store, backup, target)).rejects.toThrow(InspirationError)
  await writeFile(manifest, body)
  await writeFile(checksum, digest(body))
  await writeFile(join(backup, item.path), Buffer.alloc(gif.length))
  await expect(restoreLibrary(store, backup, target)).rejects.toThrow(InspirationError)
  await unlink(join(backup, item.path))
  await expect(restoreLibrary(store, backup, target)).rejects.toThrow(InspirationError)
  expect(store.read()).toEqual(before)
  expect(await verifyLibrary(store)).toEqual([])
})

it('refuses nested, nonempty, repository, junction and hardlink paths', async () => {
  const item = await importFile(store, original, fields)
  const keep = join(target, 'keep.txt')
  await mkdir(target)
  await writeFile(keep, 'untouched')
  await expect(moveLibrary(store, target)).rejects.toThrow(InspirationError)
  expect(await readFile(keep, 'utf8')).toBe('untouched')
  await expect(backupLibrary(store, join(root, 'backup'))).rejects.toThrow(InspirationError)
  await mkdir(join(target, '.git'))
  await expect(moveLibrary(store, join(target, 'child'))).rejects.toThrow(InspirationError)
  const redirected = join(home, 'redirected')
  await symlink(target, redirected, 'junction')
  await expect(moveLibrary(store, join(redirected, 'sub'))).rejects.toThrow(InspirationError)
  await link(join(root, item.path), join(home, 'linked.gif'))
  await expect(resolveMedia(store, item.id)).rejects.toThrow(InspirationError)
  await unlink(join(home, 'linked.gif'))
  await rename(join(root, 'GIFs'), join(home, 'saved'))
  await symlink(join(home, 'saved'), join(root, 'GIFs'), 'junction')
  expect(await verifyLibrary(store)).toEqual([item.id])
  await expect(backupLibrary(store, backup)).rejects.toThrow(InspirationError)
  expect(store.read().root).toBe(root)
})

it('refuses invalid input before creating media folders and supports setting storage while empty', async () => {
  await writeFile(original, 'not an image')
  await expect(importFile(store, original, fields)).rejects.toThrow(InspirationError)
  expect(await readdir(home)).not.toContain('library')
  await moveLibrary(store, target)
  expect(store.read()).toEqual({ root: target, revision: 1, items: [], collections: [] })
})
