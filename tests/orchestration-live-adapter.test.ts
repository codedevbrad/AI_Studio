import type { ChildProcessWithoutNullStreams } from 'node:child_process'
import { EventEmitter, getEventListeners } from 'node:events'
import { PassThrough } from 'node:stream'
import { afterEach, expect, it, vi } from 'vitest'
import { runLiveAdapter } from '../src/main/orchestration/live-adapter'
import type { LiveEvent } from '../src/main/orchestration/live-types'

const cwd = 'C:\\StudioTemp\\empty'
const input = { cwd, model: 'gpt-5', effort: 'medium' as const, brief: 'Review this plan.' }
const model = 'gpt-5.4'
const modelProvider = 'openai'
const threadId = 'thr_123'
const turnId = 'turn_456'
const thread = { id: threadId, cwd, modelProvider, ephemeral: true }
const profileId = 'ai_studio_review'
const profile = { filesystem: { ':workspace_roots': 'read' }, network: { enabled: false } }
const settings = {
  activePermissionProfile: { id: profileId, extends: null },
  runtimeWorkspaceRoots: [],
  isolatedDynamicTools: true,
  thread,
  cwd,
  model,
  modelProvider,
  approvalPolicy: 'never',
  sandbox: { type: 'readOnly', networkAccess: false },
  instructionSources: [],
}
const listing = {
  id: input.model,
  model,
  hidden: false,
  supportedReasoningEfforts: [{ reasoningEffort: 'medium' }],
}
const turn = { id: turnId, status: 'inProgress' }
const config = {
  model_provider: 'openai',
  features: { shell_tool: false },
  mcp_servers: {},
  default_permissions: profileId,
  permissions: { [profileId]: profile },
}

afterEach(() => {
  vi.useRealTimers()
})

// No process, provider, game, clipboard or user configuration involved.
function transport() {
  const controller = new AbortController()
  const stdin = new PassThrough(),
    stdout = new PassThrough(),
    stderr = new PassThrough()
  const child = Object.assign(new EventEmitter(), {
    stdin,
    stdout,
    stderr,
    exitCode: null,
    signalCode: null,
    killed: false,
    kill: vi.fn(() => {
      child.killed = true
      child.emit('close', null, 'SIGKILL')
      return true
    }),
  })
  const calls: { method?: string; id?: number; params?: unknown; error?: unknown }[] = []
  stdin.on('data', (chunk) => calls.push(JSON.parse(chunk.toString())))
  const events: LiveEvent[] = []
  function start(
    args: Parameters<typeof runLiveAdapter>[1] = input,
    emit: (event: LiveEvent) => void = (event) => events.push(event),
  ) {
    return runLiveAdapter(
      child as unknown as ChildProcessWithoutNullStreams,
      args,
      emit,
      controller.signal,
    )
  }
  function line(value: unknown) {
    stdout.write(JSON.stringify(value) + '\r\n')
  }
  const reply = (id: number, result: unknown) => line({ id, result })
  const notify = (method: string, params: unknown) => line({ method, params })
  function initialize() {
    reply(0, { userAgent: 'test', codexHome: 'private home' })
  }
  function account() {
    initialize()
    reply(1, { config })
    reply(2, { account: { type: 'chatgpt', email: 'private' }, requiresOpenaiAuth: true })
  }
  function submit() {
    account()
    reply(3, { data: [listing] })
    reply(4, settings)
  }
  function acknowledge() {
    submit()
    reply(5, { turn })
  }
  function answer(text: string, phase = 'final_answer') {
    notify('item/completed', { threadId, turnId, item: { type: 'agentMessage', text, phase } })
  }
  function complete(status = 'completed') {
    notify('turn/completed', { threadId, turn: { id: turnId, status } })
  }
  function closed() {
    expect(child.kill).toHaveBeenCalledExactlyOnceWith('SIGKILL')
    expect(getEventListeners(controller.signal, 'abort')).toHaveLength(0)
    expect(child.listenerCount('close')).toBe(0)
    expect(child.listenerCount('error')).toBe(0)
    for (const stream of [stdin, stdout, stderr]) {
      expect(stream.destroyed).toBe(true)
      expect(stream.listenerCount('error')).toBe(0)
    }
    expect(stdout.listenerCount('data') + stderr.listenerCount('data')).toBe(0)
  }
  return {
    controller,
    child,
    stdin,
    stdout,
    stderr,
    calls,
    events,
    start,
    line,
    reply,
    notify,
    initialize,
    account,
    submit,
    acknowledge,
    answer,
    complete,
    closed,
  }
}

