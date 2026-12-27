import { createHash } from 'node:crypto'
import { constants, type BigIntStats } from 'node:fs'
import { lstat, mkdir, open, opendir, realpath } from 'node:fs/promises'
import { basename, dirname, isAbsolute, join, parse, relative, resolve, sep } from 'node:path'
import { runtimeTools } from '../../shared/agent-runtime.ts'
import type { Project } from '../../shared/projects'
import { safeText } from '../../shared/skill-validation.ts'
import { workspaceId } from '../activity/location.ts'
import { classify } from '../game-build/catalog.ts'
import { isBriefPath, maxBriefFiles } from './compose.ts'

interface WorkspaceFile {
  path: string
  input: boolean
  output: boolean
  original: string | null
  initial: string | null
}

export interface WorkspaceSnapshot {
  projectId: string
  runId: string
  scope: 'read-only' | 'staged'
  rootId: string | null
  stageId: string | null
  files: WorkspaceFile[]
}

export class WorkspaceError extends Error {}

const unsafe = 'Check the approved paths, original game and isolated workspace before continuing.'
const oversized = 'Use files up to 1 MiB for text or 32 MiB for assets, and 128 MiB total.'
const treeBytes = 128 * 1024 * 1024
const packageSuffix = /\.(?:umap|uasset|uexp|uptnl|upayload|(?:[mo]\.)?ubulk)$/i
const privateSetting =
  /(?:password|passphrase|secret|token|credentials?|authorization|private[_-]?exponent|(?:api|private|signing|access|encryption|secret|shared)[_-]?key(?:[_-]?id)?)["']?\s*[:=]\s*\S/i

function check(ok: unknown, message = unsafe): asserts ok {
  if (!ok) throw new WorkspaceError(message)
}

// Local errors can include absolute paths, filenames or rejected content.
async function guarded<T>(operation: () => Promise<T>): Promise<T> {
  try {
    return await operation()
  } catch (error) {
    if (error instanceof WorkspaceError) throw error
    throw new WorkspaceError(unsafe)
  }
}

function list<T>(items: T[], limit: number) {
  check(
    Array.isArray(items) &&
      items.length <= limit &&
      Object.getPrototypeOf(items) === Array.prototype &&
      Reflect.ownKeys(items).length === items.length + 1,
  )
  for (let index = 0; index < items.length; index++) {
    const item = Object.getOwnPropertyDescriptor(items, index)
    check(item?.enumerable && 'value' in item)
  }
}

// Fold conservatively even when the test host uses a case-sensitive disk.
const fold = (value: string) => value.normalize('NFC').toUpperCase().toLowerCase().normalize('NFC')

export function resources(projectId: string, inputs: string[], outputs: string[], tools: string[]) {
  check(typeof projectId === 'string' && /^[a-zA-Z0-9][a-zA-Z0-9_.:-]{0,127}$/.test(projectId))
  list(inputs, maxBriefFiles)
  list(outputs, maxBriefFiles)
  list(tools, runtimeTools.length)
  const keys = new Set<string>()
  for (const path of [...inputs, ...outputs]) {
    check(isBriefPath(path))
    const key = fold(path)
    keys.add('file:' + projectId + ':' + key)
    // The map/asset and its split package data always share one reservation.
    if (packageSuffix.test(key))
      keys.add('package:' + projectId + ':' + key.replace(packageSuffix, ''))
  }
  for (const tool of tools) {
    check(runtimeTools.some((name) => tool === name))
    keys.add('tool:' + fold(tool))
  }
  return [...keys].sort()
}

function absolute(path: string) {
  check(
    typeof path === 'string' &&
      isAbsolute(path) &&
      path === resolve(path) &&
      path !== parse(path).root,
  )
  if (process.platform === 'win32') check(/^[a-z]:\\/i.test(path))
}

function runKey(runId: string) {
  check(typeof runId === 'string' && /^[\da-f]{8}-(?:[\da-f]{4}-){3}[\da-f]{12}$/i.test(runId))
}

export function workspaceFolder(base: string, runId: string) {
  absolute(base)
  runKey(runId)
  return join(base, 'run-workspaces', runId)
}

function scopeFiles(inputs: string[], outputs: string[], scope: WorkspaceSnapshot['scope']) {
  check(
    scope === 'staged' || (scope === 'read-only' && !outputs.length),
    'Staged access is required for outputs.',
  )
  const all = new Set([...inputs, ...outputs])
  check(new Set(inputs).size === inputs.length && new Set(outputs).size === outputs.length)
  const aliases = new Map<string, string>()
  for (const path of all) {
    check(
      classify(path) || packageSuffix.test(path),
      'Choose supported Game Files or Unreal package data.',
    )
    let part = ''
    for (const name of path.split('/')) {
      part = part ? part + '/' + name : name
      const key = fold(part)
      check(!aliases.has(key) || aliases.get(key) === part)
      check(part === path || !all.has(part))
      aliases.set(key, part)
    }
  }
  return [...all]
}

async function entry(path: string) {
  try {
    return await lstat(path, { bigint: true })
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return null
    throw error
  }
}

function identity(info: BigIntStats) {
  return [info.dev, info.ino, info.birthtimeNs].join(':')
}

async function directory(path: string, create = false) {
  if (create) {
    await mkdir(path, { mode: 0o700 }).catch((error: NodeJS.ErrnoException) => {
      if (error.code !== 'EEXIST') throw error
    })
  }
  const info = await entry(path)
  if (!info) return null
  check(info.isDirectory() && (await realpath(path)) === path)
  return createHash('sha256').update(path).update('\0').update(identity(info)).digest('hex')
}

async function parents(root: string, path: string, create = false) {
  let folder = root
  check(await directory(root))
  for (const part of path.split('/').slice(0, -1)) {
    folder = join(folder, part)
    if (!(await directory(folder, create))) return false
  }
  return true
}

function stamp(info: BigIntStats) {
  check(info.isFile() && info.nlink === 1n)
  return [identity(info), info.size, info.mtimeNs, info.ctimeNs].join(':')
}

// Match both the opened handle and its directory entry. Bound allocations by
// the initial size even if another process is still writing the file.
async function snapshotFile(root: string, path: string, budget: { left: number }) {
  if (!(await parents(root, path))) return null
  const target = join(root, path)
  const before = await entry(target)
  if (!before) return null
  const version = stamp(before)
  const limit = (classify(path)?.text ? 1 : 32) * 1024 * 1024
  check(before.size <= Math.min(limit, budget.left), oversized)
  budget.left -= Number(before.size)
  check((await realpath(target)) === target)
  const file = await open(
    target,
    constants.O_RDONLY | (constants.O_NOFOLLOW ?? 0) | (constants.O_NONBLOCK ?? 0),
  )
  try {
    check(stamp(await file.stat({ bigint: true })) === version)
    const data = Buffer.alloc(Number(before.size))
    for (let offset = 0; offset < data.length;) {
      const { bytesRead } = await file.read(data, offset, data.length - offset, offset)
      check(bytesRead > 0)
      offset += bytesRead
    }
    check(stamp(await file.stat({ bigint: true })) === version)
    check(
      stamp(await lstat(target, { bigint: true })) === version &&
        (await realpath(target)) === target,
    )
    const hash = createHash('sha256').update(version).update('\0').update(data).digest('hex')
    return { hash, data }
  } finally {
    await file.close()
  }
}

function shareable(path: string, data: Buffer) {
  if (!classify(path)?.text) return
  const text = new TextDecoder('utf-8', { fatal: true }).decode(data)
  safeText(text, data.length, false)
  check(!privateSetting.test(text), 'Remove sensitive settings from the approved files.')
}

function outside(root: string, target: string) {
  const path = relative(root, target)
  return isAbsolute(path) || path === '..' || path.startsWith('..' + sep)
}

async function roots(base: string, project: Project, runId: string) {
  const root = project.root
  const stage = workspaceFolder(base, runId)
  check(root && (project.kind === 'import' || project.kind === 'workspace'))
  absolute(root)
  check(outside(root, base) && outside(base, root))
  const rootId = await directory(root)
  check(rootId && (await directory(base)))
  if (project.kind === 'workspace') {
    check((await workspaceId(root)) === project.id)
  } else {
    const file = project.descriptor
    check(
      file && dirname(file) === root && /\.uproject$/i.test(file) && isBriefPath(basename(file)),
    )
    const descriptor = await snapshotFile(root, basename(file), { left: 1024 * 1024 })
    check(descriptor)
    const value = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(descriptor.data))
    check(Number.isSafeInteger(value?.FileVersion) && value.FileVersion > 0)
  }
  return { root, rootId, stage }
}

