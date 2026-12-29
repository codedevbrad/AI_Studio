import { extname } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { categories, styles, themes, type Edit, type Item, type Library, type Metadata } from '../../shared/inspiration.ts'
import { safeText } from '../../shared/skill-validation.ts'

export class InspirationError extends Error {}

export function check(ok: unknown, message = 'Check the inspiration metadata.'): asserts ok {
  if (!ok) throw new InspirationError(message)
}

const maxItems = 10_000
const maxCollections = 100
const folded = (name: string) => name.normalize('NFC').toLowerCase()
const uuid = /^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/
const extensions: Record<string, [Item['kind'], string]> = {
  '.png': ['Image', 'image/png'], '.jpg': ['Image', 'image/jpeg'], '.jpeg': ['Image', 'image/jpeg'],
  '.webp': ['Image', 'image/webp'], '.gif': ['GIF', 'image/gif'],
  '.mp4': ['Video', 'video/mp4'], '.webm': ['Video', 'video/webm'],
}

export function mediaPath(id: string, kind: Item['kind'], mime: string, ext: string) {
  const match = extensions[ext]
  check(typeof id === 'string' && uuid.test(id) && match && match[0] === kind && match[1] === mime,
    'Invalid media identifier or format.')
  return kind + 's/' + id + ext
}

function text(value: unknown, limit: number, required = true) {
  try {
    safeText(value, limit, required)
  } catch {
    throw new InspirationError('Check text lengths, required fields and possible credentials.')
  }
  check(!required || !/[\r\n\t]/.test(value), 'Use a single line for titles, tags and collection names.')
  return value.trim()
}

function list(value: unknown, limit: number, options?: string[]) {
  check(Array.isArray(value) && value.length <= limit)
  const names = Array.from(value, raw => text(raw, 64))
  check(new Set(names.map(folded)).size === names.length, 'Remove duplicate names.')
  check(!options || names.every(name => options.includes(name)), 'Check categories, styles, themes and collections.')
  return names
}

// Whitelist editable fields even if a client sends back the complete item.
function readMetadata(value: Metadata, collections: string[]): Metadata {
  check(value && typeof value === 'object' && typeof value.favourite === 'boolean')
  return {
    title: text(value.title, 160), favourite: value.favourite,
    source: text(value.source, 1000, false), prompt: text(value.prompt, 8000, false),
    notes: text(value.notes, 4000, false), tags: list(value.tags, 40),
    categories: list(value.categories, categories.length, categories),
    styles: list(value.styles, styles.length, styles), themes: list(value.themes, themes.length, themes),
    collections: list(value.collections, maxCollections, collections),
  }
}

export function checkFile(item: Item) {
  check(item && typeof item.path === 'string' && item.path.length < 60 &&
    item.path === mediaPath(item.id, item.kind, item.mime, extname(item.path)) &&
    typeof item.hash === 'string' && /^[0-9a-f]{64}$/.test(item.hash) &&
    Number.isSafeInteger(item.bytes) && item.bytes > 0 &&
    item.bytes <= (item.kind === 'Video' ? 2048 : 64) * 1024 ** 2,
  'Invalid media record.')
}

function parseItem(item: Item, collections: string[]): Item {
  checkFile(item)
  const { id, hash, path, bytes, kind, mime, created } = item
  check(typeof created === 'string' && created.length === 24 && Number.isFinite(Date.parse(created)) &&
    new Date(created).toISOString() === created)
  return { id, hash, path, bytes, kind, mime, created, ...readMetadata(item, collections) }
}

export type Catalogue = Pick<Library, 'items' | 'collections'>

const retiredCategory = 'Art Direction'
const backupCategories = [...categories, retiredCategory]

export function readCatalogue(input: unknown): Catalogue {
  const raw = input as Catalogue
  check(raw && Array.isArray(raw.items) && raw.items.length <= maxItems, 'Invalid inspiration catalogue.')
  const collections = list(raw.collections, maxCollections)
  const items = Array.from(raw.items, item => {
    // Validate the complete old vocabulary first. Removing a retired label must
    // never hide duplicates, invalid values or an oversized category list.
    const names = list(item?.categories, backupCategories.length, backupCategories)
    if (!names.includes(retiredCategory)) return parseItem(item, collections)
    const kept = names.filter(name => name !== retiredCategory)
    return parseItem({ ...item, categories: kept.length ? kept : ['General Inspiration'] }, collections)
  })
  check(new Set(items.map(i => i.id)).size === items.length && new Set(items.map(i => i.hash)).size === items.length,
    'The catalogue contains duplicate media.')
  return { items, collections }
}

