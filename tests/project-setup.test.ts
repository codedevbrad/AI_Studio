import { describe, expect, it, vi } from 'vitest'
import type { SetupOptions, SetupStep } from '../src/shared/projects'
import type { RepositoryReply, RepositoryInfo, RepositoryAction } from '../src/shared/repositories'
import {
  continueSetup,
  initialSetup,
  settingsFor,
  sourceError,
  suggestedRepo,
} from '../src/renderer/src/features/projects/setup'

const create: SetupOptions = {
  ...initialSetup,
  owner: 'octo',
  repo: 'Summit',
  remote: 'create',
  push: true,
}
const game = (step: SetupStep = 'remote') => ({
  id: 'game-id',
  kind: 'workspace' as const,
  root: 'test-game',
  setup: create,
  setupStep: step,
})

function result(extra: Partial<RepositoryInfo> = {}, cancelled = false): RepositoryReply {
  return {
    ok: true,
    cancelled,
    message: '',
    info: {
      git: true,
      branch: 'develop',
      head: 'abcdef123',
      origin: null,
      hasOrigin: false,
      localBranches: [],
      trackedBranches: [],
      branches: [],
      changes: [],
      commits: [],
      lfs: false,
      lfsConfigured: false,
      warning: null,
      cli: true,
      account: 'octo',
      accountError: null,
      ...extra,
    },
  }
}
const connected = { origin: 'octo/Summit', hasOrigin: true }
function bridge() {
  return {
    repository: vi.fn<(id: string, action: RepositoryAction) => Promise<RepositoryReply>>(),
  }
}
describe('project wizard draft', () => {
  it('starts local and private on develop', () => {
    expect(initialSetup).toMatchObject({
      branch: 'develop',
      remote: 'later',
      visibility: 'private',
      push: false,
    })
    expect(suggestedRepo('  Sky Trail  ')).toBe('Sky-Trail')
  })
  it('drops stale external actions when switching to local', () => {
    const changed = settingsFor('workspace', {
      ...create,
      visibility: 'public',
      remote: 'later',
      url: 'example/path',
    })
    expect(changed).toEqual(initialSetup)
  })
  it('imports cannot request publication of game history', () => {
    const imported = settingsFor('import', {
      ...create,
      remote: 'connect',
      url: 'https://github.com/octo/Summit.git/',
    })
    expect(imported).toMatchObject({ url: 'octo/Summit', owner: '', repo: '', push: false })
    expect(sourceError(imported)).toBeNull()
  })
  it.each(['HEAD', '-force', 'bad..branch', 'feature/path', 'foo.lock', 'bad.', ''])(
    'rejects branch %s',
    (branch) => {
      expect(sourceError({ ...initialSetup, branch })).toMatch(/branch/)
    },
  )
  it.each([
    'https://example.com/user/repo',
    'org/..',
    'name-/game',
    'name/Game.git.git',
    'org/game?info=anything',
    'a/b/c',
  ])('rejects ambiguous destination %s', (url) => {
    expect(sourceError({ ...create, remote: 'connect', url })).toMatch(/GitHub/)
  })
})

