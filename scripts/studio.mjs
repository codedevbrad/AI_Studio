// Use the installed Studio library. Only Desktop migrates or creates it.
import { Buffer } from 'node:buffer'
import { TextDecoder } from 'node:util'
import { lstatSync } from 'node:fs'
import { join, isAbsolute } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { libraryVersion } from '../src/main/projects/database.ts'
import { studioCommand, StudioError, commands } from '../src/main/studio/command.ts'

async function body() {
  const chunks = []
  let size = 0
  if (process.stdin.isTTY) return {}
  for await (const chunk of process.stdin) {
    size += chunk.length
    if (size > 65536) throw new StudioError('Limit requests to 64 KiB.')
    chunks.push(chunk)
  }
  try {
    const raw = new TextDecoder('utf-8', { fatal: true }).decode(Buffer.concat(chunks)).trim()
    return raw ? JSON.parse(raw) : {}
  } catch {
    throw new StudioError('Pipe a single UTF-8 JSON object on standard input.')
  }
}

async function main() {
  const [command, ...extra] = process.argv.slice(2)
  if (!command || command === '--help') return { commands, guide: 'docs/studio-communication.md' }
  if (extra.length || !commands.includes(command)) throw new StudioError('Choose a single command from --help.')
  const root = process.env.APPDATA
  if (!root || !isAbsolute(root)) throw new StudioError('Open AI Studio on Windows first.')
  const folder = join(root, 'AI Studio')
  const file = join(folder, 'studio.sqlite')
  if (!lstatSync(folder, { throwIfNoEntry: false })?.isDirectory() ||
      !lstatSync(file, { throwIfNoEntry: false })?.isFile()) {
    throw new StudioError('Open the Studio library and select a game first.')
  }
  const request = command === 'project' ? {} : await body()
  const db = new DatabaseSync(file, { timeout: 3000, enableForeignKeyConstraints: true })
  try {
    if (db.prepare('PRAGMA user_version').get().user_version !== libraryVersion) {
      throw new StudioError('Open AI Studio from this checkout to check the library version first.')
    }
    return studioCommand(db, command, request)
  } finally {
    db.close()
  }
}

try {
  console.log(JSON.stringify({ ok: true, ...await main() }))
} catch (error) {
  const message = error instanceof StudioError ? error.message : 'Studio request failed. Check the library, assignment and current revision.'
  console.log(JSON.stringify({ ok: false, error: message }))
  process.exitCode = 1
}
