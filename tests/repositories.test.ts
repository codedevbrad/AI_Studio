import { execFileSync } from 'node:child_process'
import { cp, mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { basename, dirname, join, resolve } from 'node:path'
import { afterAll, beforeAll, beforeEach, expect, it, vi } from 'vitest'
import { createWorkspace, isScaffold } from '../src/main/projects/workspace'
import type { RepositoryHost } from '../src/main/repositories/github'
import { repository } from '../src/main/repositories/service'
import { parseAction, parseRepo, safeText } from '../src/main/repositories/policy'
import type { Project } from '../src/shared/projects'

let temp: string
let seed: string
let project: Project
const target = 'octo/Meadow'
const origin = 'https://github.com/' + target + '.git'
const create = { type: 'create', owner: 'octo', name: 'Meadow', visibility: 'private' }
const connect = { type: 'connect', repo: origin }
const push = { type: 'push', repo: target }
const id = '93cb74d1-6ff2-4558-a173-1da68657a3f9'

function fixtureGit(...args: string[]) {
  const env = Object.fromEntries(Object.entries(process.env).filter(([key]) => !/^GIT_/i.test(key)))
  return execFileSync('git', ['-C', project.root!, '-c', 'core.hooksPath=/dev/null', ...args], {
    windowsHide: true,
    encoding: 'utf8',
    timeout: 5000,
    env: { ...env, GIT_ALLOW_PROTOCOL: '' },
  }).trim()
}

beforeAll(async () => {
  temp = await mkdtemp(join(tmpdir(), 'studio-scm-'))
  vi.stubEnv('HOME', temp)
  vi.stubEnv('XDG_CONFIG_HOME', join(temp, '.config'))
  await writeFile(join(temp, '.gitconfig'), '[user]\nname=Fixture\nemail=fixture@example.invalid\n')
  const workspace = await createWorkspace(temp, 'Meadow', id)
  expect(workspace.gitIssue).toBeNull()
  seed = workspace.root
}, 15000)

beforeEach(async () => {
  const copy = join(await mkdtemp(join(temp, 'local-')), 'Meadow')
  await cp(seed, copy, { recursive: true })
  project = {
    id,
    name: 'Meadow',
    description: '',
    root: copy,
    kind: 'workspace',
    descriptor: null,
    engine: null,
    paths: {},
    artwork: null,
    archived: false,
    createdAt: '',
    updatedAt: '',
    lastOpenedAt: null,
    gitIssue: null,
  }
})
afterAll(async () => {
  vi.unstubAllEnvs()
  if (temp && dirname(temp) === resolve(tmpdir()) && basename(temp).startsWith('studio-scm-')) {
    await rm(temp, { recursive: true, force: true, maxRetries: 3 })
  }
})

// Only disposable local Git runs during tests. These stand-ins cannot contact GitHub.
function fake() {
  const state = {
    exists: true,
    user: 'octo',
    visible: 'private',
    write: true,
    refs: '',
    allow: true,
  }
  const host: RepositoryHost = {
    gh: vi.fn(async (args: string[]) => {
      if (args[0] === '--version') return 'gh mock'
      if (args.includes('user')) return state.user
      if (args.includes('POST')) {
        state.exists = true
        state.visible = args.includes('private=true') ? 'private' : 'public'
        return ''
      }
      if (!state.exists) throw Object.assign(new Error('unavailable'), { stderr: 'HTTP 404' })
      return JSON.stringify({ name: target, visibility: state.visible, write: state.write })
    }),
    network: vi.fn(async (_root: string, args: string[]) => {
      if (args[0] === 'push') state.refs = args.at(-1)!.replace(':', '\t')
      return state.refs
    }),
    open: vi.fn(async () => {}),
    confirm: vi.fn(async () => state.allow),
    scaffold: isScaffold,
  }
  return { state, host }
}

it('validates requests, hides credentials, and limits links to exact GitHub repositories', () => {
  expect(parseRepo('git@github.com:octo/Meadow.git')).toBe(target)
  expect(parseRepo('ssh://git@github.com/octo/Meadow')).toBe(target)
  for (const repo of [
    'https://github.com.invalid/user/repo',
    'https://u:secret@github.com/user/repo',
    'owner/..',
    'owner/path?ref=1',
    'file:///tmp/git',
    '-x/name',
  ]) {
    expect(() => parseAction({ type: 'connect', repo })).toThrow()
  }
  for (const branch of ['../bad', 'a.lock', '--force', 'a//b', 'HEAD', 'a/.secret', 'refs:heads']) {
    expect(() => parseAction({ type: 'branch', branch })).toThrow()
  }
  expect(() => parseAction({ type: 'push', root: 'elsewhere' })).toThrow()
  expect(safeText('https://foo:secret@example.invalid ghp_example')).not.toContain('secret')
})

it('reports local, published, ahead, behind and diverged states from local refs only', async () => {
  const { host } = fake()
  fixtureGit('remote', 'add', 'origin', origin)
  const base = fixtureGit('rev-parse', 'HEAD')
  fixtureGit('commit', '--allow-empty', '-qm', 'Second')
  const second = fixtureGit('rev-parse', 'HEAD')
  const side = fixtureGit('commit-tree', 'HEAD^{tree}', '-p', base, '-m', 'Third')
  for (const [name, left, right] of [
    ['same', base, base],
    ['ahead', second, base],
    ['behind', base, second],
    ['different', second, side],
  ] as const) {
    fixtureGit('update-ref', 'refs/heads/' + name, left)
    fixtureGit('update-ref', 'refs/remotes/origin/' + name, right)
  }
  await writeFile(join(project.root!, 'draft.txt'), 'untracked')
  const result = await repository(project, { type: 'status' }, host)
  if (!result.ok) throw new Error(result.error)
  expect(result.info.branches.map((b) => b.state)).toEqual(
    expect.arrayContaining(['local', 'published', 'ahead', 'behind', 'diverged']),
  )
  expect(result.info.commits[0]?.subject).toBe('Second')
  expect(result.info.changes).toEqual([{ status: '??', path: 'draft.txt' }])
  expect(host.gh).not.toHaveBeenCalled()
  expect(host.network).not.toHaveBeenCalled()
  await repository(project, { type: 'branch', branch: 'same' }, host)
  expect(host.open).toHaveBeenCalledWith('https://github.com/octo/Meadow/tree/same')
  expect(await repository(project, { type: 'branch', branch: 'missing' }, host)).toMatchObject({
    ok: false,
  })
}, 20000)

it('checks GitHub credentials separately and never returns raw CLI errors', async () => {
  const { host } = fake()
  expect(await repository(null, { type: 'account' }, host)).toMatchObject({
    ok: true,
    info: { account: 'octo', cli: true },
  })
  expect(await repository(null, { type: 'check', repo: target }, host)).toMatchObject({
    ok: true,
    message: expect.stringContaining('Write access'),
  })
  host.gh = async () => {
    throw new Error('private content')
  }
  const reply = await repository(null, { type: 'account' }, host)
  expect(reply).toMatchObject({ ok: true, info: { cli: false, account: null } })
  expect(JSON.stringify(reply)).not.toContain('private content')
})

it('requires separately confirmed creation and publication and verifies the exact hash', async () => {
  const { host, state } = fake()
  state.exists = false
  state.allow = false
  expect(await repository(project, create, host)).toMatchObject({ ok: true, cancelled: true })
  expect(state.exists).toBe(false)
  state.allow = true
  const linked = await repository(project, create, host)
  expect(linked).toMatchObject({ ok: true, info: { origin: target } })
  expect(state.visible).toBe('private')
  expect(host.network).not.toHaveBeenCalled()
  const head = fixtureGit('rev-parse', 'HEAD')
  const branch = fixtureGit('branch', '--show-current')
  const result = await repository(project, { ...push, hash: head, branch }, host)
  expect(result).toMatchObject({ ok: true, info: { trackedBranches: [branch] } })
  expect(host.confirm).toHaveBeenCalledWith('Publish initial commit', expect.stringContaining(head))
  expect(host.network).toHaveBeenCalledWith(project.root, [
    'push',
    '--no-follow-tags',
    '--recurse-submodules=no',
    origin,
    head + ':refs/heads/' + branch,
  ])
  expect(await repository(project, push, host)).toMatchObject({
    ok: true,
    message: expect.stringContaining('already published'),
  })
  expect(vi.mocked(host.network).mock.calls.filter(([, args]) => args[0] === 'push')).toHaveLength(
    1,
  )
}, 30000)

it('blocks duplicates and supports connect instead while preserving an old origin', async () => {
  const { host, state } = fake()
  fixtureGit('remote', 'add', 'origin', 'https://example.invalid/old.git')
  expect(await repository(project, create, host)).toMatchObject({
    ok: false,
    error: expect.stringContaining('already exists'),
  })
  state.allow = false
  expect(await repository(project, connect, host)).toMatchObject({ ok: true, cancelled: true })
  expect(fixtureGit('remote', 'get-url', 'origin')).toContain('example.invalid')
  state.allow = true
  expect(await repository(project, connect, host)).toMatchObject({
    ok: true,
    info: { origin: target },
  })
  expect(fixtureGit('remote')).toMatch(/studio-previous-/)
  expect(host.confirm).toHaveBeenCalledWith('Replace origin', expect.stringContaining(target))
}, 20000)

it('requires an explicit public choice and aborts if the account changes', async () => {
  const { host, state } = fake()
  state.exists = false
  host.confirm = async () => {
    state.user = 'someone'
    return true
  }
  expect(await repository(project, { ...create, visibility: 'public' }, host)).toMatchObject({
    ok: false,
  })
  expect(state.exists).toBe(false)
  state.user = 'octo'
  host.confirm = vi.fn(async () => true)
  expect(await repository(project, { ...create, visibility: 'public' }, host)).toMatchObject({
    ok: true,
  })
  expect(host.confirm).toHaveBeenCalledWith(
    'Create repository',
    expect.stringContaining('Visibility: public'),
  )
  expect(state.visible).toBe('public')
}, 15000)

it('rejects unrelated histories, imported games, pending changes and stale expected branches', async () => {
  const { host, state } = fake()
  state.refs = 'a'.repeat(40) + '\trefs/heads/main'
  expect(await repository(project, connect, host)).toMatchObject({
    ok: false,
    error: expect.stringContaining('shared history'),
  })
  expect(fixtureGit('remote')).toBe('')
  fixtureGit('remote', 'add', 'origin', origin)
  expect(await repository(project, push, host)).toMatchObject({
    ok: false,
    error: expect.stringContaining('history'),
  })
  state.refs = ''
  expect(await repository({ ...project, kind: 'import' }, push, host)).toMatchObject({ ok: false })
  expect(await repository(project, { ...push, branch: 'missing' }, host)).toMatchObject({
    ok: false,
  })
  await writeFile(join(project.root!, 'pending.txt'), 'changes')
  expect(await repository(project, push, host)).toMatchObject({ ok: false })
  expect(host.confirm).not.toHaveBeenCalled()
}, 25000)

it('stops if the local commit changes during the final native confirmation', async () => {
  fixtureGit('remote', 'add', 'origin', origin)
  const { host, state } = fake()
  host.confirm = async () => {
    fixtureGit('commit', '--allow-empty', '-qm', 'Changed')
    return true
  }
  expect(await repository(project, push, host)).toMatchObject({ ok: false })
  expect(state.refs).toBe('')
}, 15000)

it('does not read a repository outside the game root or apply custom URL rewrites', async () => {
  const { host } = fake()
  expect(await repository(project, { type: 'status', root: 'elsewhere' }, host)).toMatchObject({
    ok: false,
  })
  const child = join(project.root!, 'nested')
  await mkdir(child)
  expect(
    await repository({ ...project, root: child, kind: 'import' }, { type: 'status' }, host),
  ).toMatchObject({ ok: true, info: { git: false } })
  fixtureGit('config', 'url.https://example.invalid/.insteadof', 'https://github.com/')
  expect(await repository(project, connect, host)).toMatchObject({ ok: false })
  expect(host.gh).not.toHaveBeenCalled()
})

it('recognizes LFS attributes without running local filter commands', async () => {
  const { host } = fake()
  fixtureGit('config', 'filter.lfs.required', 'true')
  fixtureGit('config', 'filter.lfs.clean', 'unavailable-fixture-command')
  await writeFile(join(project.root!, '.gitattributes'), '*.uasset filter=lfs\n')
  expect(await repository(project, { type: 'status' }, host)).toMatchObject({
    ok: true,
    info: { git: true, lfsConfigured: true },
  })
  expect(host.network).not.toHaveBeenCalled()
})