it('pins one read-only ephemeral thread, one turn and only the correlated final answer', async () => {
  const f = transport()
  const pending = f.start()
  f.stderr.write('private stderr')
  f.account()
  f.reply(3, { data: [listing] })
  f.notify('thread/started', { thread })
  f.reply(4, settings)
  f.notify('turn/started', { threadId, turn })
  f.reply(5, { turn })
  expect(f.calls.map((call) => call.method)).toEqual([
    'initialize',
    'initialized',
    'config/read',
    'account/read',
    'model/list',
    'thread/start',
    'turn/start',
  ])
  expect(f.calls[0]?.params).toMatchObject({ capabilities: { experimentalApi: true } })
  expect(f.calls[2]?.params).toEqual({ cwd, includeLayers: false, excludeOrigins: true })
  expect(f.calls[3]?.params).toEqual({ refreshToken: false })
  expect(f.calls[4]?.params).toMatchObject({ modelProvider, includeHidden: false })
  expect(f.calls[5]?.params).toEqual({
    model,
    modelProvider,
    cwd,
    ephemeral: true,
    approvalPolicy: 'never',
    permissions: profileId,
    isolatedDynamicTools: true,
    dynamicTools: [],
    environments: [],
    baseInstructions: expect.stringMatching(/\S/),
    developerInstructions: expect.stringMatching(/\S/),
  })
  expect(JSON.stringify(f.calls.slice(0, 6))).not.toContain(input.brief)
  // Inherit the verified profile. The installed server rejects readOnly.access.
  expect(f.calls[6]?.params).toEqual({
    threadId,
    effort: 'medium',
    input: [{ type: 'text', text: input.brief, text_elements: [] }],
  })
  f.notify('item/agentMessage/delta', { threadId, turnId, delta: 'private draft' })
  f.answer('private commentary', 'commentary')
  const message = JSON.stringify({
    method: 'item/completed',
    params: {
      threadId,
      turnId,
      item: { type: 'agentMessage', phase: 'final_answer', text: '🌲 result' },
    },
  })
  for (const byte of Buffer.from(message + '\n')) f.stdout.write(Buffer.from([byte]))
  f.complete()
  expect(await pending).toEqual({ status: 'completed', text: '🌲 result' })
  expect(f.events).toEqual([
    { type: 'thread', threadId },
    { type: 'started', threadId, turnId },
    { type: 'progress' },
  ])
  f.closed()
})

it('supports the model field and default effort without sharing raw settings or reasoning', async () => {
  const f = transport()
  const pending = f.start({ ...input, model, effort: 'default' })
  f.initialize()
  f.reply(1, { config: { ...config, mcp_servers: { dormant: { enabled: false } } } })
  f.reply(2, { account: { type: 'chatgpt' }, requiresOpenaiAuth: true })
  f.reply(3, { data: [{ model, id: 'other' }] })
  f.reply(4, settings)
  expect(f.calls.at(-1)?.params).toEqual({
    threadId,
    input: [{ type: 'text', text: input.brief, text_elements: [] }],
  })
  f.reply(5, { turn })
  f.notify('turn/completed', {
    threadId,
    turn: {
      id: turnId,
      status: 'completed',
      items: [
        { type: 'reasoning', text: 'private reasoning' },
        { type: 'agentMessage', text: 'Result' },
      ],
    },
  })
  expect(await pending).toEqual({ status: 'completed', text: 'Result' })
  f.closed()
})

it('refuses inherited integrations, endpoints, hooks or commands before requesting an account', async () => {
  for (const extra of [
    { default_permissions: undefined },
    { default_permissions: ':read-only' },
    { permissions: undefined },
    { permissions: { [profileId]: { ...profile, extends: ':workspace' } } },
    { permissions: { [profileId]: { ...profile, network: { enabled: true } } } },
    {
      permissions: {
        [profileId]: { ...profile, filesystem: { ...profile.filesystem, ':root': 'read' } },
      },
    },
    { model_provider: 'external' },
    { model_providers: { openai: { base_url: 'remote' } } },
    { openai_base_url: 'remote' },
    { chatgpt_base_url: 'remote' },
    { hooks: { start: true } },
    { notify: ['external'] },
    { mcp_servers: { custom: { command: 'external' } } },
    { apps: { _default: { enabled: true } } },
    { connectors: { example: {} } },
    { plugins: { external: { enabled: true } } },
    { features: { shell_tool: true } },
    { developer_instructions: 'private' },
    { features: { hooks: true } },
  ]) {
    const f = transport()
    const pending = f.start()
    f.initialize()
    f.reply(1, { config: { ...config, ...extra } })
    expect(await pending).toEqual({ status: 'failed' })
    expect(f.calls.at(-1)?.method).toBe('config/read')
    f.closed()
  }
})

