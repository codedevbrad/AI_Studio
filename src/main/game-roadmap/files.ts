import { createHash, randomUUID } from 'node:crypto'
import { lstat, mkdir, opendir, realpath, rename, unlink, writeFile } from 'node:fs/promises'
import { dirname, isAbsolute, join, parse } from 'node:path'
import type { Project } from '../../shared/projects'
import { checkManifest, readBounded, readDescriptor } from '../projects/unreal'
import { Conflict, requirePlan, validId } from './validation'

const fileLimit = 64 * 1024
const folderLimit = 2 * 1024 * 1024

async function metadata(path: string) {
  try {
    return await lstat(path)
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return null
    throw error
  }
}

async function checkDirectory(path: string) {
  requirePlan(
    (await lstat(path)).isDirectory() && (await realpath(path)) === path,
    'Use an existing local roadmap folder without redirects.',
  )
}

// Always resolve from the selected game. A directory mapping may intentionally
// point outside the workspace and never authorizes writes there.
export async function roadmapFolder(project: Project, create = false) {
  const { root } = project
  requirePlan(
    root && isAbsolute(root) && parse(root).root !== root && !project.archived,
    'Open a game with a workspace before editing the roadmap.',
  )
  await checkDirectory(root)
  if (project.kind === 'workspace') await checkManifest(root, project.id)
  else {
    const file = project.descriptor
    requirePlan(
      project.kind === 'import' &&
        file &&
        dirname(file) === root &&
        (await realpath(file)) === file,
      'Relink the Unreal project before editing this roadmap.',
    )
    await readDescriptor(file)
  }
  let path = root
  for (const part of ['Documentation', 'Roadmap']) {
    path = join(path, part)
    if (!(await metadata(path))) {
      if (!create) return null
      await mkdir(path)
    }
    await checkDirectory(path)
  }
  return path
}

async function readLocal(path: string) {
  const info = await lstat(path)
  requirePlan(
    info.isFile() && info.nlink === 1 && (await realpath(path)) === path,
    'Roadmap entries must be regular, unlinked files.',
  )
  const data = await readBounded(path, fileLimit)
  const text = new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(data)
  requirePlan(!text.includes('\0'), 'Roadmap documents must contain UTF-8 Markdown.')
  return text
}

export async function documents(folder: string | null, projectId: string) {
  const files = new Map<string, string>()
  let entries = 0
  const hash = createHash('sha256').update(JSON.stringify([folder, projectId]))
  if (folder) {
    const names: string[] = []
    for await (const entry of await opendir(folder)) {
      requirePlan(++entries <= 512, 'Too many files in Documentation/Roadmap.')
      if (/^(?:readme|planning|phase-.*)\.md$/i.test(entry.name)) {
        requirePlan(
          entry.name === 'README.md' ||
            entry.name === 'Planning.md' ||
            (entry.name.endsWith('.md') && validId(entry.name.slice(0, -3))),
          'Use README.md, Planning.md and lowercase phase-<id>.md filenames.',
        )
        names.push(entry.name)
      }
    }
    let size = 0
    for (const name of names.sort()) {
      const source = await readLocal(join(folder, name))
      size += Buffer.byteLength(source)
      requirePlan(size <= folderLimit, 'The roadmap exceeds the 2 MiB limit.')
      files.set(name, source)
      hash.update(name + '\0' + source + '\0')
    }
  }
  // A successful save must never make the next snapshot exceed a read limit.
  function capacity(changes: Map<string, string>) {
    let count = entries
    const merged = new Map(files)
    for (const [name, text] of changes) {
      if (!files.has(name)) count++
      merged.set(name, text)
    }
    requirePlan(count <= 512, 'Too many files in Documentation/Roadmap.')
    const bytes = [...merged.values()].reduce((n, text) => n + Buffer.byteLength(text), 0)
    requirePlan(bytes <= folderLimit, 'The roadmap would exceed the 2 MiB limit.')
  }
  return { files, revision: hash.digest('hex'), capacity }
}

// New files use exclusive creation. Existing documents are replaced only after
// rechecking the bytes read for this revision. No raw filename comes from IPC.
export async function writeDocument(
  folder: string,
  name: string,
  source: string,
  previous?: string,
) {
  requirePlan(Buffer.byteLength(source) <= fileLimit, 'Keep each roadmap file within 64 KiB.')
  await checkDirectory(folder)
  const path = join(folder, name)
  if (previous === undefined) {
    await writeFile(path, source, { flag: 'wx', flush: true })
    return
  }
  const temporary = join(folder, '.studio-' + randomUUID() + '.tmp')
  await writeFile(temporary, source, { flag: 'wx', flush: true })
  try {
    await checkDirectory(folder)
    if ((await readLocal(path)) !== previous) throw new Conflict()
    await rename(temporary, path)
  } catch (error) {
    await unlink(temporary).catch(() => {})
    throw error
  }
}

export async function deleteDocument(folder: string, name: string, previous: string) {
  await checkDirectory(folder)
  const path = join(folder, name)
  if ((await readLocal(path)) !== previous) throw new Conflict()
  await unlink(path)
}
