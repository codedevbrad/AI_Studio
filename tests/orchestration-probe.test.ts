import type { ChildProcessWithoutNullStreams } from 'node:child_process'
import { EventEmitter, getEventListeners } from 'node:events'
import { PassThrough } from 'node:stream'
import { afterEach, expect, it, vi } from 'vitest'
import { probeCodex } from '../src/main/orchestration/probe'

afterEach(() => {
  vi.useRealTimers()
})

function transport() {
  const stdin = new PassThrough()
  const stdout = new PassThrough()
  const stderr = new PassThrough()
  const requests: unknown[] = []
  stdin.on('data', (chunk) => requests.push(JSON.parse(chunk.toString())))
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
  const controller = new AbortController()
  function start(timeoutMs?: number) {
    return probeCodex(
      child as unknown as ChildProcessWithoutNullStreams,
      controller.signal,
      timeoutMs,
    )
  }
  function send(id: number, result: unknown) {
    stdout.write(JSON.stringify({ id, result }) + '\n')
  }
  function initialize() {
    send(0, { userAgent: 'example', codexHome: 'private location' })
  }
  function closed() {
    expect(child.kill).toHaveBeenCalledExactlyOnceWith('SIGKILL')
    for (const stream of [stdin, stdout, stderr]) {
      expect(stream.destroyed).toBe(true)
      expect(stream.listenerCount('error')).toBe(0)
    }
    expect(child.listenerCount('error')).toBe(0)
    expect(child.listenerCount('close')).toBe(0)
    expect(stdout.listenerCount('data') + stderr.listenerCount('data')).toBe(0)
    expect(getEventListeners(controller.signal, 'abort')).toHaveLength(0)
  }
  return { start, requests, child, stdin, stdout, stderr, controller, send, initialize, closed }
}

it('performs only the read-only handshake and returns sanitized model identifiers', async () => {
  const f = transport()
  const pending = f.start()
  expect(f.requests).toHaveLength(1)
  const line = Buffer.from('{"id":0,"result":{"userAgent":"AI 🌲"}}\r\n')
  for (const byte of line) f.stdout.write(Buffer.from([byte]))
  expect(f.requests).toHaveLength(3)
  f.stderr.write('private startup text')
  f.stdout.write('{"method":"account/updated","params":{"private":"extra"}}\n')
  f.send(1, {
    account: { type: 'chatgpt', email: 'redacted@example.invalid', planType: 'private' },
    requiresOpenaiAuth: true,
  })
  f.send(2, {
    data: [
      { id: 'gpt-5.4', displayName: 'private label', description: 'private description' },
      { id: 'o3-mini' },
      { id: 'gpt-5.4' },
      { id: 'codex-mini-latest' },
      { id: 'gpt-5', hidden: true },
      { id: 'gpt-5-secret' },
      { id: 'sk-private' },
      { id: 'gpt-5\nprivate' },
      { id: 'name@example.invalid' },
      { id: 'untrusted-alias' },
      { id: 'C:/private' },
      { id: 'gpt-5-' + 'a'.repeat(80) },
      {},
      null,
    ],
    nextCursor: 'private cursor',
  })
  expect(await pending).toEqual({
    status: 'ready',
    auth: 'chatgpt',
    models: ['gpt-5.4', 'o3-mini', 'codex-mini-latest'],
    truncated: true,
  })
  expect(f.requests).toEqual([
    {
      method: 'initialize',
      id: 0,
      params: {
        clientInfo: {
          name: 'ai_studio',
          title: 'AI Studio',
          version: expect.any(String),
        },
      },
    },
    { method: 'initialized', params: {} },
    { method: 'account/read', id: 1, params: { refreshToken: false } },
    { method: 'model/list', id: 2, params: { limit: 20, includeHidden: false } },
  ])
  f.closed()
})

