import { constants, type BigIntStats } from 'node:fs'
import { lstat, mkdir, open, realpath, type FileHandle } from 'node:fs/promises'
import { dirname, isAbsolute, join, parse, relative, resolve } from 'node:path'
import { safeText } from '../../shared/skill-validation.ts'

const unsafe = 'Check the original game workspace, its manifest and its local activity folder.'

export function activityPath(root: string) {
  return join(root, '.ai-studio', 'local', 'activity.jsonl')
}

async function entry(path: string) {
  try {
    return await lstat(path, { bigint: true })
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return null
    throw error
  }
}

async function directory(path: string) {
  const info = await entry(path)
  if (!info) return false
  if (!info.isDirectory() || relative(path, await realpath(path))) throw new Error(unsafe)
  return true
}

function ordinary(stat: BigIntStats) {
  return stat.isFile() && stat.nlink === 1n
}

function matches(first: BigIntStats, next: BigIntStats | null) {
  return next && ordinary(next) && first.dev === next.dev && first.ino === next.ino
}

// Recheck both the opened handle and the directory entry. Windows does not
// provide O_NOFOLLOW, and the path could have changed during the open.
async function openLocal(path: string, append: boolean) {
  const before = await entry(path)
  if (!before && !append) return null
  if (before && (!ordinary(before) || relative(path, await realpath(path)))) throw new Error(unsafe)
  const flags = append
    ? constants.O_RDWR | constants.O_APPEND | (before ? 0 : constants.O_CREAT | constants.O_EXCL)
    : constants.O_RDONLY
  const handle = await open(
    path,
    flags | (constants.O_NOFOLLOW ?? 0) | (constants.O_NONBLOCK ?? 0),
    0o600,
  )
  try {
    const actual = await handle.stat({ bigint: true })
    if (
      !ordinary(actual) ||
      (before && !matches(actual, before)) ||
      !matches(actual, await entry(path)) ||
      relative(path, await realpath(path))
    )
      throw new Error(unsafe)
    return handle
  } catch (error) {
    await handle.close()
    throw error
  }
}

export async function workspaceId(root: string): Promise<string> {
  if (
    !isAbsolute(root) ||
    resolve(root) === parse(root).root ||
    (process.platform === 'win32' && !/^[a-z]:[\\/]/i.test(root)) ||
    !(await directory(root)) ||
    !(await directory(join(root, '.ai-studio')))
  )
    throw new Error(unsafe)
  const path = join(root, '.ai-studio', 'project.json')
  const file = await openLocal(path, false)
  if (!file) throw new Error(unsafe)
  try {
    const info = await file.stat({ bigint: true })
    if (!info.size || info.size > 4096n) throw new Error(unsafe)
    const data = Buffer.alloc(Number(info.size) + 1)
    const { bytesRead } = await file.read(data, 0, data.length, 0)
    const after = await entry(path)
    if (
      bytesRead !== Number(info.size) ||
      !matches(info, after) ||
      after?.mtimeNs !== info.mtimeNs ||
      after.ctimeNs !== info.ctimeNs
    )
      throw new Error(unsafe)
    const text = new TextDecoder('utf-8', { fatal: true }).decode(data.subarray(0, bytesRead))
    const value = JSON.parse(text)
    if (
      value?.schemaVersion !== 1 ||
      typeof value.id !== 'string' ||
      !/^[a-zA-Z0-9][a-zA-Z0-9_.:-]{0,127}$/.test(value.id)
    )
      throw new Error(unsafe)
    safeText(value.id, 128)
    return value.id
  } catch {
    throw new Error(unsafe)
  } finally {
    await file.close()
  }
}

async function localFolder(root: string, projectId: string) {
  if ((await workspaceId(root)) !== projectId) throw new Error(unsafe)
  return directory(dirname(activityPath(root)))
}

export async function openActivityLog(root: string, projectId: string): Promise<FileHandle | null> {
  if (!(await localFolder(root, projectId))) return null
  return openLocal(activityPath(root), false)
}

// Only the explicit CLI report command creates the local exchange.
export async function openReportDestination(root: string, projectId: string): Promise<FileHandle> {
  const path = activityPath(root)
  if (!(await localFolder(root, projectId))) {
    await mkdir(dirname(path), { mode: 0o700 }).catch((error: NodeJS.ErrnoException) => {
      if (error.code !== 'EEXIST') throw error
    })
    if (!(await localFolder(root, projectId))) throw new Error(unsafe)
  }
  const file = await openLocal(path, true)
  if (!file) throw new Error(unsafe)
  return file
}
