import { lstat, open, realpath } from 'node:fs/promises'
import { basename, dirname, extname, isAbsolute, join, relative, sep } from 'node:path'
import { pathKeys, type Project, type ProjectView } from '../../shared/projects.ts'

export async function isDirectory(folder: string): Promise<boolean> {
  try {
    return (await lstat(folder)).isDirectory()
  } catch {
    return false
  }
}

export async function directory(folder: string): Promise<string> {
  const canonical = await realpath(folder)
  if (!(await isDirectory(canonical))) throw new Error('Choose an accessible folder.')
  return canonical
}

export function within(root: string, path: string) {
  const rel = relative(root, path)
  return !isAbsolute(rel) && rel !== '..' && !rel.startsWith('..' + sep)
}

export async function readBounded(path: string, maximum: number) {
  const metadata = await lstat(path)
  if (!metadata.isFile() || metadata.size === 0 || metadata.size > maximum) {
    throw new Error('Choose a regular, nonempty file under ' + Math.round(maximum / 1024) + ' KB.')
  }
  const file = await open(path, 'r')
  try {
    const data = Buffer.alloc(metadata.size + 1)
    let pos = 0
    while (pos < data.length) {
      const { bytesRead } = await file.read(data, pos, data.length - pos, pos)
      if (!bytesRead) break
      pos += bytesRead
    }
    if (pos !== metadata.size) throw new Error('File changed while reading. Try again.')
    return data.subarray(0, pos)
  } finally {
    await file.close()
  }
}

async function readObject(file: string) {
  const contents = await readBounded(file, 1024 * 1024)
  try {
    const value: unknown = JSON.parse(contents.toString('utf8').replace(/^\uFEFF/, ''))
    if (value && typeof value === 'object' && !Array.isArray(value))
      return value as Record<string, unknown>
  } catch {
    /* report the bad file without echoing untrusted JSON */
  }
  throw new Error('Expected a valid JSON object in the selected file.')
}

export async function readDescriptor(file: string) {
  if (extname(file).toLowerCase() !== '.uproject') throw new Error('Choose an Unreal .uproject file.')
  const { FileVersion: version, EngineAssociation: engine } = await readObject(file)
  if (typeof version !== 'number' || !Number.isSafeInteger(version) || version < 1) {
    throw new Error('Invalid Unreal descriptor. A positive integer FileVersion is required.')
  }
  if (
    engine !== undefined &&
    (typeof engine !== 'string' || engine.length > 256 || [...engine].some((c) => c.charCodeAt(0) < 32))
  ) {
    throw new Error('Invalid Unreal EngineAssociation.')
  }
  return typeof engine === 'string' && engine.trim() ? engine.trim() : null
}

export async function checkManifest(root: string, id: string) {
  const path = join(root, '.ai-studio', 'project.json')
  if (!(await isDirectory(join(root, '.ai-studio'))) || (await readObject(path)).id !== id) {
    throw new Error('Choose the original game workspace containing its matching .ai-studio manifest.')
  }
}

export async function verifyGameFolder(project: Project) {
  if (!project.root || (await realpath(project.root)) !== project.root)
    throw new Error('Relink game folder.')
  if (project.kind === 'workspace') await checkManifest(project.root, project.id)
  if (project.kind === 'import') {
    const file = project.descriptor
    if (!file || (await realpath(file)) !== file || !within(project.root, file))
      throw new Error('Relink game descriptor.')
    await readDescriptor(file)
  }
}

export function moveRoot(p: Project, root: string): Project {
  const old = p.root
  const rebase = (path: string) => (old && within(old, path) ? join(root, relative(old, path)) : path)
  const paths = { ...p.paths }
  for (const key of pathKeys) {
    const path = paths[key]
    if (path) paths[key] = rebase(path)
  }
  return { ...p, root, paths, descriptor: p.descriptor && rebase(p.descriptor) }
}

export async function withDescriptor(p: Project, selection: string): Promise<Project> {
  const file = await realpath(selection)
  const folder = dirname(file)
  const engine = await readDescriptor(file)
  if (p.kind === 'workspace') {
    if (!p.root || !within(p.root, file))
      throw new Error(
        'Select a .uproject inside this workspace. If it moved, relink the workspace first.',
      )
    await checkManifest(p.root, p.id)
  }
  const next = p.kind === 'workspace' ? { ...p, paths: { ...p.paths } } : moveRoot(p, folder)
  next.paths.unreal = folder
  if (p.kind !== 'workspace') {
    next.kind = 'import'
    if (!next.paths.assets && (await isDirectory(join(folder, 'Content'))))
      next.paths.assets = join(folder, 'Content')
  }
  next.name ||= basename(file, extname(file)).slice(0, 80)
  return { ...next, descriptor: file, engine }
}

export async function projectView(p: Project): Promise<ProjectView> {
  const issues: string[] = []
  let disconnected = false
  let engine = p.engine
  let git = false
  if (p.root) {
    if (!(await isDirectory(p.root))) {
      issues.push('Project folder is missing or inaccessible.')
      disconnected = true
    } else {
      if (p.kind === 'workspace') {
        try {
          await checkManifest(p.root, p.id)
        } catch {
          issues.push('Workspace identity could not be verified. Relink the original folder.')
          disconnected = true
        }
      }
      try {
        const stat = await lstat(join(p.root, '.git'))
        git = stat.isDirectory() || stat.isFile()
      } catch {
        /* some imports do not use Git */
      }
      if (!git && p.kind === 'workspace' && !p.gitIssue) issues.push('Game Git repository is missing.')
    }
  }
  if (p.descriptor && !disconnected) {
    try {
      if ((await realpath(p.descriptor)) !== p.descriptor) throw new Error('Path changed')
      engine = await readDescriptor(p.descriptor)
    } catch {
      issues.push('Unreal descriptor is missing, invalid or inaccessible. Relink the .uproject file.')
      disconnected = true
    }
  }
  if (!disconnected) {
    for (const key of pathKeys) {
      const folder = p.paths[key]
      if (folder && !(await isDirectory(folder))) issues.push('Missing folder: ' + key)
    }
  }
  const status = p.archived
    ? 'Archived'
    : disconnected
      ? 'Disconnected'
      : issues.length || p.gitIssue
        ? 'Attention'
        : p.descriptor
          ? 'Connected'
          : 'Planning'
  return { ...p, engine, issues, git, status }
}
