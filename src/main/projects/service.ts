import { validView, defaultView } from '../../shared/loft'
import { randomUUID } from 'node:crypto'
import { realpath } from 'node:fs/promises'

import type { Library, Project, ProjectAction, ProjectReply } from '../../shared/projects'
import { ProjectDatabase } from './database'
import { createWorkspace, setupGit, workspaceDestination } from './workspace'
import { checkManifest, directory, moveRoot, projectView, withDescriptor, within } from './unreal'
import { parseAction } from './validation'
import { ProjectMonitor } from './monitor'

export interface ProjectDialogs {
  folder(title: string): Promise<string | null>
  descriptor(): Promise<string | null>
  artwork(): Promise<string | null>
  backup(): Promise<string | null>
}

export const defaultRoot = 'C:\\coding\\codex\\games'

function errorMessage(error: unknown) {
  if (!(error instanceof Error)) return 'The project operation failed.'
  switch ((error as NodeJS.ErrnoException).code) {
    case 'ENOENT':
      return 'Location not found. Check the selected file or the games folder in Settings.'
    case 'EEXIST':
      return 'The destination already exists. Choose a new name.'
    case 'EACCES':
    case 'EPERM':
      return 'Access denied. Choose a location you can access.'
    case undefined:
      return error.message.slice(0, 360)
    default:
      return 'Operation failed. Check the file, disk space and permissions and retry.'
  }
}

export class ProjectService {
  private monitor: ProjectMonitor
  private warning: string | null = null
  private monitoring = ''
  private closed = false
  private pending = Promise.resolve()

  constructor(
    private db: ProjectDatabase,
    private dialogs: ProjectDialogs,
    notify: () => void,
  ) {
    this.monitor = new ProjectMonitor(notify, () => {
      if (!this.warning) {
        this.warning = 'Live monitoring is limited. Use Refresh to verify paths.'
        notify()
      }
    })
  }

  // Serialize native pickers, filesystem work and the subsequent DB changes as one request.
  async request(payload: unknown): Promise<ProjectReply> {
    const task = this.pending.then(async (): Promise<ProjectReply> => {
      if (this.closed) return { ok: false, error: 'Library is closing.' }
      try {
        const action = parseAction(payload)
        const cancelled = await this.apply(action)
        return { ok: true, cancelled, library: await this.library() }
      } catch (error) {
        return { ok: false, error: errorMessage(error) }
      }
    })
    this.pending = task.then(() => {})
    return task
  }

  async close() {
    this.closed = true
    await this.pending
    try {
      await this.monitor.close()
    } finally {
      this.db.close()
    }
  }

  // Local camera preferences only. Avoid a library rescan for every pan.
  loft(id: unknown, view: unknown) {
    if (this.closed || typeof id !== 'string' || id !== this.db.active()) return null
    const key = 'loft:' + id
    if (view === null) {
      const saved = this.db.getSetting(key)
      if (saved) {
        try {
          const parsed: unknown = JSON.parse(saved)
          if (validView(parsed)) return parsed
        } catch { /* Ignore malformed preferences. */ }
      }
      return defaultView
    }
    if (!validView(view)) return null
    this.db.setSetting(key, JSON.stringify(view))
    return view
  }

  private gamesRoot() {
    return this.db.getSetting('gamesRoot') ?? defaultRoot
  }

  private async library(): Promise<Library> {
    const records = this.db.list()
    const activeId = this.db.active()
    const current = records.find((p) => p.id === activeId)
    const identity = JSON.stringify([current?.id, current?.root, current?.paths, current?.descriptor])
    if (this.monitoring !== identity) this.warning = null
    this.monitoring = identity
    await this.monitor.follow(current ?? null)
    const projects = await Promise.all(
      records.map(async (p) => {
        const view = await projectView(p)
        if (p.engine !== view.engine) this.db.update({ ...p, engine: view.engine })
        return view
      }),
    )
    return {
      projects,
      activeId,
      databaseFile: this.db.file,
      gamesRoot: this.gamesRoot(),
      warning: this.warning,
    }
  }

  private checkRoot(target: string, id: string) {
    if (
      this.db
        .list()
        .some(
          (other) =>
            other.id !== id && other.root && (within(other.root, target) || within(target, other.root)),
        )
    ) {
      throw new Error(
        'That folder is already registered or overlaps a registered game. Choose another folder or relink the project.',
      )
    }
  }

