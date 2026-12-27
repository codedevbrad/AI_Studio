import { randomUUID } from 'node:crypto'
import { appendFile, mkdir, mkdtemp, realpath, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { expect, it, onTestFinished, vi } from 'vitest'
import { activityPath } from '../src/main/activity/location'
import { monitorActivity } from '../src/main/activity/record'
import { fixture } from './team-fixture'

it('batches UI notifications while preserving alert counts and the final partial page', async () => {
  const root = await realpath(await mkdtemp(join(tmpdir(), 'activity-burst-')))
  const f = fixture()
  const id = await f.createGame('Desk')
  const counts: number[] = []
  const alerts: number[] = []
  const failed = vi.fn()
  let step = 0,
    clock = 0
  const monitor = monitorActivity(
    f.db,
    (key, run) => f.service.withActive(key, run),
    failed,
    (key, count) => {
      counts.push(count)
      alerts.push(f.db.activityAttention(key, count))
    },
    () => (clock += step),
  )
  onTestFinished(async () => {
    await monitor.close()
    await f.service.close()
    await rm(root, { recursive: true, force: true, maxRetries: 4 })
  })
  await mkdir(join(root, '.ai-studio', 'local'), { recursive: true })
  await writeFile(
    join(root, '.ai-studio', 'project.json'),
    JSON.stringify({ schemaVersion: 1, id }),
  )
  const project = { ...f.db.get(id), kind: 'workspace' as const, root }
  f.db.update(project)
  const line = (type: string) =>
    JSON.stringify({
      schemaVersion: 1,
      eventId: randomUUID(),
      projectId: id,
      type,
      source: 'codex',
      timestamp: new Date().toISOString(),
      payload: { summary: 'Example' },
    }) + '\n'
  const block = line('work.blocked')
  const updates = (n: number) => Array.from({ length: n }, () => line('work.progress')).join('')
  // A blocker on page one must still count when the alert reader runs on page four.
  await writeFile(activityPath(root), block + updates(599) + block)
  monitor.follow({ ...project, status: 'Planning', issues: [], git: true })
  await vi.waitFor(() => expect(counts).toEqual([512, 88]), { timeout: 5000 })
  expect(alerts).toEqual([1, 0])
  // Slower arrivals must not wait for a full four pages. The unterminated
  // line is retained even if the next read has no complete reports.
  step = 110
  const last = line('work.completed')
  await appendFile(activityPath(root), updates(256) + last.trimEnd())
  await vi.waitFor(() => expect(counts).toEqual([512, 88, 128, 128]), { timeout: 5000 })
  await appendFile(activityPath(root), '\n')
  await vi.waitFor(() => expect(counts.at(-1)).toBe(1), { timeout: 5000 })
  expect(f.db.activityPage(id).records[0]?.event.type).toBe('work.completed')
  expect(failed).not.toHaveBeenCalled()
}, 18000)
