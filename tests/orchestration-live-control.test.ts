import { mkdtempSync, rmSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { DatabaseSync } from 'node:sqlite'
import { expect, it, vi } from 'vitest'
import { setup } from './orchestration-fixture'
import { fixture } from './team-fixture'
import { ProviderController } from '../src/main/orchestration/provider'
import { ProjectDatabase } from '../src/main/projects/database'
import { defaultRuntime } from '../src/shared/agent-runtime'
import { reconcileEmployee } from '../src/shared/activity-state'
import { reviewArgs } from '../src/main/orchestration/live-protocol'
import type { LiveDriver, LiveConfirm, LiveOutcome } from '../src/main/orchestration/live-types'

function deferred() {
  let resolve!: (result: LiveOutcome) => void
  const promise = new Promise<LiveOutcome>((done) => {
    resolve = done
  })
  return { promise, resolve }
}
async function trial(file = ':memory:', auth: 'apiKey' | 'chatgpt' = 'chatgpt') {
  const confirm = vi.fn<LiveConfirm>(async () => true)
  const driver = vi.fn<LiveDriver>()
  const changed = vi.fn()
  const check = vi.fn(async () => ({
    status: 'ready' as const,
    auth,
    models: ['gpt-5.4'],
    truncated: false,
  }))
  const controller = new ProviderController(check)
  const pending = deferred()
  driver.mockImplementation((_input, _emit, signal) => {
    signal.addEventListener('abort', () => pending.resolve({ status: 'cancelled' }), { once: true })
    return pending.promise
  })
  const f = await setup(file, { confirm, driver, controller, changed })
  const { service, game } = f
  await service.provider({ type: 'check' })
  expect((await service.provider({ type: 'set', mode: 'codex' })).ok).toBe(true)
  const call = (a: unknown, id = game) => service.liveReview(id, a)
  const taskId = f.scope.taskId
  const scope = { taskId, inputs: [], outputs: [] }
  async function preview() {
    const result = await f.send({ type: 'preview', ...scope })
    if (!result.ok) throw Error(result.error)
    return { taskId, revision: result.brief.revision }
  }
  const brief = await preview()
  const prepare = () => call({ type: 'prepare', ...brief })
  const start = () => call({ type: 'start', ...brief })
  async function begin() {
    expect(await prepare()).toMatchObject({ ok: true, preview: { model: 'gpt-5.4', minutes: 5 } })
    const reply = await start()
    if (!reply.ok) throw Error(reply.error)
    return reply.runs[0]!.id
  }
  function acknowledge() {
    const [, emit] = driver.mock.calls[0]!
    emit({ type: 'thread', threadId: 'thr_1' })
    emit({ type: 'started', threadId: 'thr_1', turnId: 'turn_1' })
    emit({ type: 'progress' })
    return emit
  }
  return {
    ...f,
    call,
    confirm,
    driver,
    pending,
    changed,
    preview,
    brief,
    prepare,
    start,
    begin,
    acknowledge,
  }
}

it('requires one current path-free brief, a matching preview and separate native approval', async () => {
  const f = await trial()
  for (const value of [
    null,
    [],
    { type: 'check' },
    { type: 'start', ...f.brief, model: 'other' },
    { type: 'read', game: f.game },
    { type: 'prepare', ...f.brief, tools: [] },
    { type: 'start', ...f.brief, brief: 'override' },
    { type: 'resolve', id: 'bad' },
  ])
    expect((await f.call(value)).ok).toBe(false)
  expect((await f.call({ type: 'prepare', ...f.brief }, 'other')).ok).toBe(false)
  expect((await f.start()).ok).toBe(false)
  expect(f.confirm).not.toHaveBeenCalled()
  const withFile = await f.send({ type: 'preview', ...f.scope })
  if (!withFile.ok) throw Error(withFile.error)
  expect(
    (await f.call({ type: 'prepare', taskId: f.scope.taskId, revision: withFile.brief.revision }))
      .ok,
  ).toBe(false)
  await f.prepare()
  f.confirm.mockResolvedValueOnce(false)
  expect((await f.start()).ok).toBe(false)
  expect((await f.start()).ok).toBe(false)
  expect(f.confirm).toHaveBeenCalledTimes(1)
  expect(f.driver).not.toHaveBeenCalled()
  expect(f.db.live.list(f.game)).toEqual([])
})

it('rechecks preferences and assignment after confirmation and rejects expired previews', async () => {
  const f = await trial()
  await f.prepare()
  vi.useFakeTimers({ toFake: ['Date'] })
  try {
    vi.setSystemTime(Date.now() + 121000)
    expect((await f.start()).ok).toBe(false)
    expect(f.confirm).not.toHaveBeenCalled()
    vi.setSystemTime(Date.now() + 600000)
    expect((await f.prepare()).ok).toBe(false)
  } finally {
    vi.useRealTimers()
  }
  await f.prepare()
  f.confirm.mockImplementationOnce(async () => {
    f.db.employeeRuntime(f.game, {
      type: 'save',
      employeeId: f.owner,
      revision: 0,
      preferences: { ...defaultRuntime, tools: ['Blender'] },
    })
    return true
  })
  expect((await f.start()).ok).toBe(false)
  expect(f.confirm).toHaveBeenCalledTimes(1)
  expect(f.driver).not.toHaveBeenCalled()
})

it('rejects API-key billing, unlisted models, non-text scopes and paused dispatch', async () => {
  const api = await trial(':memory:', 'apiKey')
  expect((await api.prepare()).ok).toBe(false)
  const f = await trial()
  f.db.setSetting('runs:pause:' + f.game, '1')
  expect((await f.prepare()).ok).toBe(false)
  f.db.setSetting('runs:pause:' + f.game, '0')
  let revision = 0
  for (const overrides of [
    { scope: 'staged' as const },
    { model: 'gpt-5.2' },
    { provider: 'manual' as const },
    { tools: ['Blender' as const] },
  ]) {
    const runtime = f.db.employeeRuntime(f.game, {
      type: 'save',
      revision,
      employeeId: f.owner,
      preferences: { ...defaultRuntime, ...overrides },
    })
    revision = runtime.revision
    expect((await f.call({ type: 'prepare', ...(await f.preview()) })).ok).toBe(false)
  }
  expect(f.driver).not.toHaveBeenCalled()
  expect(reviewArgs()).toEqual(
    expect.arrayContaining([
      'app-server',
      'stdio://',
      'approval_policy="never"',
      'features.shell_tool=false',
      'features.hooks=false',
      'web_search="disabled"',
    ]),
  )
})

it('uses the pinned employee brief, projects only acknowledged work and preserves human review', async () => {
  const f = await trial()
  const before = f.tasks()
  const id = await f.begin()
  expect(f.driver.mock.calls[0]![0].brief).toContain('Use the morning concept.')
  expect(f.driver.mock.calls[0]![0].brief).toContain(f.skill.versions[0]!.name)
  expect(f.confirm).toHaveBeenCalledWith(
    expect.objectContaining({ type: 'start', minutes: 5, model: 'gpt-5.4' }),
  )
  expect(f.db.live.active()?.id).toBe(id)
  expect(f.db.runs.occupied().map((r) => r.employeeId)).toContain(f.owner)
  const state = () =>
    reconcileEmployee(f.owner, 'blocked', true, f.db.activitySignals(f.game), Date.now(), true)
  expect(state()).toMatchObject({ origin: 'live', runState: 'starting', mode: 'waiting' })
  const emit = f.acknowledge()
  expect(state()).toMatchObject({
    origin: 'live',
    runState: 'running',
    mode: 'typing',
    sessions: 1,
  })
  expect(await f.service.activitySignals(f.game)).toMatchObject({
    signals: [{ source: 'live', runId: id }],
  })
  expect((await f.start()).ok).toBe(false)
  expect((await f.prepare()).ok).toBe(false)
  expect(
    (await f.service.runs(f.game, { type: 'propose', ...f.brief, inputs: [], outputs: [] })).ok,
  ).toBe(false)
  expect(f.driver).toHaveBeenCalledTimes(1)
  expect((await f.service.request({ type: 'archive', id: f.game })).ok).toBe(false)
  expect((await f.service.request({ type: 'remove', id: f.game })).ok).toBe(false)
  const text = 'Review the palette at dusk.'
  f.pending.resolve({ status: 'completed', text })
  await vi.waitFor(() => expect(f.db.live.active()).toBeUndefined())
  emit({ type: 'progress' })
  expect(await f.call({ type: 'read' })).toMatchObject({
    runs: [{ id, progress: 1, state: 'completed', result: text }],
  })
  const timeline = await f.service.runTimeline(f.game)
  expect(timeline).toMatchObject({ runs: [{ source: 'live', id, state: 'completed' }] })
  for (const hidden of [text, 'thr_1', 'turn_1', 'morning concept'])
    expect(JSON.stringify(timeline)).not.toContain(hidden)
  expect(f.db.activitySignals(f.game)).toEqual([])
  expect(f.tasks()).toEqual(before)
  expect(f.changed).toHaveBeenCalledWith(f.game)
})

it('keeps the slot while stopping and exposes only an anonymous count across games', async () => {
  const f = await trial()
  const late = deferred()
  f.driver.mockImplementationOnce(() => late.promise)
  try {
    const id = await f.begin()
    f.acknowledge()
    expect(await f.call({ type: 'stop', id })).toMatchObject({ runs: [{ state: 'stopping' }] })
    expect(f.driver.mock.calls[0]![2].aborted).toBe(true)
    const next = await f.createGame('Alternate')
    expect(await f.call({ type: 'read' }, next)).toEqual({
      ok: true,
      projectId: next,
      runs: [],
      otherActive: true,
    })
    expect((await f.call({ type: 'stop', id }, next)).ok).toBe(false)
    expect((await f.call({ type: 'read' })).ok).toBe(false)
    late.resolve({ status: 'cancelled' })
    await vi.waitFor(() => expect(f.db.live.active()).toBeUndefined())
    expect(f.db.live.list(f.game)[0]?.state).toBe('cancelled')
  } finally {
    late.resolve({ status: 'cancelled' })
  }
})

it('interrupts on project switch and honours the five-minute time cap', async () => {
  const f = await trial()
  await f.begin()
  f.acknowledge()
  await f.service.request({ type: 'close' })
  expect(f.driver.mock.calls[0]![2].aborted).toBe(true)
  expect(f.db.live.list(f.game)[0]?.state).toBe('cancelled')
  const g = await trial()
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] })
  try {
    await g.begin()
    g.acknowledge()
    await vi.advanceTimersByTimeAsync(300000)
    expect(g.driver.mock.calls[0]![2].aborted).toBe(true)
    expect(g.db.live.list(g.game)[0]?.state).toBe('timed-out')
  } finally {
    vi.useRealTimers()
  }
})

