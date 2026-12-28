import { readExtensionOverrides } from './live-config'
import { reviewArgs } from './live-protocol'
import { spawn } from 'node:child_process'
import { mkdtemp, realpath, rmdir } from 'node:fs/promises'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { executable, providerEnvironment } from './provider'
import { runLiveAdapter } from './live-adapter'
import type { LiveDriver } from './live-types'

export const launchReview: LiveDriver = async (input, emit, signal) => {
  let cwd: string | undefined
  let launched = false
  try {
    const file = await executable()
    if (signal.aborted) return { status: 'cancelled' }
    if (!file) return { status: 'failed' }
    cwd = await mkdtemp(join(await realpath(tmpdir()), 'ai-studio-review-'))
    if (signal.aborted) return { status: 'cancelled' }
    const start = (overrides: string[]) =>
      spawn(file, [...reviewArgs(), ...overrides], {
        cwd,
        env: providerEnvironment(),
        windowsHide: true,
        shell: false,
        stdio: 'pipe',
      })
    // The discovery process has no access to the employee brief. The live
    // process independently verifies the resulting policy before submission.
    const overrides = await readExtensionOverrides(start([]), cwd, signal)
    if (signal.aborted) return { status: 'cancelled' }
    if (!overrides) return { status: 'failed' }
    const child = start(overrides)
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
