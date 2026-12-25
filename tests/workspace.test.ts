import { execFileSync } from 'node:child_process'
import { existsSync } from 'node:fs'
import { mkdir, mkdtemp, readFile, realpath, rm, symlink, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { basename, dirname, join, normalize, resolve } from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createWorkspace, setupGit, workspaceDestination } from '../src/main/projects/workspace'

let temp: string
let games: string
const identity = '[user]\nname = Studio Fixture\nemail = fixture@example.invalid\n'

function git(folder: string, ...args: string[]) {
  const env = Object.fromEntries(Object.entries(process.env).filter(([key]) => !/^GIT_/i.test(key)))
  return execFileSync('git', ['-C', folder, ...args], {
    encoding: 'utf8',
    env,
    windowsHide: true,
  }).trim()
}

beforeEach(async () => {
  temp = await mkdtemp(join(tmpdir(), 'ai-studio-workspace-'))
  games = join(temp, 'My Games')
  await mkdir(games)
  // Isolate identity and configuration. Tests never modify the developer's Git settings.
  vi.stubEnv('HOME', temp)
  vi.stubEnv('XDG_CONFIG_HOME', join(temp, '.config'))
  await writeFile(join(temp, '.gitconfig'), identity)
})

afterEach(async () => {
  vi.unstubAllEnvs()
  if (dirname(temp) === resolve(tmpdir()) && basename(temp).startsWith('ai-studio-workspace-')) {
    await rm(temp, { recursive: true, force: true, maxRetries: 3 })
  }
})

it('keeps the initial creative brief readable locally and outside the scaffold commit', async () => {
  const { root, gitIssue } = await createWorkspace(games, 'Tides', 'id', undefined, {
    description: 'Explore the reefs.',
    overview: { genre: 'Diving', perspective: '', multiplayer: '', artStyle: '', platform: 'PC', worldType: '' },
  })
  expect(gitIssue).toBeNull()
  const path = '.ai-studio/local/GAME.md'
  const brief = await readFile(join(root, path), 'utf8')
  expect(brief).toContain('Game genre — Diving')
  expect(brief).toContain('Explore the reefs.')
  expect(git(root, 'check-ignore', path)).toBe(path)
  expect(git(root, 'ls-files', '--', path)).toBe('')
  expect(git(root, 'status', '--porcelain')).toBe('')
})

describe('safe game locations', () => {
  it('rejects unsafe, ambiguous and Windows-reserved names', () => {
    for (const name of [
      '',
      '.',
      '..',
      '.git',
      '../Outside',
      '..\\Outside',
      'C:\\Game',
      'bad:game',
      'Game.',
      ' Game',
      'Game ',
      'A\nB',
      'world?',
      'CoN',
      'NUL.md',
      'COM1',
      'LPT2.sav',
      'con .txt',
    ]) {
      expect(() => workspaceDestination(games, name), name).toThrow()
    }
    expect(() => workspaceDestination('relative', 'Game')).toThrow()
  })

  it('rejects a parent inside a repository including a junction to that parent', async () => {
    git(games, 'init', '-q')
    const inner = join(games, 'nested')
    const link = join(temp, 'alias')
    await mkdir(inner)
    await symlink(inner, link, 'junction')
    await expect(createWorkspace(inner, 'Game', 'id')).rejects.toThrow(/outside/)
    await expect(createWorkspace(link, 'Game', 'id')).rejects.toThrow(/outside/)
    expect(existsSync(join(inner, 'Game'))).toBe(false)
  })

  it('refuses Git setup when the registered root now redirects to another folder', async () => {
    const redirected = join(games, 'moved')
    const target = join(temp, 'other')
    await mkdir(target)
    await symlink(target, redirected, 'junction')
    expect(await setupGit(redirected, 'import')).toMatch(/redirected/)
    expect(existsSync(join(target, '.git'))).toBe(false)
  })

  it('refuses to change an existing folder', async () => {
    const root = join(games, 'Existing')
    await mkdir(root)
    await writeFile(join(root, 'README.md'), 'original')
    await expect(createWorkspace(games, 'Existing', 'id')).rejects.toThrow(/already exists/)
    expect(await readFile(join(root, 'README.md'), 'utf8')).toBe('original')
    expect(existsSync(join(root, '.git'))).toBe(false)
  })
})

