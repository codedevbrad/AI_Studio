import { createHash, randomUUID } from 'node:crypto'
import { lstat, mkdir, open, readdir, realpath, rmdir, unlink, type FileHandle } from 'node:fs/promises'
import { dirname, isAbsolute, join, parse, relative, resolve, sep } from 'node:path'
import type { Item, Metadata } from '../../shared/inspiration.ts'
import { validateMedia } from './media.ts'
import {
  check, checkFile, InspirationError, mediaPath, readCatalogue,
  type Catalogue, type InspirationStore,
} from './store.ts'

const unsafe = 'Use a local folder outside repositories. Links and redirected paths are not supported.'
const broken = 'A media file is missing, unsafe or changed. Verify the library before continuing.'
const invalidBackup = 'The inspiration backup is incomplete or has been altered.'
const catalogueLimit = 64 * 1024 ** 2

function local(path: string) {
  check(typeof path === 'string' && isAbsolute(path) && !/^[\\/]{2}/.test(path) &&
    !path.split(/[\\/]/).some(part => /^\.git$/i.test(part) || /[. ]$/.test(part)) &&
    (process.platform !== 'win32' || (/^[A-Za-z]:[\\/]/.test(path) && !path.slice(2).includes(':'))),
  unsafe)
  const full = resolve(path)
  check(parse(full).root !== full, unsafe)
  return full
}

async function existing(path: string) {
  try {
    return await lstat(path, { bigint: true })
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error
    return undefined
  }
}

type Identity = { dev: bigint; ino: bigint }
const same = (a: Identity, b: Identity) => a.dev === b.dev && a.ino === b.ino

// Only roll back files and empty directories created by this operation.
// Never recursively remove a user-selected destination.
class Batch {
  private created = new Map<string, Identity>()

  async directory(path: string) {
    const parent = dirname(path)
    if (parent !== parse(path).root) await this.directory(parent)
    let entry = await existing(path)
    if (!entry) {
      await mkdir(path)
      entry = await lstat(path, { bigint: true })
      this.created.set(path, entry)
    }
    check(entry.isDirectory() && relative(path, await realpath(path)) === '' &&
      !await existing(join(path, '.git')), unsafe)
  }

  async write(path: string, save: (handle: FileHandle) => Promise<void>) {
    const parent = dirname(path)
    check(!relative(parent, await realpath(parent)), unsafe)
    const handle = await open(path, 'wx', 0o600)
    try {
      const identity = await handle.stat({ bigint: true })
      this.created.set(path, identity)
      const named = await regular(path)
      check(same(identity, named), unsafe)
      await save(handle)
      await handle.sync()
      check(same(identity, await regular(path)), unsafe)
    } finally {
      await handle.close()
    }
  }

  async rollback() {
    for (const [path, identity] of [...this.created].reverse()) {
      try {
        const entry = await existing(path)
        if (!entry || !same(entry, identity) || relative(path, await realpath(path))) continue
        if (entry.isDirectory()) await rmdir(path)
        else if (entry.isFile() && entry.nlink === 1n) await unlink(path)
      } catch {
        // A changed or in-use destination is left for the user to inspect.
      }
    }
  }
}

async function batch<T>(run: (files: Batch) => Promise<T>) {
  const files = new Batch()
  try {
    return await run(files)
  } catch (error) {
    await files.rollback()
    throw error
  }
}

async function regular(path: string) {
  const entry = await existing(local(path))
  check(entry && entry.isFile() && entry.nlink === 1n && !relative(path, await realpath(path)), broken)
  return entry
}

// Read a bounded snapshot from one checked handle. Large clips never become
// a single buffer, and neither a replaced path nor a growing file is accepted.
async function scan(path: string, size: number, consume?: (chunk: Buffer) => Promise<void>) {
  const before = await regular(path)
  check(before.size === BigInt(size), broken)
  const input = await open(path, 'r')
  try {
    const matches = async () => {
      const stat = await input.stat({ bigint: true })
      check(same(before, stat) && stat.nlink === 1n && stat.size === before.size &&
        stat.mtimeNs === before.mtimeNs, broken)
    }
    await matches()
    const hash = createHash('sha256')
    const buffer = Buffer.allocUnsafe(Math.min(size, 1024 * 1024))
    let left = size
    while (left > 0) {
      const { bytesRead } = await input.read(buffer, 0, Math.min(left, buffer.length))
      check(bytesRead, broken)
      const part = buffer.subarray(0, bytesRead)
      hash.update(part)
      if (consume) await consume(part)
      left -= bytesRead
    }
    await matches()
    check(same(before, await regular(path)), broken)
    return hash.digest('hex')
  } finally {
    await input.close()
  }
}

function mediaFile(root: string, item: Item) {
  checkFile(item)
  return join(local(root), item.path)
}

