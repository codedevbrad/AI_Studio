import {
  appendFile,
  link,
  mkdir,
  mkdtemp,
  realpath,
  rename,
  rm,
  symlink,
  unlink,
  writeFile,
} from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { setTimeout as delay } from 'node:timers/promises'
import { expect, it, onTestFinished, vi } from 'vitest'
import { ActivityMonitor, type Observation } from '../src/main/activity/monitor'
import type { ProjectView } from '../src/shared/projects'

const until = (check: () => void) => vi.waitFor(check, { timeout: 3500, interval: 30 })

async function fixture(pollMs?: number) {
  const temp = await realpath(await mkdtemp(join(tmpdir(), 'studio-activity-')))
  const root = join(temp, 'A')
  await mkdir(root)
  const game: ProjectView = {
    id: 'one',
    root,
    kind: 'workspace',
    name: 'Greywater',
    paths: {
      builds: join(root, 'Shipping'),
      reports: join(root, 'Diagnostics'),
      assets: join(temp, 'External'),
    },
    archived: false,
    artwork: null,
    description: '',
    descriptor: null,
    engine: null,
    gitIssue: null,
    createdAt: '',
    updatedAt: '',
    lastOpenedAt: null,
    git: true,
    issues: [],
    status: 'Planning',
  }
  async function put(path: string, text = 'file') {
    const file = join(root, path)
    await mkdir(dirname(file), { recursive: true })
    await writeFile(file, text)
    return file
  }
  const reports: string[] = []
  const events: Observation[] = []
  const failed = vi.fn()
  const changed = vi.fn<ConstructorParameters<typeof ActivityMonitor>[0]>(
    async (project, observations, readReports) => {
      events.push(...observations)
      if (readReports) reports.push(project.id)
    },
  )
  const monitor = new ActivityMonitor(changed, failed, pollMs)
  onTestFinished(async () => {
    await monitor.close()
    await rm(temp, { recursive: true, force: true, maxRetries: 3 })
  })
  async function start() {
    monitor.follow(game)
    await until(() => expect(reports).toEqual(['one']))
    expect(events).toEqual([])
  }
  return { root, temp, game, monitor, put, events, reports, changed, failed, start }
}

it('baselines silently, coalesces saves and reports both paths of a move', async () => {
  const { put, start, monitor, game, root, events, reports, failed } = await fixture()
  const source = await put('Source/Player.cpp')
  await put('Assets/Existing.blend')
  await start()
  monitor.follow({ ...game })
  await writeFile(source, 'change')
  await writeFile(source, 'change again')
  await until(() => expect(events).toHaveLength(1))
  const asset = await put('Assets/Tree.uasset')
  await until(() => expect(events).toHaveLength(2))
  const moved = join(root, 'Assets', 'Oak.uasset')
  await rename(asset, moved)
  await until(() => expect(events).toHaveLength(4))
  await unlink(moved)
  await until(() => expect(events).toHaveLength(5))
  expect(events[0]).toEqual({ type: 'file.modified', path: 'Source/Player.cpp' })
  expect(events[1]).toEqual({ type: 'file.created', path: 'Assets/Tree.uasset' })
  expect(events.slice(2, 4)).toEqual(
    expect.arrayContaining([
      { type: 'file.deleted', path: 'Assets/Tree.uasset' },
      { type: 'file.created', path: 'Assets/Oak.uasset' },
    ]),
  )
  expect(events[4]).toEqual({ type: 'file.deleted', path: 'Assets/Oak.uasset' })
  expect(reports).toEqual(['one'])
  expect(failed).not.toHaveBeenCalled()
}, 12000)

it('ignores generated and private changes, exports, external mappings and link escapes', async () => {
  const { put, start, root, reports, events, failed } = await fixture(600)
  const external = await put('../External/Outside.cpp')
  await put('Source/Existing.cpp')
  await start()
  for (const path of [
    '.git/Notes.md',
    '.ai-studio/local/Brief.md',
    'Unreal/Saved/Crash.txt',
    'Unreal/Intermediate/Cache.cpp',
    'Builds/Beta/Notes.md',
    'Shipping/Output.ini',
    'Diagnostics/Log.txt',
    'Config/DefaultCrypto.ini',
    'Config/credentials.json',
    'Documentation/Game-Build-2026-09-22T14-40-00.000Z-4a7fbf09.md',
    'unsupported.exe',
  ])
    await put(path)
  await symlink(dirname(external), join(root, 'Redirect'), 'junction')
  await link(external, join(root, 'Mirror.cpp'))
  await writeFile(external, 'outside')
  await put('Source/Allowed.h')
  await until(() => expect(events).toHaveLength(1))
  const count = reports.length
  await until(() => expect(reports.length).toBeGreaterThan(count))
  expect(events).toEqual([{ type: 'file.created', path: 'Source/Allowed.h' }])
  expect(failed).not.toHaveBeenCalled()
})

