import { constants } from 'node:fs'
import { lstat, open, opendir, realpath } from 'node:fs/promises'
import { extname, isAbsolute, join, parse } from 'node:path'
import type { GameCatalog, GameFile } from '../../shared/game-files'
import type { Project } from '../../shared/projects'
import { safeText } from '../../shared/skill-validation'

const maxFiles = 5000
const metadataBatch = 8
const maxDepth = 20
const maxPath = 512
const maxText = 256 * 1024
const maxPreview = 32 * 1024 * 1024
const unavailable = 'This file is unavailable. Refresh Game Files and check the game folder.'
const generated =
  /^(node_modules|binaries|builds|saved|intermediate|deriveddatacache|reports|__pycache__|dist|out)$/i
const reserved = /^(?:con|prn|aux|nul|conin\$|conout\$|com[1-9¹²³]|lpt[1-9¹²³]) *(?:\.|$)/i
const privateName =
  /(?:^|[_. -])(?:(?:client[-_]?)?secrets?|credentials?|passwords?|(?:access|refresh|session)?tokens?|(?:private|api|access|signing|encryption|secret)[-_]?keys?|keystore|auth|crypto|encryption|env)(?:[_. -]|$)|Default(?:Crypto|Encryption)\.ini$|(?:gh[pousr]_|github_pat_|sk-)[\w-]{12,}|AKIA[A-Z0-9]{16}/i

