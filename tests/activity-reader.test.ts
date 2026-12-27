import { randomUUID } from 'node:crypto'
import { appendFile, mkdir, mkdtemp, realpath, rename, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { expect, it, onTestFinished } from 'vitest'
import { activityPath } from '../src/main/activity/location'
import { readActivityBatch } from '../src/main/activity/reader'
import { maxActivityBytes } from '../src/shared/activity'
import { ProjectDatabase } from '../src/main/projects/database'
import { fixture } from './team-fixture'

async function game() {
  const root = await realpath(await mkdtemp(join(tmpdir(), 'studio-activity-log-')))
  const database = join(root, 'db.sqlite')
  const setup = fixture(database)
  let db = setup.db
  onTestFinished(async () => {
    db.close()
    await rm(root, { recursive: true, force: true, maxRetries: 4 })
  })
  const id = await setup.createGame('Hearth')
  const log = activityPath(root)
  await mkdir(join(root, '.ai-studio', 'local'), { recursive: true })
  await writeFile(
    join(root, '.ai-studio', 'project.json'),
    JSON.stringify({ schemaVersion: 1, id }),
  )
  db.update({ ...db.get(id), kind: 'workspace', root })
  const event = () =>
    JSON.stringify({
      schemaVersion: 1,
      projectId: id,
      eventId: randomUUID(),
      timestamp: new Date().toISOString(),
      source: 'codex',
      type: 'work.started',
      payload: { summary: 'Creating lanterns 🏮' },
    })
  const drain = async () => {
    let count = 0
    for (let n = 0; n < 50; n++) {
      const batch = await readActivityBatch(root, id, db.activityCursor(id))
      if (!batch) return count
      count += db.appendActivity(id, batch.rows, batch.cursor)
      if (!batch.more) return count
    }
    throw new Error('Activity reader failed to settle.')
  }
  return {
    log,
    event,
    id,
    drain,
    history: () => db.activityPage(id),
    cursor: () => db.activityCursor(id),
    restart: () => {
      db.close()
      db = new ProjectDatabase(database)
    },
  }
}

it('waits for complete UTF-8 lines, consumes CRLF and resumes across a restart', async () => {
  const { log, event, drain, history, cursor, restart } = await game()
  expect(await drain()).toBe(0)
  const first = event()
  const second = Buffer.from(event())
  const cut = second.indexOf('🏮') + 2
  await writeFile(log, Buffer.concat([Buffer.from(first + '\r\n'), second.subarray(0, cut)]))
  expect(await drain()).toBe(1)
  expect(cursor()?.offset).toBe(Buffer.byteLength(first) + 2)
  restart()
  await appendFile(log, second.subarray(cut))
  expect(await drain()).toBe(0)
  await appendFile(log, '\n' + first + '\n')
  expect(await drain()).toBe(1)
  expect(history().records).toHaveLength(2)
  expect(history().diagnostics).toEqual([])
  expect(await drain()).toBe(0)
})

it('recognizes rotation, in-place truncation and regrowth even at an identical length', async () => {
  const { log, event, drain, history } = await game()
  const first = event() + '\n'
  await writeFile(log, first)
  expect(await drain()).toBe(1)
  await writeFile(log, event() + '\n')
  expect(await drain()).toBe(1)
  await rename(log, log + '.old')
  await writeFile(log, first + event() + '\n')
  expect(await drain()).toBe(1)
  await writeFile(log, '')
  expect(await drain()).toBe(0)
  await appendFile(log, event() + '\n')
  expect(await drain()).toBe(1)
  expect(history().records).toHaveLength(4)
})

it('quarantines malformed or unrelated claims and skips oversized tails across restart', async () => {
  const { log, event, id, drain, history, cursor, restart } = await game()
  await writeFile(log, 'broken\n' + event().replace(id, randomUUID()) + '\n')
  await appendFile(log, Buffer.from([0xfe, 10]))
  await appendFile(log, 'A'.repeat(maxActivityBytes * 20))
  expect(await drain()).toBe(0)
  expect(cursor()?.discarding).toBe(true)
  restart()
  await appendFile(log, event() + '\n' + event() + '\n')
  expect(await drain()).toBe(1)
  expect(cursor()?.discarding).toBe(false)
  expect(history().diagnostics.map((r) => r.reason)).toEqual([
    'oversize',
    'malformed',
    'invalid',
    'malformed',
  ])
})

it('imports a burst in bounded pages and deduplicates replays', async () => {
  const { log, event, drain, history } = await game()
  const burst = Array.from({ length: 500 }, event).join('\n') + '\n'
  await writeFile(log, burst + burst)
  expect(await drain()).toBe(500)
  expect(history().records).toHaveLength(100)
  expect(history().diagnostics).toEqual([])
  expect(await drain()).toBe(0)
})