it('rejects signed out, API key, hidden, missing, unsupported and ambiguous models', async () => {
  for (const account of [null, { type: 'apiKey' }, { type: 'other' }]) {
    const f = transport()
    const pending = f.start()
    f.initialize()
    f.reply(1, { config })
    f.reply(2, { account, requiresOpenaiAuth: true })
    expect(await pending).toEqual({ status: 'failed' })
    expect(f.calls.at(-1)?.method).toBe('account/read')
    f.closed()
  }
  for (const data of [
    [],
    [{ ...listing, hidden: true }],
    [listing, listing],
    [{ ...listing, model: 'unsafe' }],
    [{ ...listing, supportedReasoningEfforts: [] }],
  ]) {
    const f = transport()
    const pending = f.start()
    f.account()
    f.reply(3, { data })
    expect(await pending).toEqual({ status: 'failed' })
    expect(f.calls.at(-1)?.method).toBe('model/list')
    f.closed()
  }
})

it('never sends a brief to an unexpected thread or permissive sandbox', async () => {
  for (const extra of [
    { model: 'gpt-5.2' },
    { modelProvider: 'other' },
    { thread: { ...thread, ephemeral: false } },
    { thread: { ...thread, id: 'invalid id' } },
    { approvalPolicy: 'on-request' },
    { sandbox: { type: 'workspaceWrite', networkAccess: false } },
    { cwd: 'elsewhere' },
    { sandbox: { type: 'readOnly', networkAccess: true } },
    { instructionSources: ['outside'] },
    { instructionSources: undefined },
    { isolatedDynamicTools: false },
    { isolatedDynamicTools: undefined },
    { runtimeWorkspaceRoots: [cwd] },
    { runtimeWorkspaceRoots: undefined },
    { activePermissionProfile: undefined },
    { activePermissionProfile: null },
    { activePermissionProfile: { id: ':read-only', extends: null } },
    { activePermissionProfile: { id: profileId, extends: ':workspace' } },
  ]) {
    const f = transport()
    const pending = f.start()
    f.account()
    f.reply(3, { data: [listing] })
    f.reply(4, { ...settings, ...extra })
    expect(f.calls.at(-1)?.method).toBe('thread/start')
    expect(f.events).toEqual([])
    expect(await pending).toEqual({ status: 'failed' })
    expect(JSON.stringify(f.calls)).not.toContain(input.brief)
    f.closed()
  }
})

it('denies requests, interrupts tool attempts and never releases their text as a result', async () => {
  for (const request of [true, false]) {
    const f = transport()
    const pending = f.start()
    f.acknowledge()
    if (request) {
      f.line({ id: 55, method: 'item/commandExecution/requestApproval', params: { private: true } })
      expect(f.calls.at(-2)).toEqual({
        id: 55,
        error: { code: -32601, message: 'Server requests are disabled.' },
      })
    } else {
      f.notify('item/started', { threadId, turnId, item: { type: 'mcpToolCall' } })
    }
    expect(f.calls.at(-1)).toEqual({
      method: 'turn/interrupt',
      id: 6,
      params: { threadId, turnId },
    })
    f.answer('private tool data')
    f.complete()
    expect(await pending).toEqual({ status: 'failed' })
    f.closed()
  }
})

it('waits for matching terminal evidence after stop, including a late start acknowledgement', async () => {
  for (const early of [true, false]) {
    const f = transport()
    const pending = f.start()
    f.submit()
    if (early) f.controller.abort()
    f.reply(5, { turn })
    f.controller.abort()
    expect(f.calls.filter((r) => r.method === 'turn/interrupt')).toEqual([
      { method: 'turn/interrupt', id: 6, params: { threadId, turnId } },
    ])
    f.reply(6, {})
    expect(f.child.killed).toBe(false)
    f.complete('interrupted')
    expect(await pending).toEqual({ status: 'cancelled' })
    f.closed()
  }
})

it('keeps a lost acknowledgement or unconfirmed interruption unknown after the grace period', async () => {
  vi.useFakeTimers()
  for (const started of [true, false]) {
    const f = transport()
    const pending = f.start()
    if (started) f.acknowledge()
    else f.submit()
    f.controller.abort()
    if (started) f.reply(6, {})
    await vi.advanceTimersByTimeAsync(5000)
    expect(await pending).toEqual({ status: 'unknown' })
    expect(vi.getTimerCount()).toBe(0)
    f.closed()
  }
})

