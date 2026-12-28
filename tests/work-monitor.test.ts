import { randomUUID } from 'node:crypto'
import { DatabaseSync } from 'node:sqlite'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { expect, it, onTestFinished, vi } from 'vitest'
import { monitorWork, type WorkCursor } from '../src/main/studio/work-monitor'
import { studioCommand } from '../src/main/studio/command'
import { signalTTL } from '../src/shared/activity-state'
import type { WorkChange } from '../src/shared/work-change'
import { ProjectDatabase } from '../src/main/projects/database'
import { ProjectService } from '../src/main/projects/service'
import { setup } from './orchestration-fixture'

it('recovers lost callbacks, resets on switch and stops all polling on close', () => {
  vi.useFakeTimers()
  onTestFinished(() => { vi.useRealTimers() })
  let cursor: WorkCursor | undefined
  const read = vi.fn(() => cursor)
  const notify = vi.fn()
  const monitor = monitorWork(read, notify)
  vi.advanceTimersByTime(180)
  expect(notify).not.toHaveBeenCalled()
  cursor = { projectId: 'one', version: 0, activity: 20, session: 1, files: 0, stale: 0 }
  vi.advanceTimersByTime(500)
  expect(notify).toHaveBeenCalledTimes(1)
  notify.mockImplementationOnce(() => { throw Error('Renderer went away') })
  cursor = { ...cursor, session: 2, activity: 21 }
  vi.advanceTimersByTime(400)
  expect(notify).toHaveBeenCalledTimes(3)
  expect(notify).toHaveBeenLastCalledWith({ projectId: 'one', tasks: true, sessions: true, activity: true, files: true })
  monitor.recover()
  expect(notify).toHaveBeenCalledTimes(4)
  cursor = { ...cursor, projectId: 'two' }
  monitor.check()
  expect(notify).toHaveBeenLastCalledWith(expect.objectContaining({ projectId: 'two', tasks: true }))
  monitor.close()
  read.mockClear()
  monitor.recover()
  vi.advanceTimersByTime(1000)
  expect(read).not.toHaveBeenCalled()
})

it('detects independent commits, file evidence, silence and a project switch without a game folder', async () => {
  const root = mkdtempSync(join(tmpdir(), 'studio-notice-'))
  onTestFinished(() => rmSync(root, { recursive: true, force: true, maxRetries: 3 }))
  const file = join(root, 'studio.sqlite')
  const app = await setup(file)
  // Exercise the shipping service rather than the fixture's Phase 9 test adapter.
  const cancel = async () => null
  const desktop = new ProjectService(new ProjectDatabase(file), {
    folder: cancel, artwork: cancel, descriptor: cancel, backup: cancel,
  }, () => {})
  onTestFinished(() => desktop.close())
  const client = new DatabaseSync(file)
  onTestFinished(() => client.close())
  const projectId = app.game
  const taskId = app.scope.taskId
  const changes: WorkChange[] = []
  const monitor = monitorWork(previous => app.db.workCursor(previous), n => changes.push(n))
  onTestFinished(() => monitor.close())
  monitor.check()
  expect(changes.pop()?.projectId).toBe(projectId)
  function send(command: string, options = {}) {
    const scope = { projectId, taskId }
    const { revision, sessionId } = studioCommand(client, 'context', scope) as { revision: string; sessionId: string }
    studioCommand(client, command, { ...scope, revision, employeeId: app.owner, requestId: randomUUID(),
      summary: 'Evaluate contrast.', ...(command === 'start' ? {} : { sessionId }), ...options })
  }
  send('start')
  monitor.check()
  expect(changes.pop()).toEqual({ projectId, tasks: true, activity: true, sessions: true, files: false })
  expect(await desktop.activitySignals(projectId)).toMatchObject({ ok: true, signals: [{ employeeId: app.owner }] })
  send('progress', { progress: 40 })
  send('progress', { progress: 50 })
  monitor.check()
  expect(changes.pop()).toEqual({ projectId, tasks: false, activity: true, sessions: true, files: false })
  send('evidence', { files: ['Art/Test.png'] })
  send('progress', { progress: 60 })
  monitor.check()
  expect(changes.pop()?.files).toBe(true)
  monitor.check()
  expect(changes).toEqual([])
  vi.useFakeTimers({ toFake: ['Date'] })
  try {
    vi.setSystemTime(Date.now() + signalTTL + 1)
    monitor.check()
    expect(changes.pop()).toEqual({ projectId, tasks: false, activity: false, sessions: true, files: false })
  } finally { vi.useRealTimers() }
  const other = await app.createGame('Other')
  monitor.check()
  expect(changes.pop()?.projectId).toBe(other)
  expect((await desktop.activitySignals(projectId)).ok).toBe(false)
})
