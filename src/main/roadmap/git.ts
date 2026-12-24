import { execFile } from 'node:child_process'
import { isAbsolute, join } from 'node:path'
import { promisify } from 'node:util'
import type { BranchReport } from '../../shared/roadmap'

const run = promisify(execFile)
const studioOrigin =
  /^(?:https:\/\/github\.com(?::443)?\/|ssh:\/\/git@github\.com(?::22)?\/|git@github\.com:)codedevbrad\/AI_Studio(?:\.git)?\/?$/i

// Always use the studio checkout's own metadata, never an enclosing repo or a selected game.
async function readGit(root: string, ...args: string[]) {
  const env = Object.fromEntries(Object.entries(process.env).filter(([key]) => !/^GIT_/i.test(key)))
  const { stdout } = await run(
    'git',
    [
      '--git-dir=' + join(root, '.git'),
      '--no-optional-locks',
      '-c',
      'core.hooksPath=/dev/null',
      '-c',
      'core.fsmonitor=false',
      ...args,
    ],
    {
      env: { ...env, GIT_TERMINAL_PROMPT: '0', GIT_NO_LAZY_FETCH: '1', GIT_ALLOW_PROTOCOL: '' },
      windowsHide: true,
      timeout: 3000,
      maxBuffer: 256 * 1024,
    },
  )
  return stdout.replace(/\r?\n$/, '')
}

export async function readBranches(root: string, names: string[]): Promise<BranchReport> {
  const branches = Object.fromEntries(names.map((name) => [name, { local: false, tracked: false }]))
  const unavailable = { available: false, originMatches: false, branches }
  if (!isAbsolute(root)) return unavailable
  try {
    // Two local queries for the whole roadmap. A tracking ref is evidence from the last sync only.
    const [listing, origin] = await Promise.all([
      readGit(root, 'for-each-ref', '--format=%(refname)', 'refs/heads', 'refs/remotes/origin'),
      readGit(root, 'remote', 'get-url', '--all', 'origin').catch(() => ''),
    ])
    const refs = new Set(listing.split(/\r?\n/))
    const originMatches = studioOrigin.test(origin)
    for (const name of names) {
      branches[name] = {
        local: refs.has('refs/heads/' + name),
        tracked: originMatches && refs.has('refs/remotes/origin/' + name),
      }
    }
    return { available: true, originMatches, branches }
  } catch {
    return unavailable
  }
}
