import { link, mkdir, mkdtemp, realpath, rename, rm, symlink, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { expect, it, onTestFinished } from 'vitest'
import {
  catalog,
  checkedGameFile,
  readGameBytes,
  readGameText,
} from '../src/main/game-build/catalog'
import type { Project } from '../src/shared/projects'

async function fixture() {
  const temp = await realpath(await mkdtemp(join(tmpdir(), 'studio-catalog-')))
  onTestFinished(() => rm(temp, { recursive: true, force: true, maxRetries: 3 }))
  const root = join(temp, 'Game')
  await mkdir(root)
  const project: Project = {
    id: 'studio-game',
    kind: 'workspace',
    name: 'Greywater',
    root,
    paths: {},
    archived: false,
    artwork: null,
    description: '',
    descriptor: null,
    engine: null,
    gitIssue: null,
    createdAt: '',
    updatedAt: '',
    lastOpenedAt: null,
  }
  async function put(path: string, data: string | Buffer = '') {
    const file = join(root, path)
    await mkdir(dirname(file), { recursive: true })
    await writeFile(file, data)
    return file
  }
  return { project, root, put, temp }
}

it('discovers authored project files, refreshes changes and keeps binary logic opaque', async () => {
  const { project, root, put } = await fixture()
  const entries = [
    ['Unreal/World.uproject', 'config', true],
    ['Unreal/Config/DefaultInput.ini', 'config', true],
    ['Unreal/Plugins/Doors/Doors.uplugin', 'config', true],
    ['Unreal/Source/Game/Interaction.cpp', 'logic', true],
    ['Unreal/Source/Game/Interaction.h', 'logic', true],
    ['Unreal/Shaders/Weather.usf', 'logic', true],
    ['Unreal/Content/Cabin/BP_Door.uasset', 'asset', false],
    ['Unreal/Content/Maps/Test.umap', 'level', false],
    ['Assets/Audio/Latch.WAV', 'audio', false],
    ['Assets/Cabin.blend', 'model', false],
    ['Assets/Cabin.glb', 'model', false],
    ['References/House.png', 'image', false],
    ['Documentation/Cabins.md', 'document', true],
  ] as const
  for (const [path] of entries) await put(path, 'test')
  const result = await catalog(project)
  expect(result.truncated).toBe(false)
  expect(result.files).toHaveLength(entries.length)
  for (const [path, kind, text] of entries)
    expect(result.files).toContainEqual({ path, kind, text, size: 4 })
  expect(JSON.stringify(result)).not.toContain(root)
  expect(await readGameText(project, 'Unreal/Source/Game/Interaction.cpp')).toBe('test')
  await expect(readGameText(project, 'Unreal/Content/Cabin/BP_Door.uasset')).rejects.toThrow()
  expect(await readGameBytes(project, 'Assets/Cabin.glb', 4)).toEqual(Buffer.from('test'))
  await expect(readGameBytes(project, 'Assets/Cabin.glb', 3)).rejects.toThrow()
  await expect(readGameBytes(project, 'Assets/Cabin.blend', 100)).rejects.toThrow()
  await expect(readGameBytes(project, 'Documentation/Cabins.md', 40)).rejects.toThrow()
  await rename(join(root, 'Assets/Cabin.glb'), join(root, 'Assets/House.glb'))
  await expect(checkedGameFile(project, 'Assets/Cabin.glb')).rejects.toThrow('unavailable')
  expect((await catalog(project)).files.map((f) => f.path)).toContain('Assets/House.glb')
})

it('excludes generated data, hidden paths, credentials, external mappings and malformed locations', async () => {
  const { project, root, put, temp } = await fixture()
  project.paths.assets = join(temp, 'Other')
  const ignored = [
    '.git/notes.md',
    '.env.json',
    'Unreal/Intermediate/foo.cpp',
    'Unreal/DerivedDataCache/a.uasset',
    'Saved/Crashes/info.txt',
    'Plugins/Example/Binaries/Win64/config.json',
    'Builds/Log.txt',
    'Source/credentials.json',
    'Unreal/Config/DefaultCrypto.ini',
    'Secret.txt',
    'Assets/run.exe',
    'ClientSecrets.json',
    'AccessToken.txt',
    'Config/SigningKey.json',
    'SecretKey.ini',
    '../Other/reference.txt',
  ]
  for (const path of ignored) await put(path)
  expect((await catalog(project)).files).toEqual([])
  for (const path of [
    ...ignored,
    'C:/Secrets.txt',
    '\\\\server\\file.md',
    'Assets\\..\\x.txt',
    'Assets//test.md',
    'Unreal/../notes.md',
    './note.txt',
    'Assets/p.png:notes.txt',
    'NUL.txt',
    'a./b.md',
    root,
  ])
    await expect(checkedGameFile(project, path)).rejects.toThrow('unavailable')
})

it('blocks redirected directories and hard links, including after a successful scan', async () => {
  const { project, root, put, temp } = await fixture()
  const file = await put('Docs/readme.md', 'game')
  const external = await put('../Other/readme.md', 'private')
  await link(external, join(root, 'Linked.md'))
  expect((await catalog(project)).files.map((f) => f.path)).toEqual(['Docs/readme.md'])
  expect(await checkedGameFile(project, 'Docs/readme.md')).toBe(file)
  await rename(dirname(file), join(temp, 'Backup'))
  await symlink(dirname(external), join(root, 'Docs'), 'junction')
  expect((await catalog(project)).files).toEqual([])
  await expect(readGameText(project, 'Docs/readme.md')).rejects.toThrow()
  await expect(readGameText(project, 'Linked.md')).rejects.toThrow()
  await expect(catalog({ ...project, root: join(root, 'Docs') })).rejects.toThrow('unavailable')
})

it('rejects large, binary and credential-like text without returning its contents or location', async () => {
  const { project, put } = await fixture()
  for (const contents of [
    Buffer.alloc(256 * 1024 + 1, 65),
    Buffer.from([255, 255]),
    'binary\0data',
    'Password=do-not-display',
    '{"api_key":"do-not-display"}',
    '{"client_secret":"redacted"}',
    '{"access_token":"redacted"}',
    '{"privateKey":"redacted"}',
    '{"Authorization":"Bearer redacted"}',
    'SigningKey=redacted',
    'SigningPrivateExponent=redacted',
    'EncryptionKey=redacted',
    'https://user:test:placeholder@example.invalid/path',
  ]) {
    await put('Notes.md', contents)
    await expect(readGameText(project, 'Notes.md')).rejects.toThrow(/^Cannot display this file\./)
  }
  await put('Notes.md', '# Décisions\n<size> is not markup')
  expect(await readGameText(project, 'Notes.md')).toBe('# Décisions\n<size> is not markup')
})

it('handles long non-credential text at the exact byte limit', async () => {
  const { project, put } = await fixture()
  const contents = 'https://example.invalid'.padEnd(256 * 1024, ':')
  await put('Notes.md', contents)
  expect(await readGameText(project, 'Notes.md')).toBe(contents)
})

it('keeps complete, sorted results across batches, skipped links and directory boundaries', async () => {
  const { project, put, root } = await fixture()
  const names = Array.from({ length: 35 }, (_, i) => 'Source/' + (i % 4) + '/Door' + i + '.cpp')
  for (const name of names) await put(name, 'Door')
  const external = await put('../Other/Hidden.cpp', 'private')
  await link(external, join(root, 'Source', '2', 'Skip.cpp'))
  const result = await catalog(project)
  expect(result.truncated).toBe(true)
  expect(result.files.map((f) => f.path)).toEqual(names.sort((a, b) => a.localeCompare(b)))
  expect(result.files.every((f) => f.kind === 'logic' && f.size === 4 && f.text)).toBe(true)
})

it('bounds deep trees, tolerates unlinked plans and rejects disconnected or archived games', async () => {
  const { project, put, root } = await fixture()
  await put('a/'.repeat(21) + 'Game.h')
  expect(await catalog(project)).toEqual({ files: [], truncated: true })
  expect(await catalog({ ...project, root: null, kind: 'plan' })).toEqual({
    files: [],
    truncated: false,
  })
  await expect(catalog({ ...project, archived: true })).rejects.toThrow('unavailable')
  await expect(catalog({ ...project, root: join(root, 'missing') })).rejects.toThrow('unavailable')
})