describe('game workspace creation', () => {
  it('gives sibling games independent history, relative manifest paths and isolated source assets', async () => {
    const first = await createWorkspace(games, '星 Cloud', 'first')
    const second = await createWorkspace(games, 'Valley', 'second')
    expect(existsSync(join(games, '.git'))).toBe(false)
    for (const [game, id] of [
      [first, 'first'],
      [second, 'second'],
    ] as const) {
      expect(game.gitIssue).toBeNull()
      expect(normalize(git(game.root, 'rev-parse', '--show-toplevel'))).toBe(
        await realpath(game.root),
      )
      expect(git(game.root, 'status', '--porcelain')).toBe('')
      expect(git(game.root, 'rev-list', '--count', 'HEAD')).toBe('1')
      expect(git(game.root, 'remote')).toBe('')
      expect(git(game.root, 'show', 'HEAD:AGENTS.md')).toContain(basename(game.root))
      const manifest = JSON.parse(git(game.root, 'show', 'HEAD:.ai-studio/project.json'))
      expect(manifest.id).toBe(id)
      expect(manifest.paths).toMatchObject({ assets: 'Assets', unreal: 'Unreal', builds: 'Builds' })
      for (const [key, absolute] of Object.entries(game.paths)) {
        expect(join(game.root, manifest.paths[key])).toBe(absolute)
        expect(existsSync(absolute)).toBe(true)
      }
      expect(git(game.root, 'ls-files')).not.toContain('.uproject')
    }

    const root = first.root
    for (const file of [
      'Builds/Testing/Game.exe',
      'Unreal/Example/Saved/game.log',
      'Unreal/Game/Intermediate/temp',
      'Unreal/Example/Binaries/file.dll',
      'local.sqlite-wal',
      '.env',
    ]) {
      await mkdir(dirname(join(root, file)), { recursive: true })
      await writeFile(join(root, file), 'ignored')
    }
    await writeFile(join(root, 'Assets', 'Models', 'tree.fbx'), 'source')
    expect(git(root, 'status', '--porcelain', '-uall')).toBe('?? Assets/Models/tree.fbx')
    git(root, 'add', '--', 'Assets/Models/tree.fbx')
    git(root, 'commit', '-qm', 'Add a model')
    expect(git(root, 'rev-list', '--count', 'HEAD')).toBe('2')
    expect(git(second.root, 'rev-list', '--count', 'HEAD')).toBe('1')
    expect(git(second.root, 'status', '--porcelain')).toBe('')
  }, 20000)

  it('reports missing identity, retries safely and leaves unrelated staged work alone', async () => {
    await writeFile(join(temp, '.gitconfig'), '[user]\nname =\nemail =\n')
    const { root, gitIssue } = await createWorkspace(games, 'Time', 'pending')
    expect(gitIssue).toMatch(/user.email/)
    expect(git(root, 'ls-files')).toBe('')
    await writeFile(join(root, 'mine.txt'), 'mine')
    git(root, 'add', 'mine.txt')
    await writeFile(join(temp, '.gitconfig'), identity)
    expect(await setupGit(root, 'workspace')).toBeNull()
    expect(git(root, 'ls-tree', '--name-only', 'HEAD')).not.toContain('mine.txt')
    expect(git(root, 'status', '--porcelain')).toBe('A  mine.txt')
    expect(await setupGit(root, 'workspace')).toBeNull()
    expect(git(root, 'rev-list', '--count', 'HEAD')).toBe('1')
  }, 15000)

  it('does not commit user edits during retry', async () => {
    await writeFile(join(temp, '.gitconfig'), '[user]\nname =\nemail =\n')
    const { root } = await createWorkspace(games, 'Changed', 'id')
    await writeFile(join(root, 'AGENTS.md'), 'personal instructions')
    await writeFile(join(temp, '.gitconfig'), identity)
    expect(await setupGit(root, 'workspace')).toMatch(/manually/)
    expect(git(root, 'ls-files')).toBe('')
    expect(await readFile(join(root, 'AGENTS.md'), 'utf8')).toBe('personal instructions')
  }, 15000)

  it('preserves the staged version of a seed file even when the working copy matches the template', async () => {
    await writeFile(join(temp, '.gitconfig'), '[user]\nname =\nemail =\n')
    const { root } = await createWorkspace(games, 'Staged', 'id')
    const file = join(root, 'README.md')
    const original = await readFile(file)
    await writeFile(file, 'keep staged')
    git(root, 'add', 'README.md')
    await writeFile(file, original)
    await writeFile(join(temp, '.gitconfig'), identity)
    expect(await setupGit(root, 'workspace')).toMatch(/already staged/)
    expect(git(root, 'show', ':README.md')).toBe('keep staged')
    expect(await readFile(file)).toEqual(original)
  }, 15000)

  it('ignores hooks on a retry with a configured local Git identity', async () => {
    await writeFile(join(temp, '.gitconfig'), '[user]\nname =\nemail =\n')
    const { root } = await createWorkspace(games, 'Hooks', 'id')
    git(root, 'config', 'user.name', 'Local Fixture')
    git(root, 'config', 'user.email', 'local@example.invalid')
    await mkdir(join(root, '.git/hooks'), { recursive: true })
    await writeFile(join(root, '.git/hooks/pre-commit'), '#!/bin/sh\nexit 1\n', { mode: 0o755 })
    expect(await setupGit(root, 'workspace')).toBeNull()
    expect(git(root, 'rev-list', '--count', 'HEAD')).toBe('1')
  }, 15000)

  it('refuses custom Git configuration or attributes before staging any content', async () => {
    await writeFile(join(temp, '.gitconfig'), '[user]\nname =\nemail =\n')
    const { root } = await createWorkspace(games, 'Custom', 'id')
    await writeFile(join(temp, '.gitconfig'), identity)
    git(root, 'config', 'filter.mock.required', 'true')
    expect(await setupGit(root, 'workspace')).toMatch(/Custom Git configuration/)
    git(root, 'config', '--remove-section', 'filter.mock')
    await writeFile(join(root, 'Assets/.gitattributes'), '* text\n')
    expect(await setupGit(root, 'workspace')).toMatch(/manually/)
    expect(git(root, 'ls-files')).toBe('')
  }, 15000)

  it('initializes only Git for an import without staging game content or changing a remote', async () => {
    const game = join(games, 'External')
    await mkdir(game)
    await writeFile(join(game, 'External.uproject'), '{}')
    await writeFile(join(game, 'AGENTS.md'), 'keep')
    expect(await setupGit(game, 'import')).toBeNull()
    expect(git(game, 'ls-files')).toBe('')
    git(game, 'remote', 'add', 'origin', 'https://example.invalid/game')
    expect(await setupGit(game, 'import')).toBeNull()
    expect(git(game, 'remote', 'get-url', 'origin')).toBe('https://example.invalid/game')
    expect(await readFile(join(game, 'AGENTS.md'), 'utf8')).toBe('keep')
    expect(existsSync(join(game, '.ai-studio'))).toBe(false)
  }, 15000)
})
