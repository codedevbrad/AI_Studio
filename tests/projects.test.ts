import { existsSync } from 'node:fs'
import { mkdir, mkdtemp, readFile, readdir, realpath, rename, rm, writeFile } from 'node:fs/promises'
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
  await writeFile(result, '\uFEFF' + JSON.stringify({ FileVersion: 3, EngineAssociation: association }))
  return realpath(result)
}

beforeEach(async () => {
  temp = await mkdtemp(base)
  vi.stubEnv('HOME', temp)
  vi.stubEnv('XDG_CONFIG_HOME', join(temp, '.config'))
  await writeFile(join(temp, '.gitconfig'), '[user]\nname = Studio Test\nemail = test@example.invalid\n')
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
    expect(created.projects[0]).toMatchObject({ id, kind: 'workspace', git: true, paths: { assets } })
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
      await writeFile(selected, JSON.stringify({ FileVersion: 3, EngineAssociation: 'custom-fork' }))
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

it('persists camera settings only for the active project and clears them on removal',async () => {
  const a=(await create('plan','A')).activeId!
  const view={count:16,row:1,team:1,desk:3,x:.4,y:.5,zoom:3}
  expect(service.loft(a,view)).toEqual(view)
  const b=(await create('plan','B')).activeId!
  expect(service.loft(a,null)).toBeNull()
  expect(service.loft(a,view)).toBeNull()
  expect(service.loft(b,{...view,zoom:0})).toBeNull()
  expect(service.loft(b,null)).toMatchObject({count:12,zoom:1})
  await run({type:'select',id:a})
  await service.close()
  start()
  expect(service.loft(a,null)).toEqual(view)
  await run({type:'remove',id:a})
  expect(db.getSetting('loft:'+a)).toBeNull()
})
