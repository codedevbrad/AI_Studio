import { createHash, randomUUID } from 'node:crypto'
import { mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { afterEach, beforeEach, expect, it } from 'vitest'
import { restoreLibrary } from '../src/main/inspiration/storage'
import { InspirationError, InspirationStore, mediaPath, readCatalogue } from '../src/main/inspiration/store'
import { categories, metadata, styles, themes, type Item } from '../src/shared/inspiration'

let folder: string
let file: string
let store: InspirationStore

beforeEach(() => {
  folder = mkdtempSync(join(tmpdir(), 'inspiration-meta-'))
  file = join(folder, 'inspiration.sqlite')
  store = new InspirationStore(file, join(folder, 'library'))
})

afterEach(() => {
  store.close()
  rmSync(folder, { recursive: true, force: true })
})

function example(): Item {
  const id = randomUUID()
  return {
    ...metadata('Glowing forest'), id, kind: 'Image', mime: 'image/png', created: new Date().toISOString(),
    path: mediaPath(id, 'Image', 'image/png', '.png'), hash: '2'.repeat(64), bytes: 125,
    categories: categories.slice(0, 2), styles: styles.slice(0, 3), themes: themes.slice(-2),
    tags: ['Canopy', '春'], source: 'Codex', prompt: 'Gentle sunlight\namong trees.', notes: 'North slope.',
  }
}

it('keeps classification, generations and collection order independent of project selection', () => {
  expect(store.read()).toEqual({ root: join(folder, 'library'), items: [], collections: [], revision: 0 })
  const item = example()
  store.insert(item, 0)
  for (const next of ['Scenes', 'Mood']) store.edit({ type: 'collection', name: '', next })
  const edited = { ...item, title: 'Forest', favourite: true, collections: ['Mood', 'Scenes'] }
  const draft = { ...edited, path: '../bad.png', id: 'ignored' }
  store.edit({ type: 'edit', id: item.id, metadata: draft }, 3)
  expect(store.read().items).toEqual([edited])
  store.edit({ type: 'collection', name: 'Mood', next: 'Lighting' })
  store.close()
  store = new InspirationStore(file, join(folder, 'different'))
  expect(store.read()).toEqual({
    root: join(folder, 'library'), revision: 5, collections: ['Scenes', 'Lighting'],
    items: [{ ...edited, collections: ['Lighting', 'Scenes'] }],
  })
  store.edit({ type: 'collection', name: 'Scenes', next: null })
  expect(store.read().items[0]?.collections).toEqual(['Lighting'])
  expect(readdirSync(folder)).not.toContain('studio.sqlite')
})

it('validates classifications, unique names, references and protected identifiers before writing', () => {
  const item = example()
  store.insert(item, 0)
  store.edit({ type: 'collection', name: '', next: 'Mood' })
  const before = store.read()
  for (const fields of [
    { categories: ['Unknown'] }, { title: '  ' }, { themes: [styles[0]] }, { styles: [null] },
    { notes: 3 }, { favourite: 1 }, { tags: ['Fog', 'fog'] }, { collections: ['Missing'] },
    { prompt: 'x'.repeat(8001) }, { source: 'https://user:pw@example.test' },
  ]) {
    const draft = { ...item, ...fields }
    expect(() => store.edit({ type: 'edit', id: item.id, metadata: draft as Item })).toThrow(InspirationError)
  }
  expect(() => store.edit({ type: 'collection', name: '', next: 'mood' })).toThrow(/already/)
  expect(() => store.edit({ type: 'edit', id: randomUUID(), metadata: item })).toThrow(/exists/)
  expect(() => store.insert(example(), 2)).toThrow(item.id)
  for (const fields of [{ path: '../other.png' }, { mime: 'image/jpeg' }, { bytes: -1 }, { hash: '' }])
    expect(() => store.insert({ ...item, ...fields }, 2)).toThrow(InspirationError)
  expect(store.read()).toEqual(before)
})

it('refuses stale edits and catalogue switches across independent desktop and chat connections', () => {
  const other = new InspirationStore(file, join(folder, 'other'))
  try {
    const start = store.read()
    const item = example()
    other.insert(item, 0)
    expect(() => store.edit({ type: 'collection', name: '', next: 'Mood' }, 0)).toThrow(/changed/)
    expect(() => store.switchRoot(join(folder, 'other'), start.revision, start)).toThrow(/changed/)
    expect(store.read()).toEqual({ ...start, revision: 1, items: [item] })
  } finally {
    other.close()
  }
})

const retired = 'Art Direction'

function oldWriter(write: (db: DatabaseSync) => void) {
  const db = new DatabaseSync(file)
  try {
    expect(db.prepare('PRAGMA user_version').get()?.user_version).toBe(1)
    write(db)
  } finally {
    db.close()
  }
}

function reopen() {
  const next = new InspirationStore(file, join(folder, 'ignored'))
  store.close()
  store = next
}

it('retires only the category on open and invalidates stale drafts once', () => {
  store.edit({ type: 'collection', name: '', next: retired })
  const add = (hash: string, categories: string[]) => {
    const item = { ...example(), hash: hash.repeat(64), categories, tags: [retired], collections: [retired] }
    store.insert(item, store.revision())
    return item
  }
  const sole = add('a', [])
  const mixed = add('b', ['Lighting', 'Architecture'])
  const general = add('c', ['General Inspiration'])
  const empty = add('d', [])
  const previous = store.read()
  oldWriter(db => {
    const label = db.prepare("INSERT INTO labels VALUES (?, 'categories', ?)")
    for (const item of [sole, mixed, general]) label.run(item.id, retired)
  })
  reopen()
  const expected = {
    ...previous, revision: previous.revision + 1,
    items: [empty, general, mixed, { ...sole, categories: ['General Inspiration'] }],
  }
  expect(store.read()).toEqual(expected)
  expect(() => store.edit({ type: 'edit', id: sole.id, metadata: sole }, previous.revision)).toThrow(/changed/)
  reopen()
  expect(store.read()).toEqual(expected)
  expect(readdirSync(folder)).toEqual(['inspiration.sqlite'])
})

it('rolls back the entire label cleanup when a later statement fails', () => {
  const sole = { ...example(), categories: [] }
  const mixed = { ...example(), hash: 'a'.repeat(64), categories: ['Lighting'] }
  store.insert(sole, 0)
  store.insert(mixed, 1)
  oldWriter(db => {
    const label = db.prepare("INSERT INTO labels VALUES (?, 'categories', ?)")
    for (const item of [sole, mixed]) label.run(item.id, retired)
    db.exec("CREATE TRIGGER refuse BEFORE DELETE ON labels BEGIN SELECT RAISE(ABORT, 'test rollback'); END")
  })
  const before = store.read()
  expect(reopen).toThrow(/test rollback/)
  expect(store.read()).toEqual(before)
})

it('restores the old category vocabulary from a verified backup without altering its files', async () => {
  const backup = join(folder, 'backup')
  const target = join(folder, 'restored')
  mkdirSync(join(backup, 'GIFs'), { recursive: true })
  const hash = (data: string | Buffer) => createHash('sha256').update(data).digest('hex')
  const original = Buffer.from('R0lGODlhAQABAIAAAAAAAP///ywAAAAAAQABAAACAUwAOw==', 'base64')
  const items = [[retired], [retired, ...categories], []].map((names, index) => {
    const id = randomUUID()
    const path = mediaPath(id, 'GIF', 'image/gif', '.gif')
    const data = Buffer.from(original)
    data[13] = index
    writeFileSync(join(backup, path), data)
    return { ...metadata('Study'), id, path, mime: 'image/gif', kind: 'GIF', bytes: data.length,
      hash: hash(data), created: new Date().toISOString(), categories: names, tags: [retired] }
  })
  const body = JSON.stringify({ version: 1, items, collections: [] })
  writeFileSync(join(backup, 'catalogue.json'), body)
  writeFileSync(join(backup, 'catalogue.sha256'), hash(body))
  await restoreLibrary(store, backup, target)
  expect(store.read().items.map(item => item.categories)).toEqual([['General Inspiration'], categories, []])
  expect(readFileSync(join(backup, 'catalogue.json'), 'utf8')).toBe(body)
  for (const item of items) {
    expect(hash(readFileSync(join(backup, item.path)))).toBe(item.hash)
    expect(hash(readFileSync(join(target, item.path)))).toBe(item.hash)
  }
})

it('rejects retired categories on new writes and validates old lists before removing the label', () => {
  const item = example()
  const old = { ...item, categories: [retired] }
  expect(() => store.prepareImport(old)).toThrow(InspirationError)
  expect(() => store.insert(old, 0)).toThrow(InspirationError)
  store.insert(item, 0)
  expect(() => store.edit({ type: 'edit', id: item.id, metadata: old }, 1)).toThrow(InspirationError)
  for (const names of [[retired, retired], [retired, 'Unknown'], [retired, null], ['art direction'], retired]) {
    expect(() => readCatalogue({ items: [{ ...item, categories: names }], collections: [] })).toThrow(InspirationError)
  }
  expect(store.read().items).toEqual([item])
})