describe('setup recovery with simulated desktop responses', () => {
  it('does not mutate an unprovisioned plan or completed setup', async () => {
    const api = bridge()
    expect(await continueSetup({ ...game(), kind: 'plan', root: null }, api)).toBeNull()
    expect(await continueSetup(game('done'), api)).toBeNull()
    expect(api.repository).not.toHaveBeenCalled()
  })
  it('finishes local setup without requesting a repository action', async () => {
    const api = bridge()
    expect(await continueSetup({ ...game(), setup: initialSetup }, api)).toBe('done')
    expect(api.repository).not.toHaveBeenCalled()
  })
  it('refuses to create a remote before Git setup', async () => {
    const api = bridge()
    api.repository.mockResolvedValueOnce(result({ git: false }))
    await expect(continueSetup(game(), api)).rejects.toThrow('Initialize Git')
    expect(api.repository).toHaveBeenCalledTimes(1)
  })
  it('creates a private remote then waits for a separate publish action', async () => {
    const api = bridge()
    api.repository.mockResolvedValueOnce(result()).mockResolvedValueOnce(result(connected))
    expect(await continueSetup(game(), api)).toBe('push')
    expect(api.repository.mock.calls).toEqual([
      ['game-id', { type: 'status' }],
      ['game-id', { type: 'create', owner: 'octo', name: 'Summit', visibility: 'private' }],
    ])
  })
  it('resumes after a lost database reply without duplicating the remote', async () => {
    const api = bridge()
    api.repository.mockResolvedValueOnce(result(connected))
    expect(await continueSetup(game(), api)).toBe('push')
    expect(api.repository).toHaveBeenCalledTimes(1)
  })
  it('can connect instead of creating if the remote exists but is unlinked', async () => {
    const api = bridge()
    api.repository.mockResolvedValueOnce(result()).mockResolvedValueOnce(result(connected))
    expect(await continueSetup(game(), api, true)).toBe('push')
    expect(api.repository).toHaveBeenLastCalledWith('game-id', {
      type: 'connect',
      repo: 'octo/Summit',
    })
  })
  it('does not advance if GitHub creation fails or is declined', async () => {
    const api = bridge()
    api.repository
      .mockResolvedValueOnce(result())
      .mockResolvedValueOnce({ ok: false, error: 'Signed out' })
    await expect(continueSetup(game(), api)).rejects.toThrow('Signed out')
    api.repository.mockResolvedValueOnce(result()).mockResolvedValueOnce(result({}, true))
    expect(await continueSetup(game(), api)).toBeNull()
  })
  it.each([{ origin: 'octo/other' }, { branch: 'main' }, { head: null }])(
    'blocks publication if destination changed %s',
    async (change) => {
      const api = bridge()
      api.repository.mockResolvedValueOnce(result({ ...connected, ...change }))
      await expect(continueSetup(game('push'), api)).rejects.toThrow('Source Control')
      expect(api.repository).toHaveBeenCalledTimes(1)
    },
  )
  it('pins the original game, destination, branch and commit, then honors cancellation', async () => {
    const api = bridge()
    api.repository
      .mockResolvedValueOnce(result(connected))
      .mockResolvedValueOnce(result(connected, true))
    expect(await continueSetup(game('push'), api)).toBeNull()
    expect(api.repository).toHaveBeenLastCalledWith('game-id', {
      type: 'push',
      repo: 'octo/Summit',
      branch: 'develop',
      hash: 'abcdef123',
    })
  })
  it('skips a previously confirmed and published branch', async () => {
    const api = bridge()
    api.repository.mockResolvedValueOnce(
      result({
        ...connected,
        branches: [{ name: 'develop', state: 'published', ahead: 0, behind: 0 }],
      }),
    )
    expect(await continueSetup(game('push'), api)).toBe('done')
    expect(api.repository).toHaveBeenCalledTimes(1)
  })
  it('reports a created, unlinked repository when connection was declined', async () => {
    const api = bridge()
    const message = 'Repository created. Connection cancelled.'
    const response = result({}, true)
    if (!response.ok) throw new Error('Unexpected mock result')
    api.repository.mockResolvedValueOnce(result()).mockResolvedValueOnce({ ...response, message })
    await expect(continueSetup(game(), api)).rejects.toThrow(message)
  })
  it('retains the push step after failure and completes on an approved retry', async () => {
    const api = bridge()
    api.repository
      .mockResolvedValueOnce(result(connected))
      .mockResolvedValueOnce({ ok: false, error: 'No write permission' })
    await expect(continueSetup(game('push'), api)).rejects.toThrow('No write permission')
    api.repository.mockResolvedValueOnce(result(connected)).mockResolvedValueOnce(result(connected))
    expect(await continueSetup(game('push'), api)).toBe('done')
  })
  it('never publishes an imported game even when a plan had requested a push', async () => {
    const api = bridge()
    api.repository.mockResolvedValueOnce(result(connected))
    expect(await continueSetup({ ...game(), kind: 'import' }, api)).toBe('done')
    expect(api.repository).toHaveBeenCalledTimes(1)
  })
})
