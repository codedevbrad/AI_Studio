import { execFileSync } from 'node:child_process'
import { mkdir, mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { basename, dirname, join, resolve } from 'node:path'
import { afterAll, afterEach, beforeAll, expect, it, vi } from 'vitest'
import { readBranches } from '../src/main/roadmap/git'

let root: string
const names = ['phase-one', 'phase-two', 'phase-three', 'phase-four']
const origin = 'https://github.com/codedevbrad/AI_Studio.git'

function git(...args: string[]) {
  const env = Object.fromEntries(Object.entries(process.env).filter(([key]) => !/^GIT_/i.test(key)))
  execFileSync(
    'git',
    [
      '-C',
      root,
      '-c',
      'core.hooksPath=/dev/null',
      '-c',
      'commit.gpgSign=false',
      '-c',
      'user.name=Roadmap Fixture',
      '-c',
      'user.email=fixture@example.invalid',
      ...args,
    ],
    {
      env: { ...env, GIT_ALLOW_PROTOCOL: '', GIT_TERMINAL_PROMPT: '0' },
      windowsHide: true,
      timeout: 5000,
    },
  )
}

beforeAll(async () => {
  root = await mkdtemp(join(tmpdir(), 'studio-roadmap-'))
  git('init', '-q', '--initial-branch=phase-one', '--template=')
  git('commit', '-qm', 'Fixture', '--allow-empty')
  git('update-ref', 'refs/heads/phase-two', 'HEAD')
  git('update-ref', 'refs/remotes/origin/phase-one', 'HEAD')
  git('update-ref', 'refs/remotes/origin/phase-three', 'HEAD')
  git('update-ref', 'refs/remotes/other/phase-four', 'HEAD')
  git('pack-refs', '--all', '--prune')
}, 15000)

afterEach(() => vi.unstubAllEnvs())

afterAll(async () => {
  if (root && dirname(root) === resolve(tmpdir()) && basename(root).startsWith('studio-roadmap-')) {
    await rm(root, { recursive: true, force: true, maxRetries: 3 })
  }
})

it('reports local branches without a configured origin', async () => {
  const report = await readBranches(root, names)
  expect(report.available).toBe(true)
  expect(report.originMatches).toBe(false)
  expect(report.branches['phase-one']).toEqual({ local: true, tracked: false })
})

it.each([
  origin,
  'git@github.com:codedevbrad/AI_Studio.git',
  'ssh://git@github.com/codedevbrad/AI_Studio',
])('reports exact packed refs for %s, ignoring inherited Git targets', async (url) => {
  git('config', 'remote.origin.url', url)
  vi.stubEnv('GIT_DIR', join(root, 'missing'))
  vi.stubEnv('GIT_NAMESPACE', 'unrelated')
  expect(await readBranches(root, names)).toEqual({
    available: true,
    originMatches: true,
    branches: {
      'phase-one': { local: true, tracked: true },
      'phase-two': { local: true, tracked: false },
      'phase-three': { local: false, tracked: true },
      'phase-four': { local: false, tracked: false },
    },
  })
})

it.each([
  'https://github.com/elsewhere/AI_Studio',
  'https://github.com.example.org/codedevbrad/AI_Studio',
  origin + '.backup',
])('never advertises origin refs from %s', async (url) => {
  git('config', 'remote.origin.url', url)
  const report = await readBranches(root, names)
  expect(report.originMatches).toBe(false)
  expect(report.branches['phase-one']).toEqual({ local: true, tracked: false })
})

it('does not inherit the enclosing checkout when Git metadata is missing', async () => {
  const child = join(root, 'nested')
  await mkdir(child)
  expect(await readBranches(child, ['phase-one'])).toEqual({
    available: false,
    originMatches: false,
    branches: { 'phase-one': { local: false, tracked: false } },
  })
})
