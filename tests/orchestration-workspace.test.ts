import { randomUUID } from 'node:crypto'
import {
  link,
  mkdir,
  mkdtemp,
  readdir,
  readFile,
  realpath,
  rename,
  rm,
  symlink,
  truncate,
  unlink,
  writeFile,
} from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join, parse } from 'node:path'
import { expect, it, onTestFinished } from 'vitest'
import {
  resources,
  stageWorkspace,
  verifyWorkspace,
  workspaceFolder,
  WorkspaceError,
} from '../src/main/orchestration/workspace'
import type { Project } from '../src/shared/projects'

async function fixture() {
  const temp = await realpath(await mkdtemp(join(tmpdir(), 'studio-stage-')))
  onTestFinished(() => rm(temp, { recursive: true, force: true, maxRetries: 3 }))
  const root = join(temp, 'Game')
  const base = join(temp, 'Studio')
  const other = join(temp, 'Other')
  const id = randomUUID()
  const run = randomUUID()
  const stage = workspaceFolder(base, run)
  const project: Project = {
    id,
    name: 'Game',
    kind: 'workspace',
    root,
    paths: {},
    descriptor: null,
    engine: null,
    archived: false,
    artwork: null,
    description: '',
    gitIssue: null,
    createdAt: '',
    updatedAt: '',
    lastOpenedAt: null,
  }
  await mkdir(join(root, '.ai-studio'), { recursive: true })
  await mkdir(base)
  await mkdir(other)
  await writeFile(
    join(root, '.ai-studio', 'project.json'),
    JSON.stringify({ schemaVersion: 1, id }),
  )
  await writeFile(join(root, 'plan.md'), 'original')
  const prepare = (inputs: string[], outputs: string[], scope: 'read-only' | 'staged' = 'staged') =>
    stageWorkspace(base, project, run, inputs, outputs, scope)
  return { temp, base, root, project, stage, run, other, prepare }
}

it('reserves folded paths, split Unreal packages and global tools without blocking unrelated work', () => {
  const keys = resources('a', ['Café/Door.uasset', 'Plan.md'], ['PLAN.md'], ['Blender'])
  expect(keys).toEqual([...new Set(keys)].sort())
  const overlap = (other: string[]) => other.some((item) => keys.includes(item))
  for (const suffix of ['uasset', 'umap', 'uexp', 'm.ubulk', 'ubulk', 'uptnl', 'upayload']) {
    expect(overlap(resources('a', [], ['Cafe\u0301/DOOR.' + suffix], []))).toBe(true)
  }
  expect(overlap(resources('a', ['plan.md'], [], []))).toBe(true)
  expect(overlap(resources('a', ['Café/Door.blend'], [], ['Python']))).toBe(false)
  expect(overlap(resources('b', ['Café/Door.uasset'], [], []))).toBe(false)
  expect(overlap(resources('b', [], [], ['Blender']))).toBe(true)
  expect(resources('a', [], [], [])).toEqual([])
})

it('rejects unsafe resource names and tools before making reservations', () => {
  for (const path of [
    '../file',
    'C:/file',
    'a\\b.txt',
    'dir./file',
    'A~1/thing',
    'a:b',
    '.git/config',
    'Source/NUL.md',
    'Saved/state.json',
    'Config/DefaultCrypto.ini',
    'file.ps1',
    'token.json',
  ]) {
    expect(() => resources('a', [path], [], [])).toThrow(WorkspaceError)
    expect(() => resources('a', [], [path], [])).toThrow(WorkspaceError)
  }
  expect(() => resources('a', [], [], ['Blender --background'])).toThrow(WorkspaceError)
  expect(() => resources('a', [], [], ['Git'])).toThrow(WorkspaceError)
  expect(() => resources('a', new Array<string>(1), [], [])).toThrow(WorkspaceError)
  const tooMany = Array.from({ length: 33 }, (_, i) => i + '.md')
  expect(() => resources('a', [], tooMany, [])).toThrow(WorkspaceError)
})

it('allows simulations without opening a disk workspace, including planning records', async () => {
  const { base, project, run } = await fixture()
  for (const kind of ['plan', 'workspace', 'import'] as const) {
    const game = { ...project, root: null, kind }
    const snapshot = await stageWorkspace(base, game, run, [], [], 'read-only')
    expect(snapshot).toMatchObject({ files: [], rootId: null, stageId: null })
    expect(await verifyWorkspace(base, game, snapshot)).toEqual({ conflicts: [], artifacts: [] })
    await expect(stageWorkspace(base, game, run, [], ['plan.md'], 'staged')).rejects.toThrow(
      WorkspaceError,
    )
  }
  expect(await readdir(base)).toEqual([])
})

