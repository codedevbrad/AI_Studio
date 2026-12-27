import { expect, it, vi, onTestFinished } from 'vitest'
import { randomUUID } from 'node:crypto'
import { mkdtemp, mkdir, rm, realpath, writeFile, appendFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { ActivityAlerts } from '../src/main/activity/alerts'
import { activityPath } from '../src/main/activity/location'
import { ProjectService } from '../src/main/projects/service'
import { fixture } from './team-fixture'
import {
  activityFilters,
  activityQuery,
  dateBoundary,
} from '../src/renderer/src/features/activity/filters'

it('keeps alert cooldowns independent and never repeats an old event', () => {
  const show = vi.fn()
  let now = 0
  const alerts = new ActivityAlerts(show, () => now)
  alerts.announce('a', 0)
  expect(show).not.toHaveBeenCalled()
  alerts.announce('a', 1)
  alerts.announce('a', 2)
  alerts.announce('b', 3)
  expect(show).toHaveBeenCalledTimes(2)
  now += 31000
  alerts.announce('a', 2)
  alerts.announce('b', 1)
  expect(show).toHaveBeenCalledTimes(2)
  alerts.announce('b', 4)
  expect(show).toHaveBeenCalledTimes(3)
  expect(show.mock.calls).toEqual([[], [], []])
})

it('alerts only for new attention reports in the selected opted-in game and never includes report content', async () => {
  const temp = await realpath(await mkdtemp(join(tmpdir(), 'studio-alerts-')))
  const f = fixture()
  const show = vi.fn()
  const noop = async () => null
  const service = new ProjectService(
    f.db,
    { folder: noop, backup: noop, artwork: noop, descriptor: noop },
    () => {},
    () => {},
    new ActivityAlerts(show),
  )
  onTestFinished(async () => {
    await service.close()
    await rm(temp, { recursive: true, force: true, maxRetries: 4 })
  })
  const other = await f.createGame('Fog')
  const id = await f.createGame('Lantern')
  await mkdir(join(temp, '.ai-studio', 'local'), { recursive: true })
  await writeFile(
    join(temp, '.ai-studio', 'project.json'),
    JSON.stringify({ schemaVersion: 1, id }),
  )
  f.db.update({ ...f.db.get(id), root: temp, kind: 'workspace' })
  const log = activityPath(temp)
  const row = (type: string) =>
    JSON.stringify({
      eventId: randomUUID(),
      timestamp: new Date().toISOString(),
      projectId: id,
      schemaVersion: 1,
      source: 'codex',
      type,
      payload: { summary: 'Private event' },
    }) + '\n'
  const wait = async (count: number) =>
    vi.waitFor(() => expect(f.db.activityPage(id).records).toHaveLength(count), { timeout: 5500 })
  await writeFile(log, row('test.failed'))
  await service.request({ type: 'refresh' })
  await wait(1)
  expect(show).not.toHaveBeenCalled()
  expect(await service.activityAlerts(id)).toBe(false)
  expect(await service.activityAlerts(other, true)).toBeNull()
  expect(await service.activityAlerts(id, 'true')).toBeNull()
  expect(await service.activityAlerts(id, true)).toBe(true)
  await appendFile(log, row('test.passed'))
  await wait(2)
  expect(show).not.toHaveBeenCalled()
  const issue = row('work.blocked')
  await appendFile(log, issue + row('test.failed'))
  await wait(4)
  expect(show.mock.calls).toEqual([[]])
  await appendFile(log, issue + row('delivery.reported'))
  await wait(5)
  expect(show).toHaveBeenCalledTimes(1)
  await service.request({ type: 'select', id: other })
  expect(await service.activityAlerts(other)).toBe(false)
  expect((await service.activitySearch(id, {})).ok).toBe(false)
  await service.request({ type: 'select', id })
  expect(await service.activityAlerts(id)).toBe(true)
  expect(await service.activityAlerts(id, false)).toBe(false)
  await service.request({ type: 'remove', id })
  expect(f.db.getSetting('activity:alerts:' + id)).toBeNull()
}, 20000)

it('starts from only the requested history and makes the through day inclusive in local time', () => {
  const form = activityFilters(new URLSearchParams('taskId=work1&employeeId=world&other=ignore'))
  expect(activityQuery(form)).toEqual({ taskId: 'work1', employeeId: 'world', file: '', text: '' })
  const same = activityQuery({ ...form, start: '2026-03-29', end: '2026-03-29' })
  expect(same.from).toBe(new Date(2026, 2, 29).toISOString())
  expect(same.until).toBe(new Date(2026, 2, 30).toISOString())
  expect(() => dateBoundary('bad')).toThrow()
  expect(() => activityQuery({ ...form, start: '2026-03-29', end: '2026-03-28' })).toThrow()
})
