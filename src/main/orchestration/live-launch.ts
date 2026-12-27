import { textOnly } from './live-policy'
import { spawn } from 'node:child_process'
import { mkdtemp, realpath, rmdir } from 'node:fs/promises'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { executable, providerEnvironment } from './provider'
import { runLiveAdapter } from './live-adapter'
import type { LiveDriver } from './live-types'

// No renderer- or game-controlled values can become flags, paths or environment.
export function reviewArgs() {
  const config = [
    'sandbox_mode="read-only"',
    'approval_policy="never"',
    'model_provider="openai"',
    'web_search="disabled"',
    'project_doc_max_bytes=0',
    'agents.enabled=false',
    'mcp_servers={}',
    'plugins={}',
    ...Object.entries(textOnly.features).map(
      ([key, value]) => 'features.' + key + '=' + String(value),
    ),
  ]
  return ['app-server', '--listen', 'stdio://', ...config.flatMap((value) => ['-c', value])]
}

export const launchReview: LiveDriver = async (input, emit, signal) => {
  let cwd: string | undefined
  let launched = false
  try {
    const file = await executable()
    if (signal.aborted) return { status: 'cancelled' }
    if (!file) return { status: 'failed' }
    cwd = await mkdtemp(join(await realpath(tmpdir()), 'ai-studio-review-'))
    if (signal.aborted) return { status: 'cancelled' }
    const child = spawn(file, reviewArgs(), {
      cwd,
      env: providerEnvironment(),
      windowsHide: true,
      shell: false,
      stdio: 'pipe',
    })
    launched = true
    try {
      return await runLiveAdapter(child, { ...input, cwd }, emit, signal)
    } finally {
      if (!child.killed && child.exitCode === null && child.signalCode === null) child.kill()
    }
  } catch {
    return { status: launched ? 'unknown' : 'failed' }
  } finally {
    // Never traverse unexpected files or remove a game or a parent folder.
    if (cwd) await rmdir(cwd).catch(() => {})
  }
}