it('wakes the managed reader at startup, late creation, append, rotation and restart', async () => {
  const { put, start, game, monitor, events, reports, failed } = await fixture()
  await start()
  const log = await put('.ai-studio/local/activity.jsonl', 'first')
  await until(() => expect(reports.length).toBeGreaterThan(1))
  let count = reports.length
  await appendFile(log, 'second')
  await until(() => expect(reports.length).toBeGreaterThan(count))
  count = reports.length
  await rename(log, log + '.previous')
  await writeFile(log, 'third')
  await until(() => expect(reports.length).toBeGreaterThan(count))
  await monitor.close()
  count = reports.length
  monitor.follow(game)
  await until(() => expect(reports.length).toBeGreaterThan(count))
  expect(events).toEqual([])
  expect(failed).not.toHaveBeenCalled()
}, 10000)

it('invalidates queued work when returning to a game without blocking close', async () => {
  const { game, start, monitor, changed, put, temp, events, reports } = await fixture()
  const other = { ...game, id: 'two', root: join(temp, 'B') }
  await mkdir(other.root)
  await start()
  let release!: () => void
  const hold = new Promise<void>((resolve) => {
    release = resolve
  })
  try {
    changed.mockImplementationOnce(async () => hold)
    await put('First.cpp')
    await until(() => expect(changed).toHaveBeenCalledTimes(2))
    const original = changed.mock.calls[1]![3]
    expect(original()).toBe(true)
    monitor.follow(other)
    expect(original()).toBe(false)
    await until(() => expect(reports).toEqual(['one', 'two']))
    await put('Inactive.h')
    await writeFile(join(other.root, 'Second.cpp'), 'own')
    await until(() => expect(events).toEqual([{ type: 'file.created', path: 'Second.cpp' }]))
    expect(changed.mock.calls.at(-1)![0].id).toBe('two')
    monitor.follow(game)
    await until(() => expect(reports).toEqual(['one', 'two', 'one']))
    expect(original()).toBe(false)
    expect(events).toHaveLength(1)
    const latest = changed.mock.calls.at(-1)![3]
    monitor.follow({ ...game, status: 'Disconnected' })
    expect(latest()).toBe(false)
    monitor.follow({ ...game, archived: true })
    monitor.follow({ ...game, kind: 'plan' })
    monitor.follow(null)
    await monitor.close()
    await put('After-close.h')
    await delay(300)
    expect(events).toHaveLength(1)
    expect(reports).toHaveLength(3)
  } finally {
    release()
  }
}, 10000)

it('reconciles an uncommitted change on fallback without replaying it twice', async () => {
  const { start, changed, failed, put, events, reports } = await fixture(800)
  await start()
  changed.mockRejectedValueOnce(new Error('Temporary failure'))
  await put('Uncommitted.md')
  await until(() => expect(failed).toHaveBeenCalledTimes(1))
  await until(() => expect(events).toHaveLength(1))
  await until(() => expect(reports.length).toBeGreaterThan(2))
  expect(events).toEqual([{ type: 'file.created', path: 'Uncommitted.md' }])
})

it('delivers large imports in bounded batches with no duplicate observations', async () => {
  const { start, put, events, changed, failed } = await fixture(1000)
  await put('Content/Existing.uasset')
  await start()
  const names = Array.from({ length: 160 }, (_, i) => 'Content/Asset' + i + '.uasset')
  for (let i = 0; i < names.length; i += 16)
    await Promise.all(names.slice(i, i + 16).map((name) => put(name)))
  await until(() => expect(events).toHaveLength(names.length))
  expect(events.map((e) => e.path).sort()).toEqual(names.sort())
  expect(events.every((e) => e.type === 'file.created')).toBe(true)
  for (const [, batch, reports] of changed.mock.calls)
    expect(batch.length).toBeLessThanOrEqual(reports ? 0 : 128)
  expect(failed).not.toHaveBeenCalled()
}, 10000)

it('observes imported files without ever requesting a managed report read', async () => {
  const { put, game, monitor, events, reports, failed } = await fixture(400)
  const descriptor = await put('Project.uproject', '{"FileVersion":3}')
  const source = await put('Source/Player.h')
  monitor.follow({ ...game, descriptor, kind: 'import', status: 'Connected' })
  await put('.ai-studio/local/activity.jsonl', 'untrusted')
  // Imported games have no initial report callback. Wait for a real save
  // following the silent baseline, independent of watcher startup timing.
  for (let i = 0; i < 12 && !events.length; i++) {
    await delay(250)
    if (!events.length) await appendFile(source, 'edit')
  }
  expect(events.length).toBeGreaterThan(0)
  expect(events.every((e) => e.type === 'file.modified' && e.path === 'Source/Player.h')).toBe(true)
  expect(reports).toEqual([])
  expect(failed).not.toHaveBeenCalled()
})
