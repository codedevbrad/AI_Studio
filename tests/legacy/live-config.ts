import type { ChildProcessWithoutNullStreams } from 'node:child_process'
import { createInterface } from 'node:readline'
import { object, trusted } from './live-policy'

// Codex merges empty tables with installed extensions. Only translate simple
// local extension identifiers to explicit per-process disable switches.
// Never retain settings, commands, URLs or authentication material.
export function extensionOverrides(config: unknown): string[] | undefined {
  if (!object(config) || !trusted({ ...config, mcp_servers: {}, plugins: {} })) return
  const flags: string[] = []
  for (const group of ['mcp_servers', 'plugins']) {
    const entries = config[group]
    if (entries == null) continue
    if (!object(entries)) return
    for (const [name, entry] of Object.entries(entries)) {
      if (!object(entry)) return
      if (entry.enabled === false) continue
      if (
        !/^[a-zA-Z0-9_-]+(?:@[a-zA-Z0-9_-]+)?$/.test(name) ||
        name.length > 128 ||
        flags.length >= 192
      )
        return
      flags.push('-c', group + '.' + name + '.enabled=false')
    }
  }
  return flags
}

// Config-only handshake. No thread or turn is possible on this connection.
export function readExtensionOverrides(
  child: ChildProcessWithoutNullStreams,
  cwd: string,
  signal: AbortSignal,
): Promise<string[] | undefined> {
  return new Promise((resolve) => {
    let done = false,
      initialized = false,
      bytes = 0,
      lines = 0
    const { stdin, stdout, stderr } = child
    const timer = setTimeout(fail, 10000)
    const sources = [child, stdin, stdout, stderr]
    for (const source of sources) source.on('error', fail)
    child.once('close', () => {
      fail()
      for (const source of sources) source.off('error', fail)
    })
    function count(chunk: Buffer) {
      bytes += chunk.length
      if (bytes > 512 * 1024) fail()
    }
    stdout.on('data', count)
    stderr.on('data', count)
    const reader = createInterface({ input: stdout, crlfDelay: Infinity })
    function fail() {
      finish()
    }
    function finish(flags?: string[]) {
      if (done) return
      done = true
      clearTimeout(timer)
      signal.removeEventListener('abort', fail)
      reader.close()
      stdin.destroy()
      stdout.destroy()
      stderr.destroy()
      try {
        if (
          !child.killed &&
          child.exitCode === null &&
          child.signalCode === null &&
          !child.kill('SIGKILL')
        )
          flags = undefined
      } catch {
        flags = undefined
      }
      resolve(flags)
    }
    function send(message: object) {
      if (done) return
      try {
        stdin.write(JSON.stringify(message) + '\n')
      } catch {
        fail()
      }
    }
    reader.on('error', fail)
    reader.on('close', fail)
    reader.on('line', (line) => {
      if (done) return
      try {
        const packet: unknown = JSON.parse(line)
        if (++lines > 128 || !object(packet) || 'error' in packet) return fail()
        if ('method' in packet) {
          if ('id' in packet || packet.method === 'error') fail()
          return
        }
        if (!object(packet.result)) return fail()
        if (!initialized && packet.id === 0 && typeof packet.result.userAgent === 'string') {
          initialized = true
          send({ method: 'initialized', params: {} })
          send({
            method: 'config/read',
            id: 1,
            params: { cwd, includeLayers: false, excludeOrigins: true },
          })
        } else if (initialized && packet.id === 1) finish(extensionOverrides(packet.result.config))
        else fail()
      } catch {
        fail()
      }
    })
    if (signal.aborted) return fail()
    signal.addEventListener('abort', fail, { once: true })
    send({
      method: 'initialize',
      id: 0,
      params: { clientInfo: { name: 'ai_studio', title: 'AI Studio', version: '0.1.0' } },
    })
  })
}