it('reports API key authentication independently from an empty or oversized model list', async () => {
  for (const count of [0, 23]) {
    const f = transport()
    const pending = f.start()
    f.initialize()
    f.send(1, { account: { type: 'apiKey' }, requiresOpenaiAuth: true })
    const data = Array.from({ length: count }, (_, n) => ({ id: 'gpt-5.' + n }))
    f.send(2, { data, nextCursor: null })
    expect(await pending).toEqual({
      status: 'ready',
      auth: 'apiKey',
      models: data.slice(0, 20).map((m) => m.id),
      truncated: count > 20,
    })
    f.closed()
  }
})

it('never requests sign-in or lists models without supported authentication', async () => {
  for (const [account, requiresOpenaiAuth, status] of [
    [null, true, 'signed-out'],
    [null, false, 'unavailable'],
    [{ type: 'amazonBedrock' }, false, 'unavailable'],
  ] as const) {
    const f = transport()
    const pending = f.start()
    f.initialize()
    f.send(1, { account, requiresOpenaiAuth })
    expect(await pending).toEqual({ status, auth: 'unknown', models: [], truncated: false })
    expect(f.requests).toHaveLength(3)
    f.closed()
  }
})

it('rejects invalid frames, wrong IDs, server requests and remote errors without logging their data', async () => {
  for (const line of [
    'not JSON',
    'null',
    '{"id":0,"result":[]}',
    '{"id":1,"result":{"userAgent":"out of order"}}',
    '{"id":0,"method":"account/chatgptAuthTokens/refresh","params":{}}',
    '{"id":0,"error":{"message":"private provider error"}}',
    '{"method":"error"}',
  ]) {
    const f = transport()
    const pending = f.start()
    f.stdout.write(line + '\n')
    expect(await pending).toEqual({
      status: 'failed',
      auth: 'unknown',
      models: [],
      truncated: false,
    })
    expect(f.requests).toHaveLength(1)
    f.closed()
  }
})

it('bounds incomplete lines, aggregate output, UTF-8 errors and notification floods', async () => {
  for (const bad of [
    (f: ReturnType<typeof transport>) => f.stdout.write(Buffer.alloc(256 * 1024 + 1)),
    (f: ReturnType<typeof transport>) => f.stderr.write(Buffer.alloc(512 * 1024 + 1)),
    (f: ReturnType<typeof transport>) => f.stdout.write(Buffer.from([0xff, 10])),
    (f: ReturnType<typeof transport>) => f.stdout.write('{"method":"notice"}\n'.repeat(129)),
  ]) {
    const f = transport()
    const pending = f.start()
    bad(f)
    expect((await pending).status).toBe('failed')
    f.closed()
  }
})

it('refuses repeated responses or malformed model lists even after a valid account check', async () => {
  for (const [id, result] of [
    [1, { account: { type: 'chatgpt' }, requiresOpenaiAuth: true }],
    [2, { data: 'private text' }],
  ] as const) {
    const f = transport()
    const pending = f.start()
    f.initialize()
    f.send(1, { account: { type: 'chatgpt' }, requiresOpenaiAuth: true })
    f.send(id, result)
    expect(await pending).toEqual({
      status: 'failed',
      auth: 'chatgpt',
      models: [],
      truncated: false,
    })
    expect(f.requests).toHaveLength(4)
    f.closed()
  }
})

it('cleans up early spawn and pipe failures and handles cancellation before or during the exchange', async () => {
  for (const key of ['child', 'stdin', 'stdout', 'stderr'] as const) {
    const f = transport()
    const pending = f.start()
    f[key].emit('error', Error('private native message'))
    expect((await pending).status).toBe('failed')
    f.closed()
  }
  for (const early of [true, false]) {
    const f = transport()
    if (early) f.controller.abort()
    const pending = f.start()
    f.controller.abort()
    expect((await pending).status).toBe('cancelled')
    expect(f.requests).toHaveLength(early ? 0 : 1)
    f.closed()
  }
})

it('applies one deadline to the whole check and clears it after a timeout', async () => {
  vi.useFakeTimers()
  const f = transport()
  const pending = f.start(100)
  await vi.advanceTimersByTimeAsync(90)
  f.initialize()
  await vi.advanceTimersByTimeAsync(10)
  expect((await pending).status).toBe('timeout')
  expect(vi.getTimerCount()).toBe(0)
  f.closed()
})