const schema = `
  CREATE TABLE library (
    singleton INTEGER PRIMARY KEY CHECK(singleton=1), root TEXT NOT NULL, revision INTEGER NOT NULL
  ) STRICT;
  CREATE TABLE items (
    id TEXT PRIMARY KEY, path TEXT NOT NULL UNIQUE, kind TEXT NOT NULL, mime TEXT NOT NULL,
    bytes INTEGER NOT NULL, hash TEXT NOT NULL UNIQUE, created TEXT NOT NULL,
    title TEXT NOT NULL, favourite INTEGER NOT NULL CHECK(favourite IN(0,1)),
    source TEXT NOT NULL, prompt TEXT NOT NULL, notes TEXT NOT NULL
  ) STRICT;
  CREATE TABLE labels (
    item TEXT NOT NULL REFERENCES items(id) ON DELETE CASCADE,
    field TEXT NOT NULL CHECK(field IN('categories','styles','themes','tags')),
    name TEXT NOT NULL, PRIMARY KEY(item,field,name)
  ) STRICT;
  CREATE TABLE collections(name TEXT PRIMARY KEY) STRICT;
  CREATE TABLE memberships (
    item TEXT NOT NULL REFERENCES items(id) ON DELETE CASCADE,
    name TEXT NOT NULL REFERENCES collections(name) ON UPDATE CASCADE ON DELETE CASCADE,
    PRIMARY KEY(item,name)
  ) STRICT;
  PRAGMA user_version=1;
`

export class InspirationStore {
  private readonly db: DatabaseSync

  constructor(databasePath: string, defaultRoot: string) {
    this.db = new DatabaseSync(databasePath, { timeout: 3000, enableForeignKeyConstraints: true })
    try {
      this.db.exec('PRAGMA trusted_schema=OFF')
      this.transaction(() => {
        const version = this.db.prepare('PRAGMA user_version').get()?.user_version
        if (version === 0) {
          this.db.exec(schema)
          this.db.prepare('INSERT INTO library VALUES (1,?,0)').run(defaultRoot)
        } else {
          check(version === 1, 'This Inspiration Library needs another app version.')
          this.cleanCategories()
        }
      })
    } catch (error) {
      this.close()
      throw error
    }
  }

  // An older desktop or CLI can still write this label between opens.
  // Keep this data-only change in the opening transaction, leaving schema v1 intact.
  private cleanCategories() {
    const where = "field='categories' AND name=?"
    if (!this.db.prepare('SELECT 1 FROM labels WHERE ' + where + ' LIMIT 1').get(retiredCategory)) return
    this.db.prepare(`
      UPDATE labels AS old SET name='General Inspiration'
      WHERE ${where} AND NOT EXISTS (
        SELECT 1 FROM labels AS other
        WHERE other.item=old.item AND other.field='categories' AND other.name<>old.name
      )
    `).run(retiredCategory)
    this.db.prepare('DELETE FROM labels WHERE ' + where).run(retiredCategory)
    this.db.exec('UPDATE library SET revision=revision+1')
  }

  close() { this.db.close() }

  private transaction<T>(run: () => T, write = true) {
    this.db.exec(write ? 'BEGIN IMMEDIATE' : 'BEGIN')
    try {
      const result = run()
      this.db.exec('COMMIT')
      return result
    } catch (error) {
      this.db.exec('ROLLBACK')
      throw error
    }
  }

  location() {
    return this.db.prepare('SELECT root,revision FROM library WHERE singleton=1').get() as Pick<Library, 'root' | 'revision'>
  }

  revision() { return this.location().revision }

  private collections() {
    return this.db.prepare('SELECT name FROM collections ORDER BY rowid').all().map(row => String(row.name))
  }

  // A multi-file drop validates each draft against the current collection
  // vocabulary without repeatedly materialising the entire gallery.
  prepareImport(metadata: Metadata) {
    return this.transaction(() => ({
      ...this.location(), fields: readMetadata(metadata, this.collections()),
    }), false)
  }

