import { roundDesks } from '../src/shared/seating'
import { execFileSync } from 'node:child_process'
import { isScaffold } from '../src/main/projects/workspace'
import { DatabaseSync } from 'node:sqlite'
import { existsSync } from 'node:fs'
import {
  mkdir,
  mkdtemp,
  readFile,
  readdir,
  realpath,
  rename,
  rm,
  writeFile,
} from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { basename, dirname, join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { Library, ProjectAction } from '../src/shared/projects'
import { ProjectDatabase } from '../src/main/projects/database'
import { ProjectService } from '../src/main/projects/service'
import { parseAction } from '../src/main/projects/validation'
import { readDescriptor } from '../src/main/projects/unreal'
import { ProjectMonitor } from '../src/main/projects/monitor'

const base = join(tmpdir(), 'studio-integration-')
let temp: string
let selected: string | null
let service: ProjectService
let db: ProjectDatabase
let backup: string
const changed = vi.fn()

function start() {
  db = new ProjectDatabase(join(temp, 'test.sqlite'))
  service = new ProjectService(
    db,
    {
      folder: async () => selected,
      descriptor: async () => selected,
      artwork: async () => selected,
      backup: async () => backup,
    },
    changed,
  )
}

async function run(action: ProjectAction): Promise<Library> {
  const reply = await service.request(action)
  if (!reply.ok) throw new Error(reply.error)
  expect(reply.cancelled).toBe(false)
  return reply.library
}

const refresh = () => run({ type: 'refresh' })
const create = (kind: 'plan' | 'import' | 'workspace', name = '') =>
  run({ type: 'create', name, description: '', kind })
async function fixture(folder: string, name = 'Game', association = '5.5') {
  await mkdir(join(folder, 'Content'), { recursive: true })
  const result = join(folder, name + '.uproject')
  await writeFile(
    result,
    '\uFEFF' + JSON.stringify({ FileVersion: 3, EngineAssociation: association }),
  )
  return realpath(result)
}

beforeEach(async () => {
  temp = await mkdtemp(base)
  vi.stubEnv('HOME', temp)
  vi.stubEnv('XDG_CONFIG_HOME', join(temp, '.config'))
  await writeFile(
    join(temp, '.gitconfig'),
    '[user]\nname = Studio Test\nemail = test@example.invalid\n',
  )
  selected = null
  changed.mockClear()
  backup = join(temp, 'copy.sqlite')
  start()
})
afterEach(async () => {
  await service.close()
  vi.unstubAllEnvs()
  if (temp && dirname(temp) === dirname(base) && basename(temp).startsWith('studio-integration-')) {
    await rm(temp, { recursive: true, force: true, maxRetries: 5 })
  }
})

describe('project requests', () => {
  it('limits read-only activity history to the selected game and valid page boundaries', async () => {
    const first = (await create('plan', 'Birch')).activeId!
    const second = (await create('plan', 'Maple')).activeId!
    expect(await service.activity(first)).toMatchObject({ ok: false })
    for (const before of [null, -1, 0, 2.7, Infinity, {}, '1'])
      expect(await service.activity(second, before)).toMatchObject({ ok: false })
    expect(await service.activity(second)).toEqual({ ok: true, page: { records: [], diagnostics: [] } })
    await run({ type: 'close' })
    expect(await service.activity(second)).toMatchObject({ ok: false })
  })

  it('keeps a planning game’s exact foundations after linking Unreal and reopening SQLite', async () => {
    const id = (await create('plan', 'Birch')).activeId!
    const before = await service.gameBuild(id, { type: 'read' })
    if (!before.ok) throw new Error(before.error)
    selected = await fixture(join(temp, 'Birch'), 'Birch')
    await run({ type: 'link', id })
    await service.close()
    start()
    expect(await service.gameBuild(id, { type: 'read' })).toEqual(before)
    expect(before.build.milestones).toHaveLength(8)
    expect(before.build.features).toHaveLength(7)
    expect(before.build.features.filter(f => f.foundation).map(f => f.foundation)).toEqual(['art', 'gameplay'])
  })
  it('rejects unapproved operations, paths from renderer and invalid identifiers', () => {
    for (const action of [
      null,
      [],
      { type: 'exec' },
      { type: 'pickRoot', path: temp },
      { type: 'create', name: '  ', description: '', kind: 'workspace' },
      { type: 'map', key: 'other', id: 'abc' },
      { type: 'select', id: 1 },
      { type: 'remove', id: '*' },
      { type: 'create', kind: 'plan', name: 'x', description: 'x'.repeat(2001) },
    ]) {
      expect(() => parseAction(action)).toThrow()
    }
  })

  it('does not create a record on picker cancellation', async () => {
    expect(
      await service.request({ type: 'create', kind: 'import', name: '', description: '' }),
    ).toMatchObject({ ok: true, cancelled: true, library: { projects: [] } })
    expect((await refresh()).activeId).toBeNull()
  })

  it('loads the same projects, selected project, settings and thumbnail after a restart', async () => {
    selected = temp
    await run({ type: 'pickRoot' })
    const { activeId } = await create('plan', 'North')
    const id = activeId!
    await create('plan', 'South')
    await run({ type: 'edit', id, name: 'Nørth', description: 'First game' })
    selected = 'data:image/jpeg;base64,QQ=='
    await run({ type: 'artwork', id })
    await run({ type: 'select', id })
    await run({ type: 'backup' })
    await service.close()
    start()
    const state = await refresh()
    expect(state.activeId).toBe(id)
    expect(state.gamesRoot).toBe(await realpath(temp))
    expect(state.projects.find((p) => p.id === id)).toMatchObject({
      name: 'Nørth',
      description: 'First game',
      status: 'Planning',
      artwork: selected,
    })
    expect(state.projects.find((p) => p.id !== id)).toMatchObject({
      name: 'South',
      description: '',
      artwork: null,
    })
    expect((await run({ type: 'archive', id })).activeId).toBeNull()
    await expect(run({ type: 'select', id })).rejects.toThrow(/archived/i)
    await run({ type: 'restore', id })
    await run({ type: 'remove', id })
    expect((await refresh()).projects).toHaveLength(1)
    const dest = join(temp, 'recovered.sqlite')
    ProjectDatabase.restoreBackup(backup, dest)
    const recovered = new ProjectDatabase(dest)
    try {
      expect(recovered.active()).toBe(id)
    } finally {
      recovered.close()
    }
  })

  it('rejects corrupt, oversized and invalid descriptors and tolerates custom engine IDs', async () => {
    const path = join(temp, 'test.uproject')
    for (const input of [
      '',
      'oops',
      '[]',
      '{}',
      '{"FileVersion":0}',
      '{"FileVersion":3,"EngineAssociation":[]}',
      'a'.repeat(1024 * 1024 + 1),
    ]) {
      await writeFile(path, input)
      await expect(readDescriptor(path)).rejects.toThrow()
    }
    await writeFile(path, '{"FileVersion":3}')
    expect(await readDescriptor(path)).toBeNull()
    await writeFile(path, '{"FileVersion":3,"EngineAssociation":"{CustomBuild}"}')
    expect(await readDescriptor(path)).toBe('{CustomBuild}')
  })

  it('links a plan, catches movement and safely relinks without touching an imported game', async () => {
    const id = (await create('plan', 'Example')).activeId!
    const root = join(temp, 'Valley 星')
    selected = await fixture(root)
    const original = await readFile(selected)
    await run({ type: 'link', id })
    expect((await refresh()).projects[0]).toMatchObject({
      engine: '5.5',
      status: 'Connected',
      kind: 'import',
    })
    await expect(create('import')).rejects.toThrow(/registered/)
    await expect(run({ type: 'map', key: 'unreal', id })).rejects.toThrow(/descriptor/)
    const outside = join(temp, 'External')
    await mkdir(outside)
    selected = outside
    await run({ type: 'map', key: 'builds', id })
    await run({ type: 'close' })
    const moved = join(temp, 'Moved game')
    await rename(root, moved)
    expect((await refresh()).projects[0]?.status).toBe('Disconnected')
    selected = join(moved, 'Game.uproject')
    const reconnected = await run({ type: 'link', id })
    expect(reconnected.projects[0]).toMatchObject({
      status: 'Connected',
      paths: { assets: join(moved, 'Content'), builds: outside },
    })
    await run({ type: 'archive', id })
    await run({ type: 'remove', id })
    expect(await readdir(moved)).toEqual(['Content', 'Game.uproject'])
    expect(await readFile(selected)).toEqual(original)
  })

  it('connects a managed game, validates moved identity, and preserves files and Git on removal', async () => {
    const parent = join(temp, 'Independent Games')
    await mkdir(parent)
    selected = parent
    await run({ type: 'pickRoot' })
    const first = await create('workspace', 'Little Village')
    const id = first.activeId!
    const root = first.projects[0]!.root!
    expect(first.projects[0]).toMatchObject({ status: 'Planning', git: true, gitIssue: null })
    selected = await fixture(join(root, 'Unreal', 'LittleVillage'))
    await expect(create('import')).rejects.toThrow(/registered/)
    await run({ type: 'link', id })
    const second = await create('workspace', 'Another')
    selected = second.projects.find((p) => p.id !== id)!.root
    await expect(run({ type: 'relinkRoot', id })).rejects.toThrow(/manifest/)
    const moved = join(parent, 'Renamed')
    await rename(root, moved)
    selected = moved
    const result = await run({ type: 'relinkRoot', id })
    expect(result.projects.find((p) => p.id === id)).toMatchObject({
      status: 'Connected',
      paths: { assets: join(moved, 'Assets') },
    })
    await service.close()
    start()
    expect((await refresh()).activeId).toBe(second.activeId)
    await run({ type: 'remove', id })
    for (const file of [
      'AGENTS.md',
      'CHANGELOG.md',
      '.git/HEAD',
      'Assets/Audio',
      '.ai-studio/context.md',
    ]) {
      expect(existsSync(join(moved, file))).toBe(true)
    }
  }, 25000)

  it('turns a plan into a workspace once, preserving its identity and source assets', async () => {
    const id = (await create('plan', 'Future')).activeId!
    selected = temp
    await run({ type: 'pickRoot' })
    const assets = join(temp, 'Art Library')
    await mkdir(assets)
    selected = assets
    await run({ type: 'map', key: 'assets', id })
    const created = await run({ type: 'provision', id })
    expect(created.projects).toHaveLength(1)
    expect(created.projects[0]).toMatchObject({
      id,
      kind: 'workspace',
      git: true,
      paths: { assets },
    })
    await expect(run({ type: 'provision', id })).rejects.toThrow(/planning record/)
    expect(await readdir(assets)).toEqual([])
  }, 15000)

  it('reconciles changes to a watched descriptor and stops monitoring the old game on switch', async () => {
    selected = await fixture(join(temp, 'Watched'))
    await create('import')
    const id = db.active()!
    const monitor = new ProjectMonitor(changed, vi.fn(), 80)
    try {
      await monitor.follow(db.get(id))
      await writeFile(
        selected,
        JSON.stringify({ FileVersion: 3, EngineAssociation: 'custom-fork' }),
      )
      await vi.waitFor(() => expect(changed).toHaveBeenCalled(), { timeout: 4000 })
      expect((await refresh()).projects[0]?.engine).toBe('custom-fork')
      await create('plan', 'Different')
      await monitor.follow(null)
      changed.mockClear()
      await writeFile(selected, '{}')
      await new Promise((resolve) => setTimeout(resolve, 400))
      expect(changed).not.toHaveBeenCalled()
      expect((await refresh()).projects.find((p) => p.id === id)?.status).toBe('Disconnected')
    } finally {
      await monitor.close()
    }
  }, 10000)
})

it('persists camera settings only for the active project and clears them on removal', async () => {
  const a = (await create('plan', 'A')).activeId!
  const view = { count: 48, row: 1, team: 1, desk: 3, x: 0.4, y: 0.5, zoom: 3 }
  expect(service.loft(a, view)).toEqual(view)
  const b = (await create('plan', 'B')).activeId!
  expect(service.loft(a, null)).toBeNull()
  expect(service.loft(a, view)).toBeNull()
  expect(service.loft(b, { ...view, zoom: 0 })).toBeNull()
  expect(service.loft(b, { ...view, count: 16 })).toBeNull()
  expect(service.loft(b, null)).toMatchObject({ count: roundDesks(db.highestDesk(b) + 1), zoom: 1 })
  await run({ type: 'select', id: a })
  await service.close()
  start()
  expect(service.loft(a, null)).toEqual(view)
  await run({ type: 'remove', id: a })
  expect(db.getSetting('loft:' + a)).toBeNull()
})

describe('game workspace boundaries', () => {
  const options = {
    remote: 'create',
    owner: 'example',
    repo: 'island',
    url: '',
    visibility: 'private',
    push: true,
    branch: 'first-playable',
  } as const

  it('rejects unexpected setup keys, unsafe refs and embedded credentials', () => {
    const input = { type: 'create', name: 'Game', kind: 'workspace', description: '' }
    for (const invalid of [
      { branch: '--format' },
      { branch: 'HEAD' },
      { branch: 'x..y' },
      { branch: 'a.lock' },
      { remote: 'connect', url: 'https://me:pw@github.com/org/game' },
      { remote: 'connect', url: 'https://github.com/org/game?token=123' },
      { repo: '..' },
      { mode: 'other' },
      { push: 1 },
      { token: 'secret' },
    ])
      expect(() => parseAction({ ...input, setup: { ...options, ...invalid } })).toThrow()
  })

  it('remembers the task workspace without persisting task or search details', async () => {
    const id = (await create('plan', 'Garden')).activeId!
    const page = { collapsed: false, page: 'tasks' }
    expect(service.preferences(id, page)).toEqual(page)
    expect(service.preferences(id, { ...page, page: 'tasks?task=other-game' })).toBeNull()
    await service.close()
    start()
    expect(service.preferences(id, null)).toEqual(page)
  })

  it('resumes the former inspiration page on Game Build without losing sidebar state', async () => {
    const id = (await create('plan', 'Game')).activeId!
    db.preferences(id, { collapsed: true, page: 'inspiration' })
    const current = { collapsed: true, page: 'game-build' }
    expect(service.preferences(id, null)).toEqual(current)
    expect(service.preferences(id, { ...current, page: 'inspiration' })).toBeNull()
    expect(service.preferences(id, current)).toEqual(current)
    await service.close()
    start()
    expect(service.preferences(id, null)).toEqual(current)
  })

  it('restores per-game navigation and rejects writes queued behind a switch', async () => {
    const first = (await create('plan', 'One')).activeId!
    const preference = { page: 'source-control', collapsed: true }
    expect(service.preferences(first, preference)).toEqual(preference)
    expect(service.preferences(first, { ...preference, page: '../settings' })).toBeNull()
    expect(service.preferences(first, { ...preference, collapsed: 1 })).toBeNull()
    for (const page of ['roadmap', 'roadmap/phase-01']) {
      expect(service.preferences(first, { ...preference, page })).toBeNull()
    }
    const second = (await create('plan', 'Two')).activeId!
    expect(service.preferences(second, null)).toEqual({ page: 'studio', collapsed: false })
    expect(service.preferences(first, preference)).toBeNull()
    const selecting = run({ type: 'select', id: first })
    const write = vi.fn(async () => true)
    await expect(service.withActive(second, write)).rejects.toThrow()
    expect(write).not.toHaveBeenCalled()
    await selecting
    await service.close()
    start()
    expect(db.active()).toBe(first)
    expect(service.preferences(first, null)).toEqual(preference)
  })

  it('refuses to retarget operations after a linked Unreal file disappears', async () => {
    selected = await fixture(join(temp, 'Imported'))
    const id = (await create('import')).activeId!
    expect(await service.withActive(id, async (p) => p.kind)).toBe('import')
    await rename(selected, selected + '.moved')
    const callback = vi.fn(async () => true)
    await expect(service.withActive(id, callback)).rejects.toThrow()
    expect(callback).not.toHaveBeenCalled()
  })

  it.each(['plan', 'import'] as const)(
    'keeps existing documents intact when linking a %s',
    async (kind) => {
      selected = await fixture(join(temp, 'Existing'))
      const dir = join(dirname(selected), 'Documentation', 'Roadmap')
      await mkdir(dir, { recursive: true })
      await writeFile(join(dir, 'README.md'), 'Original notes')
      const id = (
        await run({ type: 'create', kind, name: 'Game', description: '', setup: options })
      ).activeId!
      if (kind === 'plan') await run({ type: 'link', id })
      expect(db.get(id).setupStep).toBe('remote')
      expect(await readdir(dir)).toEqual(['README.md'])
      expect(await readFile(join(dir, 'README.md'), 'utf8')).toBe('Original notes')
    },
  )

  it.each(['create', 'later'] as const)(
    'retires old setup and navigation for %s',
    async (remote) => {
      const id = (await create('plan', 'Upgrade')).activeId!
      await service.close()
      const old = new DatabaseSync(join(temp, 'test.sqlite'))
      try {
        old
          .prepare("INSERT INTO project_setup_operations VALUES (?, ?, 'roadmap')")
          .run(id, JSON.stringify({ ...options, remote, mode: 'unreal' }))
        old
          .prepare("INSERT OR REPLACE INTO project_preferences VALUES (?, 1, 'roadmap/phase-02')")
          .run(id)
        old.exec('PRAGMA user_version=10')
      } finally {
        old.close()
      }
      start()
      expect(db.get(id).setup).toEqual({ ...options, remote })
      expect(db.get(id).setupStep).toBe(remote === 'later' ? 'done' : 'remote')
      expect(service.preferences(id, null)).toEqual({ collapsed: true, page: 'studio' })
    },
  )

  it('creates only game documents and restores the repository setup step', async () => {
    selected = join(temp, 'Games')
    await mkdir(selected)
    await run({ type: 'pickRoot' })
    const setup = options
    const id = (
      await run({ type: 'create', kind: 'workspace', name: 'Island', description: '', setup })
    ).activeId!
    const game = db.get(id)
    expect(game.gitIssue).toBeNull()
    expect(game.setupStep).toBe('remote')
    const root = game.root!
    expect(existsSync(join(root, 'Documentation', 'Roadmap'))).toBe(false)
    expect(await readFile(join(root, 'AGENTS.md'), 'utf8')).not.toMatch(/roadmap|phase/i)
    expect(existsSync(join(root, 'Documentation', 'Build-and-test.md'))).toBe(true)
    expect(await readFile(join(root, '.git', 'HEAD'), 'utf8')).toContain(
      'refs/heads/first-playable',
    )
    expect(await isScaffold(game)).toBe(true)
    await run({ type: 'setupStep', id, step: 'push' })
    await service.close()
    start()
    expect(db.get(id)).toMatchObject({ setup, setupStep: 'push' })
    expect(await isScaffold({ ...game, id: 'different' })).toBe(false)
    const git = (...args: string[]) =>
      execFileSync('git', ['-C', root, ...args], { windowsHide: true })
    await writeFile(join(root, 'private.txt'), 'Private game notes')
    git('add', 'private.txt')
    git('commit', '-q', '--amend', '--no-edit')
    expect(await isScaffold(game)).toBe(false)
    await rename(root, root + '-moved')
    await expect(service.withActive(id, async () => true)).rejects.toThrow()
  })
})
