import { randomUUID } from 'node:crypto'
import { appendFile, mkdir, mkdtemp, realpath, rename, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { expect, it, onTestFinished, vi } from 'vitest'
import { activityPath } from '../src/main/activity/location'
import { fixture } from './team-fixture'

it('resumes only the selected workspace after a partial report, switch, restart and relink', async () => {
  const temp = await realpath(await mkdtemp(join(tmpdir(), 'activity-lifecycle-')))
  const file = join(temp, 'studio.sqlite')
  let studio = fixture(file)
  onTestFinished(async () => {
    await studio.service.close()
    await rm(temp, { recursive: true, force: true, maxRetries: 4 })
  })
  const game = async (name: string) => {
    const root = join(temp, name)
    const id = await studio.createGame(name)
    const manifest = join(root, '.ai-studio', 'project.json')
    await mkdir(join(root, '.ai-studio', 'local'), { recursive: true })
    await writeFile(manifest, JSON.stringify({ schemaVersion: 1, id }))
    studio.db.update({ ...studio.db.get(id), kind: 'workspace', root })
    const log = activityPath(root)
    const line = () =>
      JSON.stringify({
        schemaVersion: 1,
        projectId: id,
        eventId: randomUUID(),
        source: 'codex',
        type: 'work.started',
        timestamp: new Date().toISOString(),
        payload: { summary: 'Review lighting' },
      }) + '\n'
    return { root, id, log, manifest, line }
  }
  const a = await game('A')
  const b = await game('B')
  const select = async (id: string) => {
    const r = await studio.service.request({ type: 'select', id })
    expect(r.ok).toBe(true)
  }
  const waitForCount = async (id: string, count: number) =>
    vi.waitFor(
      async () => {
        const reply = await studio.service.activity(id)
        if (!reply.ok) throw Error(reply.error)
        expect(reply.page.records).toHaveLength(count)
        expect(reply.page.records.every((row) => row.event.projectId === id)).toBe(true)
      },
      { timeout: 6000 },
    )
  const first = a.line(),
    partial = a.line()
  await writeFile(a.log, first + partial.slice(0, -1))
  await select(a.id)
  await waitForCount(a.id, 1)
  expect(studio.db.activityCursor(a.id)?.offset).toBe(Buffer.byteLength(first))
  await select(b.id)
  await appendFile(a.log, '\n')
  await writeFile(b.log, b.line() + a.line())
  await waitForCount(b.id, 1)
  expect(studio.db.activityPage(b.id).diagnostics.map((d) => d.reason)).toEqual(['invalid'])
  expect((await studio.service.activity(a.id)).ok).toBe(false)
  await select(a.id)
  await waitForCount(a.id, 2)
  await studio.service.close()

  await rename(a.log, a.log + '.1')
  await writeFile(a.log, first + partial + a.line())
  studio = fixture(file)
  expect((await studio.service.request({ type: 'refresh' })).ok).toBe(true)
  await waitForCount(a.id, 3)
  expect(studio.db.activityPage(a.id).diagnostics).toEqual([])

  // A different game at the same physical path invalidates the watcher.
  await writeFile(a.manifest, JSON.stringify({ schemaVersion: 1, id: b.id }))
  const state = await studio.service.request({ type: 'refresh' })
  expect(state.ok && state.library.projects.find((p) => p.id === a.id)?.status).toBe('Disconnected')
  await appendFile(a.log, a.line())
  const before = studio.db.activityCursor(a.id)
  await select(b.id)
  await select(a.id)
  expect(studio.db.activityCursor(a.id)).toEqual(before)
  expect(studio.db.activityPage(a.id).records).toHaveLength(3)
  await writeFile(a.manifest, JSON.stringify({ schemaVersion: 1, id: a.id }))
  expect((await studio.service.request({ type: 'refresh' })).ok).toBe(true)
  await waitForCount(a.id, 4)
}, 25000)
