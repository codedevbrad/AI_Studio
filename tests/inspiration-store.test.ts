import { randomUUID } from 'node:crypto'
import { mkdtempSync, readdirSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, expect, it } from 'vitest'
import { InspirationError, InspirationStore, mediaPath } from '../src/main/inspiration/store'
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