async function copyInput(stage: string, path: string, data: Buffer) {
  const target = join(stage, path)
  const file = await open(target, 'wx', 0o600)
  try {
    const info = await file.stat({ bigint: true })
    check(
      stamp(info) === stamp(await lstat(target, { bigint: true })) &&
        (await realpath(target)) === target,
    )
    await file.writeFile(data)
  } finally {
    await file.close()
  }
  const initial = await snapshotFile(stage, path, { left: data.length })
  check(initial && initial.data.equals(data))
  return initial.hash
}

export async function stageWorkspace(
  base: string,
  project: Project,
  runId: string,
  inputs: string[],
  outputs: string[],
  scope: WorkspaceSnapshot['scope'],
): Promise<WorkspaceSnapshot> {
  return guarded(async () => {
    check(!project.archived)
    runKey(runId)
    resources(project.id, inputs, outputs, [])
    const paths = scopeFiles(inputs, outputs, scope)
    const snapshot: WorkspaceSnapshot = {
      projectId: project.id,
      runId,
      scope,
      rootId: null,
      stageId: null,
      files: [],
    }
    if (!paths.length) return snapshot
    const approvedInputs = new Set(inputs)
    const approvedOutputs = new Set(outputs)
    const { root, rootId, stage } = await roots(base, project, runId)
    const budget = { left: treeBytes }
    const copies = new Map<string, Buffer>()
    for (const path of paths) {
      const source = await snapshotFile(root, path, budget)
      const input = approvedInputs.has(path)
      if (input) {
        check(source, 'An approved input is missing. Refresh Game Files and review the scope.')
        shareable(path, source.data)
        copies.set(path, source.data)
      }
      snapshot.files.push({
        path,
        input,
        output: approvedOutputs.has(path),
        original: source?.hash ?? null,
        initial: null,
      })
    }
    check(await directory(dirname(stage), true))
    await mkdir(stage, { mode: 0o700 })
    snapshot.rootId = rootId
    snapshot.stageId = await directory(stage)
    check(snapshot.stageId)
    for (const item of snapshot.files) {
      check(await parents(stage, item.path, true))
      const data = copies.get(item.path)
      if (data) item.initial = await copyInput(stage, item.path, data)
      copies.delete(item.path)
    }
    const { conflicts, artifacts } = await verifyWorkspace(base, project, snapshot)
    check(
      !conflicts.length && !artifacts.length,
      'Files changed while preparing the workspace. Review the scope again.',
    )
    return snapshot
  })
}

