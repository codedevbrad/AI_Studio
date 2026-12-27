import { createHash } from 'node:crypto'
import type { FileHandle } from 'node:fs/promises'
import { maxActivityBytes } from '../../shared/activity'
import { openActivityLog } from './location'
import type { ActivityCursor, ActivityInput } from './store'

const windowBytes = 128 * 1024
const maxRows = 128
const decoder = new TextDecoder('utf-8', { fatal: true })

async function readAt(file: FileHandle, offset: number, length: number) {
  const bytes = Buffer.alloc(length)
  let filled = 0
  while (filled < length) {
    const { bytesRead } = await file.read(bytes, filled, length - filled, offset + filled)
    if (!bytesRead) throw new Error('Activity file changed during import.')
    filled += bytesRead
  }
  return bytes
}

// Compare both ends of the consumed prefix. A writer may truncate and regrow
// the log between notifications without replacing its file ID.
async function fingerprint(file: FileHandle, offset: number) {
  const hash = createHash('sha256')
  const width = Math.min(512, offset)
  hash.update(await readAt(file, 0, width))
  if (offset > width) hash.update(await readAt(file, offset - width, width))
  return hash.digest('hex')
}

function decode(line: Buffer): ActivityInput {
  if (line.at(-1) === 13) line = line.subarray(0, -1)
  if (line.length > maxActivityBytes) return { reason: 'oversize' }
  try {
    return { origin: 'report', input: JSON.parse(decoder.decode(line)) }
  } catch {
    return { reason: 'malformed' }
  }
}

function lines(bytes: Buffer, discarding: boolean) {
  const rows: ActivityInput[] = []
  let consumed = 0
  while (consumed < bytes.length && rows.length < maxRows) {
    const end = bytes.indexOf(10, consumed)
    if (end < 0) {
      // Leave a partial line on disk, including the start of a split code
      // point. Skip enormous lines in bounded chunks and diagnose only once.
      const tail = bytes.length - consumed
      if (!discarding && tail > maxActivityBytes + (bytes.at(-1) === 13 ? 1 : 0)) {
        rows.push({ reason: 'oversize' })
        discarding = true
      }
      if (discarding) consumed = bytes.length
      break
    }
    if (!discarding) rows.push(decode(bytes.subarray(consumed, end)))
    discarding = false
    consumed = end + 1
  }
  return { rows, consumed, discarding }
}

// One bounded page per turn. Only the SQLite transaction advances the cursor.
// Missing exchanges and incomplete lines wait for the next file notification.
export async function readActivityBatch(
  root: string,
  projectId: string,
  expected: ActivityCursor | null,
) {
  const file = await openActivityLog(root, projectId)
  if (!file) return null
  try {
    const stat = await file.stat({ bigint: true })
    const size = Number(stat.size)
    if (!Number.isSafeInteger(size)) throw new Error('Check the activity file size.')
    const identity = [stat.dev, stat.ino, stat.birthtimeNs].join(':')
    const resume =
      expected &&
      expected.identity === identity &&
      expected.offset <= size &&
      expected.fingerprint === (await fingerprint(file, expected.offset))
    const start = resume ? expected.offset : 0
    const bytes = await readAt(file, start, Math.min(size - start, windowBytes))
    const { rows, consumed, discarding } = lines(bytes, resume ? expected.discarding : false)
    if (!consumed && (resume || !expected)) return null
    const offset = start + consumed
    const next = { identity, offset, fingerprint: await fingerprint(file, offset), discarding }
    const after = await file.stat({ bigint: true })
    if (
      after.nlink !== 1n ||
      after.size < stat.size ||
      (stat.size === after.size && stat.mtimeNs !== after.mtimeNs)
    )
      throw new Error('Activity file changed during import.')
    return {
      rows,
      cursor: { expected, next },
      more: start + bytes.length < size || (rows.length === maxRows && offset < size),
    }
  } finally {
    await file.close()
  }
}