async function transfer(files: Batch, source: string, root: string, item: Item) {
  const target = mediaFile(root, item)
  await files.write(target, async output => {
    check(await scan(source, item.bytes, chunk => output.writeFile(chunk)) === item.hash, broken)
  })
  check(await scan(target, item.bytes) === item.hash, broken)
  const format = await validateMedia(target)
  check(format.mime === item.mime, broken)
}

export async function importFile(store: InspirationStore, path: string, metadata: Metadata): Promise<Item> {
  const { root, revision, fields } = store.prepareImport(metadata)
  const source = local(path)
  const { mime, kind, ext } = await validateMedia(source).catch(() => {
    throw new InspirationError('Choose a local PNG, JPEG, WebP or GIF up to 64 MiB, or MP4 or WebM up to 2 GiB.')
  })
  const bytes = Number((await regular(source)).size)
  const id = randomUUID()
  check(bytes > 0 && bytes <= (kind === 'Video' ? 2048 : 64) * 1024 ** 2, broken)
  const hash = await scan(source, bytes)
  store.checkNew(hash)
  const item = {
    ...fields, mime, kind, id, bytes, hash, path: mediaPath(id, kind, mime, ext), created: new Date().toISOString(),
  }
  return batch(async files => {
    await files.directory(dirname(mediaFile(root, item)))
    await transfer(files, source, root, item)
    store.insert(item, revision)
    return item
  })
}

export async function resolveMedia(store: InspirationStore, id: string) {
  const item = store.file(id)
  const path = mediaFile(item.root, item)
  check((await regular(path)).size === BigInt(item.bytes), broken)
  return { path, mime: item.mime }
}

export async function verifyLibrary(store: InspirationStore): Promise<string[]> {
  const { root, items, revision } = store.read()
  const affected: string[] = []
  for (const item of items) {
    try {
      check(await scan(mediaFile(root, item), item.bytes) === item.hash, broken)
    } catch {
      affected.push(item.id)
    }
  }
  check(store.revision() === revision, 'The catalogue changed. Verify again.')
  return affected
}

function separate(a: string, b: string) {
  const path = relative(local(a), local(b))
  check(path === '..' || path.startsWith('..' + sep) || isAbsolute(path),
    'Choose a separate destination outside the source library.')
}

async function copyMedia(files: Batch, source: string, destination: string, items: Item[]) {
  separate(source, destination)
  separate(destination, source)
  await files.directory(destination)
  check(!(await readdir(destination)).length, 'Choose an empty destination folder.')
  for (const group of new Set(items.map(item => dirname(mediaFile(destination, item)))))
    await files.directory(group)
  for (const item of items) await transfer(files, mediaFile(source, item), destination, item)
}

export async function moveLibrary(store: InspirationStore, destination: string) {
  const { root, items, revision } = store.read()
  const target = local(destination)
  await batch(async files => {
    await copyMedia(files, root, target, items)
    store.switchRoot(target, revision)
  })
}

async function readBackup(root: string) {
  const manifest = join(root, 'catalogue.json')
  const checksum = join(root, 'catalogue.sha256')
  const size = Number((await regular(manifest)).size)
  check(size && size <= catalogueLimit, invalidBackup)
  const body = Buffer.alloc(size)
  let offset = 0
  const digest = await scan(manifest, size, async chunk => { offset += chunk.copy(body, offset) })
  let expected = ''
  await scan(checksum, 64, async chunk => { expected += chunk.toString('latin1') })
  check(expected === digest, invalidBackup)
  try {
    const catalogue = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(body))
    check(catalogue?.version === 1)
    return readCatalogue(catalogue)
  } catch {
    throw new InspirationError(invalidBackup)
  }
}

function portable({ items, collections }: Catalogue) {
  const data = Buffer.from(JSON.stringify({ version: 1, items, collections }))
  check(data.length <= catalogueLimit, 'The catalogue exceeds the 64 MiB portable backup limit.')
  return data
}

export async function backupLibrary(store: InspirationStore, destination: string) {
  const snapshot = store.read()
  const target = local(destination)
  const body = portable(snapshot)
  const digest = createHash('sha256').update(body).digest('hex')
  await batch(async files => {
    await copyMedia(files, snapshot.root, target, snapshot.items)
    await files.write(join(target, 'catalogue.json'), handle => handle.writeFile(body))
    await files.write(join(target, 'catalogue.sha256'), handle => handle.writeFile(digest))
    await readBackup(target)
  })
}

export async function restoreLibrary(store: InspirationStore, backup: string, destination: string) {
  const { revision, root } = store.location()
  const target = local(destination)
  const source = local(backup)
  separate(root, target)
  separate(target, root)
  const catalogue = await readBackup(source)
  await batch(async files => {
    await copyMedia(files, source, target, catalogue.items)
    store.switchRoot(target, revision, catalogue)
  })
}
