import { spawn } from 'node:child_process'
import { readdir, realpath } from 'node:fs/promises'
import { win32 } from 'node:path'
import type {
  ProviderCheck,
  ProviderMode,
  ProviderReply,
  ProviderState,
} from '../../shared/orchestration'
import { probeCodex } from './probe.ts'

type Settings = {
  getSetting(key: string): string | null
  setSetting(key: string, value: string): void
}
const key = 'orchestration:mode'
export function providerMode(db: Pick<Settings, 'getSetting'>): ProviderMode {
  const saved = db.getSetting(key)
  return saved === 'manual' || saved === 'codex' ? saved : 'disabled'
}

// Never start a shim, a relative program or a binary chosen by a game or renderer.
const packageName = /^OpenAI\.Codex_\d+\.\d+\.\d+\.\d+_(x64|arm64)__2p2nqsd0c76g0$/i
const apps = 'C:\\Program Files\\WindowsApps'
export function supportedDirectory(candidate: string) {
  const parent = win32.dirname(win32.dirname(candidate))
  return (
    packageName.test(win32.basename(parent)) &&
    win32.dirname(parent).toLowerCase() === apps.toLowerCase() &&
    candidate.toLowerCase() === win32.join(parent, 'app', 'resources').toLowerCase()
  )
}
export async function executable() {
  if (process.platform !== 'win32') return null
  const candidates = (process.env.PATH ?? '').split(';').filter(supportedDirectory)
  const packages = await readdir(apps).catch(() => [] as string[])
  for (const name of packages
    .filter((n) => packageName.test(n))
    .sort((a, b) => b.localeCompare(a, 'en', { numeric: true })))
    candidates.push(win32.join(apps, name, 'app', 'resources'))
  for (const dir of new Set(candidates)) {
    const file = await realpath(win32.join(dir, 'codex.exe')).catch(() => null)
    if (
      file &&
      supportedDirectory(win32.dirname(file)) &&
      win32.basename(file).toLowerCase() === 'codex.exe'
    )
      return file
  }
  return null
}
function empty(status: ProviderCheck['status']): ProviderCheck {
  return { status, auth: 'unknown', models: [], truncated: false }
}
async function diagnose(signal: AbortSignal): Promise<ProviderCheck> {
  const file = await executable()
  if (signal.aborted) return empty('cancelled')
  if (!file) return empty('unavailable')
  const cwd = win32.dirname(file)
  const env = providerEnvironment()
  return probeCodex(
    spawn(file, ['app-server', '--listen', 'stdio://'], {
      cwd,
      env,
      windowsHide: true,
      shell: false,
      stdio: 'pipe',
    }),
    signal,
  )
}
export function providerEnvironment() {
  const env: NodeJS.ProcessEnv = {}
  for (const key of [
    'SystemRoot',
    'USERPROFILE',
    'APPDATA',
    'LOCALAPPDATA',
    'TEMP',
    'TMP',
    'ProgramData',
    'ProgramFiles',
  ])
    env[key] = process.env[key]
  env.Path = win32.join(process.env.SystemRoot ?? 'C:\\Windows', 'System32')
  return env
}
const invalid = { ok: false, error: 'Invalid provider request.' } as const
export class ProviderController {
  private closed = false
  private active: AbortController | null = null
  private last: ProviderState['last'] = null
  private readonly check: typeof diagnose
  constructor(check = diagnose) {
    this.check = check
  }
  close() {
    this.closed = true
    this.active?.abort()
  }
  async request(db: Settings, action: unknown): Promise<ProviderReply> {
    try {
      if (
        this.closed ||
        !action ||
        typeof action !== 'object' ||
        !Object.hasOwn(action, 'type') ||
        !('type' in action)
      )
        return invalid
      if (Object.keys(action).length !== (action.type === 'set' ? 2 : 1)) return invalid
      switch (action.type) {
        case 'read':
          break
        case 'set': {
          if (
            !('mode' in action) ||
            (action.mode !== 'disabled' && action.mode !== 'manual' && action.mode !== 'codex')
          )
            return invalid
          if (action.mode === 'codex' && (this.active || this.last?.status !== 'ready'))
            return { ok: false, error: 'Check the Codex connection first.' }
          db.setSetting(key, action.mode)
          break
        }
        case 'cancel':
          this.active?.abort()
          break
        case 'check': {
          if (this.active) return { ok: false, error: 'A connection check is already running.' }
          const controller = new AbortController()
          this.active = controller
          let result: ProviderCheck
          try {
            result = await this.check(controller.signal)
          } catch {
            result = empty('failed')
          } finally {
            this.active = null
          }
          if (this.closed) return invalid
          this.last = {
            ...(controller.signal.aborted ? empty('cancelled') : result),
            checkedAt: new Date().toISOString(),
          }
          break
        }
        default:
          return invalid
      }
      return {
        ok: true,
        state: {
          mode: providerMode(db),
          checking: !!this.active,
          last: this.last,
          dispatch: false,
        },
      }
    } catch {
      return { ok: false, error: 'Provider settings are unavailable. Reopen the studio and retry.' }
    }
  }
}