// Configuration and source files may use quoted JSON keys, Unreal INI keys
// or provider-prefixed names. Match the sensitive suffix in all three cases.
const privateSetting =
  /(?:password|passphrase|secret|token|credentials?|authorization|private[_-]?exponent|(?:api|private|signing|access|encryption|secret|shared)[_-]?key(?:[_-]?id)?)["']?\s*[:=]\s*\S/i

// Use the same narrow rules for discovery and subsequent reads. This also
// rejects Windows streams, device paths, 8.3 aliases and navigation segments.
function component(name: string) {
  return (
    name.length > 0 &&
    name.length <= 255 &&
    name.trim() === name &&
    !name.startsWith('.') &&
    !name.endsWith('.') &&
    !/[<>:"/\\|?*~\p{Cc}\p{Cs}\u202a-\u202e\u2066-\u2069]/u.test(name) &&
    !reserved.test(name) &&
    !generated.test(name) &&
    !privateName.test(name)
  )
}

async function ordinaryDirectory(path: string) {
  if (!(await lstat(path)).isDirectory() || (await realpath(path)) !== path)
    throw new Error(unavailable)
}

// ProjectService.withActive validates the selected game and its workspace
// identity. Mappings elsewhere on disk do not expand the read capability.
async function gameRoot(project: Project) {
  const root = project.root
  if (
    !root ||
    project.archived ||
    project.kind === 'plan' ||
    !isAbsolute(root) ||
    parse(root).root === root ||
    (process.platform === 'win32' && !/^[a-z]:\\/i.test(root))
  )
    throw new Error(unavailable)
  await ordinaryDirectory(root)
  return root
}

async function metadata(path: string) {
  const info = await lstat(path, { bigint: true })
  if (!info.isFile() || info.nlink !== 1n || (await realpath(path)) !== path)
    throw new Error(unavailable)
  return info
}

function sameFile(
  a: Awaited<ReturnType<typeof metadata>>,
  b: Awaited<ReturnType<typeof metadata>>,
) {
  return (
    b.isFile() &&
    b.nlink === 1n &&
    a.dev === b.dev &&
    a.ino === b.ino &&
    a.size === b.size &&
    a.mtimeNs === b.mtimeNs &&
    a.ctimeNs === b.ctimeNs
  )
}

async function boundedRead(path: string, limit: number) {
  const before = await metadata(path)
  if (before.size > limit) throw new Error(unavailable)
  const file = await open(
    path,
    constants.O_RDONLY | (constants.O_NOFOLLOW ?? 0) | (constants.O_NONBLOCK ?? 0),
  )
  try {
    if (!sameFile(before, await file.stat({ bigint: true }))) throw new Error(unavailable)
    const data = Buffer.alloc(Number(before.size))
    let used = 0
    while (used < data.length) {
      const { bytesRead } = await file.read(data, used, data.length - used, used)
      if (!bytesRead) throw new Error(unavailable)
      used += bytesRead
    }
    if (!sameFile(before, await metadata(path))) throw new Error(unavailable)
    return data
  } finally {
    await file.close()
  }
}

const extensions: Record<GameFile['kind'], string> = {
  image: 'png jpg jpeg webp bmp tga tif tiff exr hdr dds psd',
  audio: 'wav mp3 ogg flac m4a aif aiff',
  model: 'blend glb gltf fbx obj abc usd usdz dae stl',
  asset: 'uasset',
  level: 'umap',
  logic: 'h hpp inl c cpp cc cxx cs usf ush',
  document: 'md txt csv',
  config: 'uproject uplugin ini json',
  other: 'ttf otf',
}

const kinds = new Map<string, GameFile['kind']>()
for (const kind of Object.keys(extensions) as GameFile['kind'][]) {
  for (const ext of extensions[kind].split(' ')) kinds.set('.' + ext, kind)
}

function classify(path: string) {
  const ext = extname(path).toLowerCase()
  const kind = kinds.get(ext)
  if (!kind) return null
  const text = kind === 'document' || kind === 'config' || kind === 'logic'
  return { kind, text, ext }
}

// Iterate directories lazily. Bound discovery work as well as the number of
// returned files, even when a folder contains only unrecognised extensions.
export async function catalog(project: Project): Promise<GameCatalog> {
  if (!project.root || project.kind === 'plan') return { files: [], truncated: false }
  const root = await gameRoot(project).catch(() => {
    throw new Error(unavailable)
  })
  const result: GameCatalog = { files: [], truncated: false }
  const folders = ['']
  // Keep directory handles serial, but overlap a small batch of independent
  // lstat/realpath pairs. Never schedule more than the remaining file budget.
  const batch: Omit<GameFile, 'size'>[] = []
  async function collect() {
    await Promise.all(
      batch.map(async (file) => {
        try {
          const { size } = await metadata(join(root, file.path))
          result.files.push({ ...file, size: Number(size) })
        } catch {
          result.truncated = true
        }
      }),
    )
    batch.length = 0
  }
  let visited = 0
  for (const folder of folders) {
    const dir = join(root, folder)
    try {
      await ordinaryDirectory(dir)
      for await (const entry of await opendir(dir)) {
        if (++visited > maxFiles * 4 || result.files.length >= maxFiles) {
          result.truncated = true
          break
        }
        if (!component(entry.name)) continue
        const path = folder ? folder + '/' + entry.name : entry.name
        if (path.length > maxPath || path.split('/').length > maxDepth) {
          result.truncated = true
          continue
        }
        if (entry.isDirectory()) folders.push(path)
        if (!entry.isFile()) continue
        const format = classify(entry.name)
        if (!format) continue
        batch.push({ path, kind: format.kind, text: format.text })
        if (batch.length >= metadataBatch || result.files.length + batch.length >= maxFiles)
          await collect()
      }
    } catch {
      if (!folder) throw new Error(unavailable)
      result.truncated = true
    }
    if (visited > maxFiles * 4 || result.files.length >= maxFiles) {
      if (folders.at(-1) !== folder) result.truncated = true
      break
    }
  }
  if (batch.length) await collect()
  result.files.sort((a, b) => a.path.localeCompare(b.path))
  return result
}

// A stored link may have changed or disappeared. Validate again at the
// point of use, including every parent directory on the route to the file.
export async function checkedGameFile(project: Project, path: string): Promise<string> {
  try {
    if (typeof path !== 'string' || path.length > maxPath || !classify(path))
      throw new Error(unavailable)
    const parts = path.split('/')
    if (parts.length > maxDepth || !parts.every(component)) throw new Error(unavailable)
    let dir = await gameRoot(project)
    for (const part of parts.slice(0, -1)) {
      dir = join(dir, part)
      await ordinaryDirectory(dir)
    }
    const absolute = join(dir, parts.at(-1)!)
    await metadata(absolute)
    return absolute
  } catch {
    throw new Error(unavailable)
  }
}

export async function readGameBytes(
  project: Project,
  path: string,
  limit: number,
): Promise<Buffer> {
  try {
    const absolute = await checkedGameFile(project, path)
    const type = classify(path)!
    if (
      !Number.isSafeInteger(limit) ||
      limit < 1 ||
      !(type.kind === 'image' || type.kind === 'audio' || type.ext === '.glb')
    )
      throw new Error(unavailable)
    return await boundedRead(absolute, Math.min(limit, maxPreview))
  } catch {
    throw new Error('Preview unavailable. Check the file type, size and location.')
  }
}

export async function readGameText(project: Project, path: string): Promise<string> {
  try {
    const absolute = await checkedGameFile(project, path)
    if (!classify(path)?.text) throw new Error(unavailable)
    const contents = new TextDecoder('utf-8', { fatal: true }).decode(
      await boundedRead(absolute, maxText),
    )
    safeText(contents, maxText, false)
    if (privateSetting.test(contents)) throw new Error(unavailable)
    return contents
  } catch {
    throw new Error(
      'Cannot display this file. Check for sensitive data or invalid UTF-8 and the 256 KiB limit.',
    )
  }
}
