import type { ChildProcessWithoutNullStreams } from 'node:child_process'
import { isModelId, type ProviderCheck } from '../../src/shared/orchestration.ts'

const limit = 20
const clientInfo = { name: 'ai_studio', title: 'AI Studio', version: '0.1.0' }
// Fixed stable App Server messages only. Neither side can choose another method.
const messages = [
  { method: 'initialize', id: 0, params: { clientInfo } },
  { method: 'initialized', params: {} },
  { method: 'account/read', id: 1, params: { refreshToken: false } },
  { method: 'model/list', id: 2, params: { limit, includeHidden: false } },
].map((message) => JSON.stringify(message) + '\n')

function object(value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === 'object' && !Array.isArray(value)
}

function modelIds(data: unknown[]) {
  const models = new Set<string>()
  for (const entry of data.slice(0, limit)) {
    if (!object(entry) || (entry.hidden !== undefined && entry.hidden !== false)) continue
    if (isModelId(entry.id)) models.add(entry.id)
  }
  return [...models]
}

export function probeCodex(
  child: ChildProcessWithoutNullStreams,
  signal: AbortSignal,
  timeoutMs = 10_000,
): Promise<ProviderCheck> {
  return new Promise((resolve) => {
    const { stdin, stdout, stderr } = child
    const line = Buffer.alloc(256 * 1024)
    const decoder = new TextDecoder('utf-8', { fatal: true })
    let auth: ProviderCheck['auth'] = 'unknown'
    let expected = 0
    let used = 0
    let bytes = 0
    let lines = 0
    let done = false
    const timer = setTimeout(() => finish('timeout'), timeoutMs)
    const fail = () => finish('failed')
    const cancel = () => finish('cancelled')

    function finish(status: ProviderCheck['status'], models: string[] = [], truncated = false) {
      if (done) return
      done = true
      clearTimeout(timer)
      signal.removeEventListener('abort', cancel)
      stdout.off('data', read)
      stderr.off('data', discard)
      stdout.off('end', fail)
      line.fill(0)
      // Keep error handlers through close. Even an aborted spawn can emit
      // ENOENT or EPIPE on the next tick. Never forward those errors.
      stdin.destroy()
      stdout.destroy()
      stderr.destroy()
      if (child.exitCode === null && child.signalCode === null && !child.killed) {
        try {
          if (!child.kill('SIGKILL')) status = 'failed'
        } catch {
          status = 'failed'
        }
      }
      resolve({
        status,
        auth,
        models: status === 'ready' ? models : [],
        truncated: status === 'ready' && truncated,
      })
    }

    function send(index: number) {
      if (done) return
      try {
        stdin.write(messages[index]!)
      } catch {
        fail()
      }
    }

    function response(packet: unknown) {
      if (!object(packet) || 'error' in packet) return fail()
      if ('method' in packet) {
        // Ignore notifications, refuse server requests (including approvals).
        if ('id' in packet || typeof packet.method !== 'string' || packet.method === 'error') fail()
        return
      }
      const { id, result } = packet
      if (id !== expected || !object(result)) return fail()
      if (id === 0) {
        if (typeof result.userAgent !== 'string' || !result.userAgent) return fail()
        expected = 1
        send(1)
        send(2)
      } else if (id === 1) {
        const account = result.account
        if (account === null)
          return finish(result.requiresOpenaiAuth === false ? 'unavailable' : 'signed-out')
        if (!object(account) || typeof account.type !== 'string') return fail()
        if (account.type !== 'chatgpt' && account.type !== 'apiKey') return finish('unavailable')
        auth = account.type
        expected = 2
        send(3)
      } else {
        if (!Array.isArray(result.data)) return fail()
        const more = typeof result.nextCursor === 'string' && result.nextCursor.length > 0
        finish('ready', modelIds(result.data), more || result.data.length > limit)
      }
    }

    function discard(chunk: Buffer | string) {
      bytes += Buffer.byteLength(chunk)
      if (bytes > 512 * 1024) fail()
    }

    function read(input: Buffer | string) {
      discard(input)
      if (done) return
      const chunk = typeof input === 'string' ? Buffer.from(input) : input
      // Bound even an unterminated line. Decode once, after possible splits
      // inside a UTF-8 character. Stderr counts against the same total budget.
      try {
        for (let start = 0; !done && start < chunk.length;) {
          const end = chunk.indexOf(10, start)
          const stop = end < 0 ? chunk.length : end
          if (used + stop - start > line.length) return fail()
          used += chunk.copy(line, used, start, stop)
          if (end < 0) return
          if (++lines > 128) return fail()
          const text = decoder.decode(line.subarray(0, used))
          used = 0
          start = end + 1
          response(JSON.parse(text))
        }
      } catch {
        fail()
      }
    }

    const sources = [child, stdin, stdout, stderr]
    for (const source of sources) source.on('error', fail)
    child.once('close', () => {
      fail()
      for (const source of sources) source.off('error', fail)
    })
    stdout.on('end', fail)
    stdout.on('data', read)
    stderr.on('data', discard)
    signal.addEventListener('abort', cancel, { once: true })
    if (signal.aborted) cancel()
    else send(0)
  })
}