// Reject undeclared entries before reading any output contents. There are
// at most 64 approved paths, each with at most 20 components.
async function checkContents(stage: string, paths: string[]) {
  const allowed = new Set(paths)
  const dirs = new Set([''])
  for (const path of paths) {
    let folder = ''
    for (const name of path.split('/').slice(0, -1)) {
      folder = folder ? folder + '/' + name : name
      dirs.add(folder)
    }
  }
  for (const folder of dirs) {
    const current = join(stage, folder)
    check(await directory(current))
    for await (const item of await opendir(current)) {
      const path = folder ? folder + '/' + item.name : item.name
      check(
        (item.isDirectory() && dirs.has(path)) || (item.isFile() && allowed.has(path)),
        'The workspace contains an unexpected file or folder. Review the isolated output.',
      )
    }
  }
}

export async function verifyWorkspace(base: string, project: Project, snapshot: WorkspaceSnapshot) {
  return guarded(async () => {
    const { projectId, runId, scope, files, stageId } = snapshot
    check(!project.archived && project.id === projectId)
    runKey(runId)
    list(files, 2 * maxBriefFiles)
    const inputs = files.filter((item) => item.input === true).map((item) => item.path)
    const outputs = files.filter((item) => item.output === true).map((item) => item.path)
    resources(projectId, inputs, outputs, [])
    const paths = scopeFiles(inputs, outputs, scope)
    check(paths.length === files.length)
    const conflicts: string[] = []
    const artifacts: string[] = []
    if (!paths.length) {
      check(snapshot.rootId === null && stageId === null)
      return { conflicts, artifacts }
    }
    const { root, rootId, stage } = await roots(base, project, runId)
    check(rootId === snapshot.rootId && stageId && (await directory(stage)) === stageId)
    await checkContents(stage, paths)
    const sourceBudget = { left: treeBytes }
    const stageBudget = { left: treeBytes }
    const digest = (hash: unknown) => typeof hash === 'string' && /^[a-f0-9]{64}$/.test(hash)
    for (const item of files) {
      const { path, input, output, original, initial } = item
      check(typeof input === 'boolean' && typeof output === 'boolean' && (input || output))
      check(digest(original) || (!input && original === null))
      check(input ? digest(initial) : initial === null)
      const source = await snapshotFile(root, path, sourceBudget)
      if ((source?.hash ?? null) !== original) conflicts.push(path)
      const copy = await snapshotFile(stage, path, stageBudget)
      check(!input || copy, 'An approved input is missing from the isolated workspace.')
      if (copy && copy.hash !== initial) {
        check(output, 'An input changed outside the approved output scope.')
        shareable(path, copy.data)
        artifacts.push(path)
      }
    }
    check((await directory(root)) === rootId && (await directory(stage)) === stageId)
    return { conflicts, artifacts }
  })
}