it.each(['', 'x'.repeat(16385), 'secret=hidden', 'C:\\private\\folder'])(
  'withholds unsafe or oversized replies',
  async (text) => {
    const f = await trial()
    await f.begin()
    f.acknowledge()
    f.pending.resolve({ status: 'completed', text })
    await vi.waitFor(() => expect(f.db.live.active()).toBeUndefined())
    expect(f.db.live.list(f.game)[0]).toMatchObject({ state: 'failed', result: null })
  },
)

it('keeps an unresolved start reserved with a safe operator message', async () => {
  const f = await trial()
  await f.begin()
  f.pending.resolve({ status: 'unknown', startIssue: 'parameters' })
  await vi.waitFor(() =>
    expect(f.db.live.list(f.game)[0]).toMatchObject({
      state: 'interrupted',
      result: null,
      message: expect.stringContaining('invalid start parameters'),
    }),
  )
  expect((await f.prepare()).ok).toBe(false)
  expect(f.driver).toHaveBeenCalledOnce()
})

it('holds an uncertain outcome after restart until a person verifies the remote session', async () => {
  const root = mkdtempSync(join(tmpdir(), 'studio-live-'))
  const file = join(root, 'library.sqlite')
  const f = await trial(file)
  const id = await f.begin()
  f.acknowledge()
  f.pending.resolve({ status: 'unknown' })
  await vi.waitFor(() => expect(f.db.live.list(f.game)[0]?.state).toBe('interrupted'))
  expect((await f.prepare()).ok).toBe(false)
  await f.service.close()
  const raw = new DatabaseSync(file)
  try {
    expect(raw.prepare('SELECT thread_id, turn_id FROM live_reviews').get()).toMatchObject({
      thread_id: 'thr_1',
      turn_id: 'turn_1',
    })
    raw.exec("UPDATE live_reviews SET state='running'")
  } finally {
    raw.close()
  }
  const controller = new ProviderController()
  const restarted = fixture(file, {
    confirm: f.confirm,
    driver: f.driver,
    controller,
    changed: f.changed,
  })
  try {
    expect(restarted.db.live.list(f.game)[0]?.state).toBe('interrupted')
    const resolve = () => restarted.service.liveReview(f.game, { type: 'resolve', id })
    f.confirm.mockResolvedValueOnce(false)
    expect((await resolve()).ok).toBe(false)
    expect(restarted.db.live.active()?.id).toBe(id)
    expect(await resolve()).toMatchObject({ ok: true, runs: [{ state: 'failed', result: null }] })
    expect(restarted.db.live.active()).toBeUndefined()
    expect(f.driver).toHaveBeenCalledTimes(1)
    restarted.db.backup(join(root, 'backup.sqlite'))
    ProjectDatabase.restoreBackup(join(root, 'backup.sqlite'), join(root, 'restored.sqlite'))
  } finally {
    await restarted.service.close()
    rmSync(root, { recursive: true, force: true, maxRetries: 3 })
  }
})