  private async provision(p: Project): Promise<Project> {
    const parent = await directory(this.gamesRoot())
    this.checkRoot(workspaceDestination(parent, p.name), p.id)
    const workspace = await createWorkspace(parent, p.name, p.id)
    const paths = { ...workspace.paths, ...p.paths, unreal: workspace.paths.unreal! }
    return { ...p, ...workspace, paths, kind: 'workspace' }
  }

  private async create(action: Extract<ProjectAction, { type: 'create' }>): Promise<boolean> {
    const now = new Date().toISOString()
    const { name, description, kind } = action
    let p: Project = {
      id: randomUUID(),
      kind,
      name,
      description,
      artwork: null,
      root: null,
      paths: {},
      descriptor: null,
      engine: null,
      archived: false,
      createdAt: now,
      updatedAt: now,
      lastOpenedAt: null,
      gitIssue: null,
    }
    if (kind === 'import') {
      const file = await this.dialogs.descriptor()
      if (!file) return true
      p = await withDescriptor(p, file)
    }
    if (kind === 'workspace') p = await this.provision(p)
    if (kind === 'import' && p.root) this.checkRoot(p.root, p.id)
    try {
      this.db.insert(p)
    } catch (error) {
      if (kind === 'workspace')
        throw new Error(
          'Workspace created but registration failed. Keep the files and check the studio database before retrying.',
          { cause: error },
        )
      throw error
    }
    this.db.select(p.id)
    return false
  }

  private async apply(action: ProjectAction): Promise<boolean> {
    switch (action.type) {
      case 'refresh':
        return false
      case 'close':
        this.db.select(null)
        return false
      case 'create':
        return this.create(action)
      case 'pickRoot': {
        const selected = await this.dialogs.folder('Choose the parent folder for new games')
        if (!selected) return true
        this.db.setSetting('gamesRoot', await directory(selected))
        return false
      }
      case 'resetRoot':
        this.db.setSetting('gamesRoot', defaultRoot)
        return false
      case 'backup': {
        const location = await this.dialogs.backup()
        if (!location) return true
        this.db.backup(location)
        return false
      }
    }
    if (!('id' in action)) throw new Error('A project ID is required.')
    const p = this.db.get(action.id)
    if (p.archived && action.type !== 'restore' && action.type !== 'remove')
      throw new Error('Restore this archived project first.')
    let next = { ...p }
    switch (action.type) {
      case 'provision':
        if (p.kind !== 'plan' || p.root)
          throw new Error('Only a planning record can become a new workspace.')
        next = await this.provision(p)
        break
      case 'remove':
        this.db.remove(p.id)
        return false
      case 'select':
        this.db.select(p.id)
        return false
      case 'edit':
        next.name = action.name
        next.description = action.description
        break
      case 'archive':
        next.archived = true
        break
      case 'restore':
        next.archived = false
        break
      case 'clearArtwork':
        next.artwork = null
        break
      case 'artwork': {
        const data = await this.dialogs.artwork()
        if (!data) return true
        next.artwork = data
        break
      }
      case 'link': {
        const file = await this.dialogs.descriptor()
        if (!file) return true
        next = await withDescriptor(p, file)
        if (next.kind === 'import') next.gitIssue = null
        break
      }
      case 'map': {
        if (action.key === 'unreal' && p.descriptor)
          throw new Error('Relink the Unreal descriptor instead.')
        const folder = await this.dialogs.folder('Choose the ' + action.key + ' folder for ' + p.name)
        if (!folder) return true
        next.paths = { ...p.paths, [action.key]: await directory(folder) }
        break
      }
      case 'relinkRoot': {
        if (p.kind !== 'workspace') throw new Error('Choose the Unreal descriptor to relink this game.')
        const folder = await this.dialogs.folder('Locate the moved game workspace')
        if (!folder) return true
        const root = await directory(folder)
        await checkManifest(root, p.id)
        next = moveRoot(p, root)
        break
      }
      case 'git': {
        if (!p.root || p.kind === 'plan' || (await realpath(p.root)) !== p.root) {
          throw new Error('Relink the original game before setting up Git.')
        }
        if (p.kind === 'workspace') await checkManifest(p.root, p.id)
        else if ((await projectView(p)).status === 'Disconnected')
          throw new Error('Relink the .uproject first.')
        next.gitIssue = await setupGit(p.root, p.kind)
        break
      }
      default:
        throw new Error('Unsupported project action.')
    }
    if (next.root && next.root !== p.root) this.checkRoot(next.root, next.id)
    this.db.update({ ...next, updatedAt: new Date().toISOString() })
    return false
  }
}
