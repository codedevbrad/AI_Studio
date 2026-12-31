// An active Codex chat imports finished artwork into the same local catalogue
// as the desktop. No game database, network or generation provider is involved.
import { Buffer } from 'node:buffer'
import { lstat, realpath } from 'node:fs/promises'
import { basename, extname, isAbsolute, join, relative } from 'node:path'
import { InspirationError, InspirationStore, check } from '../src/main/inspiration/store.ts'
import { importFile } from '../src/main/inspiration/storage.ts'
import { metadata } from '../src/shared/inspiration.ts'

async function body() {
  const chunks = []
  let bytes = 0
  const help = 'Provide JSON on stdin with an absolute media path and optional classification fields.'
  check(!process.stdin.isTTY, help)
  for await (const chunk of process.stdin) {
    bytes += chunk.length
    check(bytes <= 65536, 'Request exceeds 64 KiB.')
    chunks.push(chunk)
  }
  try {
    return JSON.parse(Buffer.concat(chunks).toString('utf8').replace(/^\uFEFF/, ''))
  } catch {
    throw new InspirationError(help)
  }
}

async function main() {
  const [, , command, ...extra] = process.argv
  if (!command || command === '--help') return { commands: ['import'], guide: 'docs/inspiration.md' }
  check(command === 'import' && !extra.length, 'Expected the import command.')
  const data = await body()
  check(typeof data?.path === 'string' && isAbsolute(data.path), 'Supply an absolute path to the completed file.')
  const { path, ...fields } = data
  const defaults = metadata(basename(path, extname(path)).slice(0, 160))
  check(Object.keys(fields).every(key => Object.hasOwn(defaults, key)), 'Unknown reference field.')
  const profile = process.env.APPDATA
  const missing = 'Open Inspiration in AI Studio before importing.'
  check(profile && isAbsolute(profile), missing)
  const file = join(profile, 'AI Studio', 'inspiration.sqlite')
  const info = await lstat(file).catch(() => null)
  check(info?.isFile() && info.nlink === 1 && !relative(file, await realpath(file)), missing)
  const store = new InspirationStore(file, 'C:\\coding\\codex\\inspiration')
  try {
    const item = await importFile(store, path, { ...defaults, source: 'Codex', ...fields })
    return { id: item.id, title: item.title, kind: item.kind, revision: store.revision() }
  } finally { store.close() }
}

try {
  console.log(JSON.stringify(await main()))
} catch (error) {
  console.error(JSON.stringify({ error: error instanceof InspirationError ? error.message : 'Cannot import the file. Check storage and permissions.' }))
  process.exitCode = 1
}
