import { randomUUID } from 'node:crypto'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { it, expect, onTestFinished } from 'vitest'
import { fixture } from './team-fixture'

it('keeps read positions monotonic, limited to stored game events and durable across restart', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'feed-read-'))
  const file = join(dir, 'studio.sqlite')
  let f = fixture(file)
  onTestFinished(async () => {
    await f.service.close()
    rmSync(dir, { recursive: true, force: true, maxRetries: 3 })
  })
  function append(id: string) {
    f.db.appendActivity(id, [
      {
        origin: 'report',
        input: {
          schemaVersion: 1,
          projectId: id,
          eventId: randomUUID(),
          type: 'work.started',
          timestamp: new Date().toISOString(),
          source: 'codex',
          payload: { summary: 'Started' },
        },
      },
    ])
    return f.db.activityPage(id).records[0]!.sequence
  }
  const a = await f.createGame('A')
  const first = append(a)
  const second = append(a)
  expect(await f.service.activityRead(a)).toBe(0)
  expect(await f.service.activityRead(a, second)).toBe(second)
  expect(await f.service.activityRead(a, first)).toBe(second)
  for (const through of [-1, 0, 0.3, '1', null, {}, Number.MAX_SAFE_INTEGER, Infinity])
    expect(await f.service.activityRead(a, through)).toBeNull()
  const b = await f.createGame('B')
  const other = append(b)
  expect(await f.service.activityRead(a)).toBeNull()
  expect(await f.service.activityRead(b, second)).toBeNull()
  expect(await f.service.activityRead(b)).toBe(0)
  expect(await f.service.activityRead(b, other)).toBe(other)
  await f.service.close()
  f = fixture(file)
  expect(await f.service.activityRead(b)).toBe(other)
  f.db.select(a)
  expect(await f.service.activityRead(a)).toBe(second)
  expect(await f.service.activityRead(a, other)).toBeNull()
  expect(append(a)).toBeGreaterThan(second)
  expect(await f.service.activityRead(a)).toBe(second)
  await f.service.request({ type: 'remove', id: a })
  expect(f.db.getSetting('activity:read:' + a)).toBeNull()
})