it('bounds startup and start acknowledgement separately from the caller deadline', async () => {
  vi.useFakeTimers()
  for (const submitted of [false, true]) {
    const f = transport()
    const pending = f.start()
    if (submitted) f.submit()
    await vi.advanceTimersByTimeAsync(20_000)
    expect(await pending).toEqual({ status: submitted ? 'unknown' : 'failed' })
    f.closed()
  }
})

it('does not submit a turn if cancelled or if recording the thread fails', async () => {
  for (const early of [false, true]) {
    const f = transport()
    if (early) f.controller.abort()
    const pending = f.start(input, () => {
      f.controller.abort()
    })
    if (!early) f.submit()
    expect(await pending).toEqual({ status: 'cancelled' })
    expect(JSON.stringify(f.calls)).not.toContain(input.brief)
    f.closed()
  }
  const f = transport()
  const pending = f.start(input, () => {
    throw Error('private storage error')
  })
  f.submit()
  expect(await pending).toEqual({ status: 'failed' })
  expect(f.calls.at(-1)?.method).toBe('thread/start')
  f.closed()
})

it('never accepts a different thread, turn, repeated start response or lost transport', async () => {
  for (const event of [
    (f: ReturnType<typeof transport>) => f.reply(4, settings),
    (f: ReturnType<typeof transport>) => f.notify('turn/completed', { threadId: 'other', turn }),
    (f: ReturnType<typeof transport>) =>
      f.notify('turn/started', { threadId, turn: { ...turn, id: 'other' } }),
    (f: ReturnType<typeof transport>) => f.notify('item/completed', { threadId, turnId: 'other' }),
    (f: ReturnType<typeof transport>) => f.stdin.emit('error', Error('private pipe failure')),
    (f: ReturnType<typeof transport>) => f.stdout.end(),
  ]) {
    const f = transport()
    const pending = f.start()
    f.acknowledge()
    event(f)
    expect(await pending).toEqual({ status: 'unknown' })
    expect(f.calls.filter((r) => r.method === 'turn/start')).toHaveLength(1)
    f.closed()
  }
})

it('rejects missing, failed, partial, sensitive and excessive final responses', async () => {
  for (const [text, phase, status] of [
    ['', 'final_answer', 'completed'],
    ['private', 'commentary', 'completed'],
    ['private', 'partial_answer', 'completed'],
    ['private', 'final_answer', 'failed'],
    ['x'.repeat(16001), 'final_answer', 'completed'],
    ['password=private', 'final_answer', 'completed'],
  ] as const) {
    const f = transport()
    const pending = f.start()
    f.acknowledge()
    if (text) f.answer(text, phase)
    f.complete(status)
    expect(await pending).toEqual({ status: 'failed' })
    f.closed()
  }
})

it('classifies a start error without exposing its message or retrying', async () => {
  for (const [code, startIssue] of [
    [-32602, 'parameters'],
    [-32600, 'request'],
    [-32601, 'method'],
    [-32001, 'provider'],
  ] as const) {
    const f = transport()
    const pending = f.start()
    f.submit()
    f.line({
      id: 5,
      error: { code, message: 'private server detail', data: { extra: 'sensitive' } },
    })
    expect(await pending).toEqual({ status: 'unknown', startIssue })
    expect(f.calls.filter((c) => c.method === 'turn/start')).toHaveLength(1)
    f.closed()
  }
})
it('distinguishes premature disconnects from events before a start acknowledgement', async () => {
  for (const transportError of [true, false]) {
    const f = transport()
    const pending = f.start()
    f.submit()
    if (transportError) f.stdout.end()
    else f.notify('item/started', { threadId, turnId, item: { type: 'userMessage' } })
    expect(await pending).toEqual({
      status: 'unknown',
      startIssue: transportError ? 'transport' : 'protocol',
    })
    f.closed()
  }
})

it('bounds malformed UTF-8, unframed stdout, stderr and malformed packets', async () => {
  for (const bytes of [
    Buffer.from([0xff, 10]),
    Buffer.alloc(512 * 1024 + 1),
    Buffer.from('null\n'),
  ]) {
    const f = transport()
    const pending = f.start()
    f.stdout.write(bytes)
    expect(await pending).toEqual({ status: 'failed' })
    f.closed()
  }
  const f = transport()
  const pending = f.start()
  f.acknowledge()
  f.stderr.write(Buffer.alloc(4 * 1024 * 1024))
  expect(await pending).toEqual({ status: 'unknown' })
  f.closed()
})