it('copies only approved inputs, keeps outputs isolated and survives a snapshot round trip', async () => {
  const { base, root, project, stage, prepare } = await fixture()
  await writeFile(join(root, 'Door.uasset'), Buffer.from([0, 255, 13]))
  await writeFile(join(root, 'old.md'), 'existing output')
  const snapshot = JSON.parse(
    JSON.stringify(
      await prepare(['plan.md', 'Door.uasset'], ['Door.uasset', 'old.md', 'Docs/notes.md']),
    ),
  )
  expect(JSON.stringify(snapshot)).not.toContain('studio-stage-')
  expect((await readdir(stage)).sort()).toEqual(['Docs', 'Door.uasset', 'plan.md'])
  expect(await readFile(join(stage, 'Door.uasset'))).toEqual(Buffer.from([0, 255, 13]))
  expect(await verifyWorkspace(base, project, snapshot)).toEqual({ conflicts: [], artifacts: [] })
  await writeFile(join(stage, 'Door.uasset'), 'new asset')
  await writeFile(join(stage, 'old.md'), 'proposed output')
  await writeFile(join(stage, 'Docs', 'notes.md'), 'new notes')
  expect(await verifyWorkspace(base, project, snapshot)).toEqual({
    conflicts: [],
    artifacts: ['Door.uasset', 'old.md', 'Docs/notes.md'],
  })
  expect(await readFile(join(root, 'old.md'), 'utf8')).toBe('existing output')
  expect(await readFile(join(root, 'Door.uasset'))).toEqual(Buffer.from([0, 255, 13]))
  expect(await readdir(root)).not.toContain('Docs')
  await expect(prepare(['plan.md'], [])).rejects.toThrow(WorkspaceError)
})

it('flags same-length edits, replacements, removals and outputs created by the user', async () => {
  const { base, root, project, prepare } = await fixture()
  await writeFile(join(root, 'A.md'), 'one')
  await writeFile(join(root, 'B.md'), 'two')
  const snapshot = await prepare(['plan.md'], ['A.md', 'B.md', 'C.md'])
  await writeFile(join(root, 'plan.md'), 'modified')
  await rename(join(root, 'A.md'), join(root, 'backup.md'))
  await writeFile(join(root, 'A.md'), 'one')
  await unlink(join(root, 'B.md'))
  await writeFile(join(root, 'C.md'), 'three')
  expect(await verifyWorkspace(base, project, snapshot)).toEqual({
    conflicts: ['plan.md', 'A.md', 'B.md', 'C.md'],
    artifacts: [],
  })
  expect(await readFile(join(root, 'plan.md'), 'utf8')).toBe('modified')
})

it('fails closed on aliases, missing inputs, unsupported files, duplicate scope or read-only outputs', async () => {
  const { base, prepare } = await fixture()
  await expect(prepare([], ['one.md'], 'read-only')).rejects.toThrow(WorkspaceError)
  await expect(prepare(['absent.md'], [])).rejects.toThrow(WorkspaceError)
  await expect(prepare(['plan.md'], ['PLAN.md'])).rejects.toThrow(WorkspaceError)
  for (const paths of [
    ['a.md', 'a.md'],
    ['x.md', 'x.md/b.md'],
    ['A/a.md', 'a/b.md'],
    ['script.scr'],
  ]) {
    await expect(prepare([], paths)).rejects.toThrow(WorkspaceError)
  }
  expect(await readdir(base)).toEqual([])
})

it('rejects changed or missing staged inputs and undeclared entries', async () => {
  const { base, project, prepare, stage } = await fixture()
  const snapshot = await prepare(['plan.md'], [], 'read-only')
  const verify = () => verifyWorkspace(base, project, snapshot)
  await writeFile(join(stage, 'extra.md'), 'extra')
  await expect(verify()).rejects.toThrow(WorkspaceError)
  await unlink(join(stage, 'extra.md'))
  await writeFile(join(stage, 'plan.md'), 'changed')
  await expect(verify()).rejects.toThrow(WorkspaceError)
  await unlink(join(stage, 'plan.md'))
  await expect(verify()).rejects.toThrow(WorkspaceError)
})