  read(): Library {
    return this.transaction(() => {
      const items = this.db.prepare('SELECT * FROM items ORDER BY rowid DESC').all().map(row => ({
        ...row, favourite: row.favourite === 1, categories: [], styles: [], themes: [], tags: [], collections: [],
      } as unknown as Item))
      const lookup = new Map(items.map(item => [item.id, item]))
      for (const row of this.db.prepare('SELECT * FROM labels ORDER BY rowid').iterate()) {
        const field = row.field as 'tags' | 'categories' | 'styles' | 'themes'
        lookup.get(String(row.item))![field].push(String(row.name))
      }
      for (const row of this.db.prepare('SELECT * FROM memberships ORDER BY rowid').iterate())
        lookup.get(String(row.item))!.collections.push(String(row.name))
      return { ...this.location(), collections: this.collections(), items }
    }, false)
  }

  // Thumbnails only need a single file, without loading every label in the library.
  file(id: string) {
    check(typeof id === 'string' && uuid.test(id), 'Invalid media ID.')
    const item = this.db.prepare('SELECT items.*,root FROM items CROSS JOIN library WHERE id=?').get(id)
    check(item, 'This reference no longer exists.')
    const record = item as unknown as Item & { root: string }
    checkFile(record)
    return record
  }

  private change(revision: number | undefined, save: () => void) {
    this.transaction(() => {
      check(revision === undefined || this.revision() === revision, 'Inspiration changed. Refresh and try again.')
      save()
      this.db.exec('UPDATE library SET revision=revision+1')
    })
  }

  private classify(id: string, data: Metadata) {
    const label = this.db.prepare('INSERT INTO labels VALUES (?,?,?)')
    for (const field of ['categories', 'styles', 'themes', 'tags'] as const)
      for (const name of data[field]) label.run(id, field, name)
    const join = this.db.prepare('INSERT INTO memberships VALUES (?,?)')
    for (const name of data.collections) join.run(id, name)
  }

  private add(item: Item) {
    this.db.prepare('INSERT INTO items VALUES (?,?,?,?,?,?,?,?,?,?,?,?)').run(
      item.id, item.path, item.kind, item.mime, item.bytes, item.hash, item.created,
      item.title, Number(item.favourite), item.source, item.prompt, item.notes,
    )
    this.classify(item.id, item)
  }

  checkNew(hash: string) {
    const other = this.db.prepare('SELECT id FROM items WHERE hash=?').get(hash)
    if (other) throw new InspirationError('Already in Inspiration. Reference ID ' + other.id)
    check(Number(this.db.prepare('SELECT COUNT(*) AS count FROM items').get()?.count) < maxItems,
      'The library already holds 10,000 references.')
  }

  insert(item: Item, revision: number) {
    this.change(revision, () => {
      const record = parseItem(item, this.collections())
      this.checkNew(record.hash)
      this.add(record)
    })
  }

  edit(command: Edit, revision?: number) {
    this.change(revision, () => {
      check(command && typeof command === 'object')
      const collections = this.collections()
      if (command.type === 'edit') {
        const { id } = command
        this.file(id)
        const m = readMetadata(command.metadata, collections)
        this.db.prepare('UPDATE items SET title=?,favourite=?,source=?,prompt=?,notes=? WHERE id=?')
          .run(m.title, Number(m.favourite), m.source, m.prompt, m.notes, id)
        this.db.prepare('DELETE FROM labels WHERE item=?').run(id)
        this.db.prepare('DELETE FROM memberships WHERE item=?').run(id)
        this.classify(id, m)
        return
      }
      check(command.type === 'collection')
      const name = command.name === '' ? '' : text(command.name, 64)
      const next = command.next === null ? null : text(command.next, 64)
      check(name ? collections.includes(name) : next && collections.length < maxCollections,
        'Check the collection name or collection limit.')
      check(!next || !collections.some(old => old !== name && folded(old) === folded(next)),
        'This collection already exists.')
      if (!next) this.db.prepare('DELETE FROM collections WHERE name=?').run(name)
      else if (!name) this.db.prepare('INSERT INTO collections VALUES (?)').run(next)
      else this.db.prepare('UPDATE collections SET name=? WHERE name=?').run(next, name)
    })
  }

  // Called only after an exclusive copy was read back and verified. A concurrent
  // import or edit invalidates the switch instead of dropping the newer record.
  switchRoot(root: string, revision: number, restored?: Catalogue) {
    this.change(revision, () => {
      if (restored) {
        const { items, collections } = readCatalogue(restored)
        this.db.exec('DELETE FROM items; DELETE FROM collections')
        const insert = this.db.prepare('INSERT INTO collections VALUES (?)')
        for (const name of collections) insert.run(name)
        for (const item of items.reverse()) this.add(item)
      }
      this.db.prepare('UPDATE library SET root=?').run(root)
    })
  }
}