it('captures scope before waiting for the disk, including permissions on shared paths', async () => {
  const { base, project, prepare, stage } = await fixture()
  const outputs: string[] = []
  const pending = prepare(['plan.md'], outputs)
  outputs.push('plan.md')
  const snapshot = await pending
  expect(snapshot.files[0]?.output).toBe(false)
  await writeFile(join(stage, 'plan.md'), 'changed')
  await expect(verifyWorkspace(base, project, snapshot)).rejects.toThrow(WorkspaceError)
})

it('rejects risky, missing or overlapping roots, unsafe run IDs and the wrong game manifest', async () => {
  const { base, project, temp, root, run, prepare } = await fixture()
  expect(() => workspaceFolder(base, '../elsewhere')).toThrow(WorkspaceError)
  for (const invalid of [
    temp,
    root,
    join(root, '.ai-studio'),
    parse(base).root,
    'relative',
    join(temp, 'missing'),
  ]) {
    await expect(
      stageWorkspace(invalid, project, run, ['plan.md'], [], 'read-only'),
    ).rejects.toThrow(WorkspaceError)
  }
  project.id = randomUUID()
  await expect(prepare(['plan.md'], [])).rejects.toThrow(WorkspaceError)
  expect(await readdir(base)).toEqual([])
})

it('checks registered import descriptors and rejects disconnected or replaced workspaces', async () => {
  const { root, base, stage, project, prepare } = await fixture()
  project.kind = 'import'
  project.descriptor = join(root, 'Demo.uproject')
  await expect(prepare(['plan.md'], [])).rejects.toThrow(WorkspaceError)
  await writeFile(project.descriptor, '{"FileVersion":3}')
  const snapshot = await prepare(['plan.md'], [])
  await expect(verifyWorkspace(base, { ...project, id: randomUUID() }, snapshot)).rejects.toThrow(
    WorkspaceError,
  )
  await expect(verifyWorkspace(base, project, { ...snapshot, files: [] })).rejects.toThrow(
    WorkspaceError,
  )
  await rename(stage, stage + '-old')
  await mkdir(stage)
  await expect(verifyWorkspace(base, project, snapshot)).rejects.toThrow(WorkspaceError)
})

it('rejects directory junctions and hardlinks on either side without touching the outside folder', async () => {
  const { base, root, project, stage, other, prepare } = await fixture()
  await writeFile(join(other, 'private.md'), 'outside')
  await symlink(other, join(root, 'alias'), 'junction')
  await link(join(other, 'private.md'), join(root, 'copy.md'))
  await expect(prepare(['alias/private.md'], [])).rejects.toThrow(WorkspaceError)
  await expect(prepare([], ['alias/new.md'])).rejects.toThrow(WorkspaceError)
  await expect(prepare([], ['copy.md'])).rejects.toThrow(WorkspaceError)
  await symlink(other, join(base, 'run-workspaces'), 'junction')
  await expect(prepare(['plan.md'], [])).rejects.toThrow(WorkspaceError)
  await unlink(join(base, 'run-workspaces'))
  const snapshot = await prepare([], ['output.md', 'Docs/notes.md'])
  await link(join(other, 'private.md'), join(stage, 'output.md'))
  await expect(verifyWorkspace(base, project, snapshot)).rejects.toThrow(WorkspaceError)
  await unlink(join(stage, 'output.md'))
  await rename(join(stage, 'Docs'), join(base, 'Old'))
  await symlink(other, join(stage, 'Docs'), 'junction')
  await expect(verifyWorkspace(base, project, snapshot)).rejects.toThrow(WorkspaceError)
  expect(await readdir(other)).toEqual(['private.md'])
  expect(await readFile(join(other, 'private.md'), 'utf8')).toBe('outside')
})

it('bounds source and staged data and does not expose private text or local paths', async () => {
  const { root, base, stage, project, prepare } = await fixture()
  await writeFile(join(root, 'plan.md'), '{"ApiKey":"example-private-value"}')
  await expect(prepare(['plan.md'], [])).rejects.toThrow('Remove sensitive settings')
  expect(await readdir(base)).toEqual([])
  await truncate(join(root, 'plan.md'), 1024 * 1024 + 1)
  await expect(prepare(['plan.md'], [])).rejects.toThrow('1 MiB')
  const snapshot = await prepare([], ['file.blend'])
  await writeFile(join(stage, 'file.blend'), '')
  await truncate(join(stage, 'file.blend'), 32 * 1024 * 1024 + 1)
  await expect(verifyWorkspace(base, project, snapshot)).rejects.toThrow('32 MiB')
})
