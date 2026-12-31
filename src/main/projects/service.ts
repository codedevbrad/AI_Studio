import { fields, requireStudio, StudioError } from '../studio/input.ts'
import { defaults, type IntegrationReply } from '../../shared/integration.ts'
import { preferences, preferencesKey } from '../studio/integration.ts'
import type { ControlReply, WorkReply } from '../../shared/work-sessions'
import type { LiveReply } from '../../shared/live-review'
import type { TimelineReply } from '../../shared/runs'
import { RunError } from '../orchestration/ledger'
import type { RunReply } from '../../shared/runs'
import type { BriefReply } from '../../shared/execution-brief'
import { prepareHandoff } from '../orchestration/brief'
import type { ActivitySearchReply } from '../../shared/activity-search'
import { ActivityAlerts } from '../activity/alerts'
import { monitorActivity } from '../activity/record'
import type { ActivityMonitor } from '../activity/monitor'
import type { ActivityReply, SignalsReply } from '../../shared/activity'
import { exportHandoff, verifyCommit } from '../game-build/handoff'
import { preview } from '../game-build/preview'
import type { FileReply } from '../../shared/game-files'
import { catalog, checkedGameFile, readGameText } from '../game-build/catalog'
import { readyForApproval } from '../../shared/milestone-plan'
import { taskProgress } from '../../shared/task-progress'
import type { TaskReply, Task, TaskEvent } from '../../shared/tasks'
import { transitionError } from '../../shared/task-workflow'
import { latestReview } from '../../shared/task-review'
import { parseTaskAction, TaskError } from '../tasks/validation'
import type { BuildReply } from '../../shared/game-build'
import { parseBuildAction, BuildError } from '../game-build/validation'
import {
  needsWorkspace,
  skillFailure,
  skillRequest,
  type SkillDialogs,
} from '../team/skill-actions'
import type { SkillReply } from '../../shared/skills'
import type { TeamReply } from '../../shared/team'
import { roundDesks } from '../../shared/seating'
import { validView, defaultView } from '../../shared/loft'
import { randomUUID } from 'node:crypto'
import { realpath } from 'node:fs/promises'

import type { Library, Project, ProjectAction, ProjectReply } from '../../shared/projects'
import { ProjectDatabase } from './database'
import { createWorkspace, setupGit, workspaceDestination } from './workspace'
import {
  checkManifest,
  readDescriptor,
  directory,
  moveRoot,
  projectView,
  withDescriptor,
  within,
} from './unreal'
import { isPreference, parseAction } from './validation'
import { ProjectMonitor } from './monitor'

export interface ProjectDialogs extends SkillDialogs {
  confirmTask?(
    game: string,
    task: Task,
    submission: TaskEvent,
    review: TaskEvent,
    note: string,
  ): Promise<boolean>
  confirmMilestone?(
    game: string,
    milestone: string,
    action: 'approve' | 'reopen',
    count: number,
    taskCount: number,
  ): Promise<boolean>
  confirmGameHandoff?(name: string, root: string): Promise<boolean>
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

function historyRequest(value: unknown, allowFocus: boolean) {
  if (!value || typeof value !== 'object' || Object.getPrototypeOf(value) !== Object.prototype ||
      !Object.hasOwn(value, 'type') || !('type' in value) || value.type !== 'read') throw Error()
  const keys = Object.keys(value)
  if (keys.length === 1) return
  if (allowFocus && keys.length === 2 && 'focusId' in value && typeof value.focusId === 'string' &&
      /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(value.focusId)) return value.focusId
  throw Error()
}

export class ProjectService {
  private monitor: ProjectMonitor
  private activityMonitor: ActivityMonitor
  private warning: string | null = null
  private monitoring = ''
  private closed = false
  private pending = Promise.resolve()

  constructor(
    protected readonly db: ProjectDatabase,
    private dialogs: ProjectDialogs,
    notify: () => void,
    onActivity: (id: string) => void = () => {},
    private alerts?: ActivityAlerts,
  ) {
    this.activityMonitor = monitorActivity(
      db,
      (id, run) => this.withActive(id, run),
      () => {
        if (!this.closed && !this.warning) {
          this.warning =
            'Activity monitoring is limited. Check the game and its local activity folder.'
          notify()
        }
      },
      (id, count) => {
        if (this.closed || db.active() !== id) return
        onActivity(id)
        if (this.alerts && db.getSetting('activity:alerts:' + id) === '1') {
          try {
            this.alerts.announce(id, db.activityAttention(id, count))
          } catch {
            // A notification failure must never retry a committed file change.
            this.alerts = undefined
            this.warning = 'Desktop alerts are unavailable. Open Activity to review updates.'
            notify()
          }
        }
      },
    )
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

  // Run in the same queue as selection and relinking, with identity checked at execution.
  withActive<T>(id: unknown, run: (project: Project) => Promise<T>): Promise<T> {
    return this.selected(id, true, run)
  }

  async activitySignals(id: unknown): Promise<SignalsReply> {
    try {
      return await this.withActive<SignalsReply>(id, async (game) => {
        if (game.kind === 'plan' ? !this.db.hasSessions(game.id) : !game.root)
          throw Error('No local game or recorded work.')
        const signals = this.db.activitySignals(game.id).filter(s => s.source !== 'simulation' && s.source !== 'live')
        return { ok: true, signals }
      })
    } catch {
      return {
        ok: false,
        error: 'Employee activity is unavailable. Check the selected game folder.',
      }
    }
  }

  async activitySearch(id: unknown, query: unknown): Promise<ActivitySearchReply> {
    try {
      return await this.selected<ActivitySearchReply>(id, false, async (game) => ({
        ok: true,
        result: this.db.activitySearch(game.id, query),
      }))
    } catch {
      return { ok: false, error: 'Check your activity filters and the selected game.' }
    }
  }

  async activityAlerts(id: unknown, enabled?: unknown): Promise<boolean | null> {
    if (!this.alerts || (enabled !== undefined && typeof enabled !== 'boolean')) return null
    return this.selected(id, false, async (game) => {
      const key = 'activity:alerts:' + game.id
      if (typeof enabled === 'boolean') this.db.setSetting(key, enabled ? '1' : '0')
      return this.db.getSetting(key) === '1'
    }).catch(() => null)
  }

  async activityRead(id: unknown, through?: unknown): Promise<number | null> {
    if (through !== undefined && typeof through !== 'number') return null
    return this.selected(id, false, async (game) => this.db.activityRead(game.id, through)).catch(
      () => null,
    )
  }

  async activity(id: unknown, before?: unknown): Promise<ActivityReply> {
    if (
      before !== undefined &&
      (typeof before !== 'number' || !Number.isSafeInteger(before) || before < 1)
    )
      return { ok: false, error: 'Invalid activity page.' }
    try {
      return await this.selected<ActivityReply>(id, false, async (project) => ({
        ok: true,
        page: this.db.activityPage(project.id, before),
      }))
    } catch {
      return { ok: false, error: 'Select this game to read its activity.' }
    }
  }

  gameFiles(id: unknown, action: unknown): Promise<FileReply> {
    return this.withActive<FileReply>(id, async (project) => {
      if (action && typeof action === 'object' && 'type' in action) {
        const count = Object.keys(action).length
        if (
          count === 2 &&
          action.type === 'export' &&
          'version' in action &&
          typeof action.version === 'number' &&
          Number.isSafeInteger(action.version)
        ) {
          const result = this.db.gameBuild(project.id, { type: 'read' })
          if (!result.ok || result.build.version !== action.version || !project.root)
            return {
              ok: false,
              error: 'Open a connected game and refresh its records before exporting.',
            }
          if (!(await this.dialogs.confirmGameHandoff?.(project.name, project.root)))
            return { ok: true, type: 'export', path: null }
          try {
            return { ok: true, type: 'export', path: await exportHandoff(project, result.build) }
          } catch (err) {
            return {
              ok: false,
              error: err instanceof BuildError ? err.message : 'Unable to write this handoff.',
            }
          }
        }
        if (count === 1 && action.type === 'catalog')
          return { ok: true, type: 'catalog', catalog: await catalog(project) }
        if (count === 2 && 'path' in action && typeof action.path === 'string') {
          if (action.type === 'preview') {
            try {
              return { ok: true, type: 'preview', preview: await preview(project, action.path) }
            } catch {
              return {
                ok: false,
                error:
                  'Preview unavailable. Check file access, format and size. GLB must be static, embedded and at most 30,000 triangles.',
              }
            }
          }
          if (action.type === 'text') {
            try {
              return { ok: true, type: 'text', text: await readGameText(project, action.path) }
            } catch {
              return {
                ok: false,
                error:
                  'Cannot display this file. Check its location, text format, privacy and 256 KiB size limit.',
              }
            }
          }
        }
      }
      return { ok: false, error: 'Invalid Game Files request.' }
    }).catch(() => ({
      ok: false,
      error: 'Cannot reach this game folder. Check the connection in Project Settings.',
    }))
  }

  async liveReview(id: unknown, action: unknown): Promise<LiveReply> {
    try {
      return await this.selected<LiveReply>(id, false, async (game) => {
        historyRequest(action, false)
        return { ok: true, projectId: game.id, runs: this.db.live.list(game.id), otherActive: false }
      })
    } catch {
      return { ok: false, error: 'Choose a game to read its provider history.' }
    }
  }

  async integration(input: unknown): Promise<IntegrationReply> {
    try {
      fields(input, ['type', 'preferences', 'projectId'])
      if (input.type === 'preferences') {
        fields(input, ['type'])
        const saved = this.db.getSetting(preferencesKey)
        return { ok: true, type: 'preferences', preferences: saved === null ? { ...defaults } : preferences(JSON.parse(saved), true) }
      }
      if (input.type === 'save') {
        fields(input, ['type', 'preferences'])
        const values = preferences(input.preferences)
        this.db.setSetting(preferencesKey, JSON.stringify(values))
        return { ok: true, type: 'preferences', preferences: values }
      }
      fields(input, ['type', 'projectId'])
      requireStudio(input.type === 'status' || input.type === 'diagnose')
      const id = this.db.active()
      requireStudio(input.projectId === id, 'The selected game changed. Refresh Settings.')
      const game = id ? await projectView(this.db.get(id)) : null
      requireStudio(this.db.active() === id, 'The selected game changed. Refresh Settings.')
      return { ok: true, type: 'status', status: this.db.integrationStatus(game, input.type === 'diagnose') }
    } catch (error) {
      return { ok: false, error: error instanceof StudioError ? error.message : 'Unable to access local Studio settings.' }
    }
  }

  async controlSession(id: unknown, action: unknown): Promise<ControlReply> {
    try {
      return await this.selected<ControlReply>(id, false, async game => this.db.controlSession(game.id, action))
    } catch (error) {
      return { ok: false, error: error instanceof StudioError
        ? error.message : 'Refresh Operations and check that this session is still open in this game.' }
    }
  }

  async workSessions(id: unknown, input: unknown): Promise<WorkReply> {
    try {
      return await this.selected<WorkReply>(id, false, async (game) => this.db.workSessions(game.id, input))
    } catch {
      return { ok: false, error: 'Refresh work sessions and choose a task or attempt from this game.' }
    }
  }

  async runTimeline(id: unknown): Promise<TimelineReply> {
    try {
      return await this.selected<TimelineReply>(id, false, async (game) => ({
        ok: true,
        projectId: game.id,
        runs: [...this.db.live.timeline(game.id), ...this.db.runs.timeline(game.id)].sort(
          (a, b) => {
            const busy = (state: string) =>
              Number(['starting', 'running', 'waiting', 'interrupted', 'stopping'].includes(state))
            return busy(b.state) - busy(a.state) || b.updatedAt.localeCompare(a.updatedAt)
          },
        ),
      }))
    } catch {
      return { ok: false, error: 'Rehearsal history is unavailable for this game.' }
    }
  }

  async runs(id: unknown, input: unknown): Promise<RunReply> {
    try {
      return await this.selected<RunReply>(id, false, async (game) => {
        const focus = historyRequest(input, true)
        const runs = this.db.runs.list(game.id)
        if (focus && !runs.some(run => run.id === focus)) runs.push(this.db.runs.get(game.id, focus))
        return { ok: true, snapshot: { projectId: game.id, runs, paused: true, limit: 0, otherActive: 0, waiting: {} } }
      })
    } catch (error) {
      return {
        ok: false,
        error:
          error instanceof RunError
            ? error.message
            : 'Check the selected game and refresh Operations.',
      }
    }
  }

  async executionBrief(
    id: unknown,
    action: unknown,
    copy: (text: string) => void,
  ): Promise<BriefReply> {
    try {
      return await this.selected<BriefReply>(id, false, async (game) =>
        prepareHandoff(this.db, game.id, action, copy),
      )
    } catch {
      return {
        ok: false,
        error: 'Check the selected game and its current assignment, then refresh the brief.',
      }
    }
  }

  async tasks(id: unknown, action: unknown): Promise<TaskReply> {
    try {
      const request = parseTaskAction(action)
      return await this.selected<TaskReply>(id, false, async (project) => {
        if (
          (request.type === 'transition' || request.type === 'move') &&
          request.to === 'Completed'
        ) {
          const current = this.db.tasks(project.id, { type: 'read' })
          if (!current.ok) return current
          const { version, tasks, history } = current.snapshot
          const task = tasks.find((t) => t.id === request.id)
          if (!task || version !== request.version || task.locked)
            return { ok: false, error: 'Refresh this game and choose an editable task.' }
          // Moving inside the completed column only changes board order.
          if (task.status !== 'Completed') {
            const error = transitionError(task, tasks, request.to, request.reason)
            if (error) return { ok: false, error }
            const review = latestReview(history, task.id)
            const submission = history.find(
              (e) => e.taskId === task.id && e.review?.kind === 'Submitted',
            )
            if (!submission || review?.review?.kind !== 'Review passed')
              return {
                ok: false,
                error: 'Return the task for changes and submit delivery evidence before approval.',
              }
            if (!this.dialogs.confirmTask)
              return { ok: false, error: 'Technical approval requires desktop confirmation.' }
            if (
              !(await this.dialogs.confirmTask(
                project.name,
                task,
                submission,
                review,
                request.reason,
              ))
            )
              return { ok: false, error: 'Approval cancelled. The task remains open.' }
          }
        }
        return this.db.tasks(project.id, request)
      })
    } catch (error) {
      return {
        ok: false,
        error: error instanceof TaskError ? error.message : 'Reopen the selected game and retry.',
      }
    }
  }

  gameBuild(id: unknown, action: unknown): Promise<BuildReply> {
    let request
    try {
      request = parseBuildAction(action)
    } catch (error) {
      return Promise.resolve({
        ok: false,
        error: error instanceof BuildError ? error.message : 'Invalid Game Build request.',
      })
    }
    const needsRoot =
      request.type === 'link' || request.type === 'file-note' ||
      (request.type === 'scene' && !!request.value) ||
      (request.type === 'revision' && !!request.value.commit)
    return this.selected<BuildReply>(id, needsRoot, async (project) => {
      if (request.type === 'approve' || request.type === 'reopen') {
        // Show trusted names from the selected game's current snapshot.
        // The write rechecks selection, eligibility and version after the prompt.
        const current = this.db.gameBuild(project.id, { type: 'read' })
        if (!current.ok) return current
        const { milestones, features, version } = current.build
        const milestone = milestones.find((m) => m.id === request.id)
        if (!milestone || version !== request.version)
          return { ok: false, error: 'Refresh this game before reviewing a milestone.' }
        if (request.type === 'approve' && !readyForApproval(milestone, features))
          return { ok: false, error: 'Only milestones with all cards done can be approved.' }
        if (request.type === 'reopen' && !milestone.approvedAt)
          return { ok: false, error: 'This milestone is already open.' }
        if (!this.dialogs.confirmMilestone)
          return { ok: false, error: 'Milestone confirmation is unavailable.' }
        const scope = new Set(
          features.filter((f) => f.milestoneId === milestone.id).map((f) => f.id),
        )
        const tasks = this.db.tasks(project.id, { type: 'read' })
        if (!tasks.ok || tasks.snapshot.version !== version)
          return { ok: false, error: 'Refresh this game before reviewing its tasks.' }
        const progress = taskProgress(tasks.snapshot.tasks, scope)
        if (request.type === 'approve' && !progress.ready)
          return {
            ok: false,
            error:
              'Complete the remaining required tasks and their prerequisites before approving this milestone.',
          }
        const confirmed = await this.dialogs.confirmMilestone(
          project.name,
          milestone.title,
          request.type,
          scope.size,
          progress.total,
        )
        if (!confirmed) return current
      }
      // Existing references remain editable when a source goes missing.
      // Never trust new paths, including previously linked but unverified pins.
      try {
        if (request.type === 'link') await checkedGameFile(project, request.path)
        if (request.type === 'file-note' || (request.type === 'scene' && request.value)) {
          const current = this.db.gameBuild(project.id, { type: 'read' })
          if (!current.ok) return current
          if (current.build.version !== request.version)
            return { ok: false, error: 'Game Build changed. Refresh before saving.' }
          if (request.type === 'file-note') {
            const { path, inputs } = request.value
            const saved = current.build.fileNotes?.find(note => note.path === path)
            if (!saved) await checkedGameFile(project, path)
            for (const input of inputs)
              if (!saved?.inputs.includes(input)) await checkedGameFile(project, input)
          } else if (request.value) {
            const { featureId, image, pins } = request.value
            const saved = current.build.scenes?.find(scene => scene.featureId === featureId)
            if (saved?.image !== image) await preview(project, image)
            const known = new Set(saved?.pins.map(pin => pin.path))
            for (const pin of pins)
              if (!known.has(pin.path)) await checkedGameFile(project, pin.path)
          }
        }
      } catch {
        return { ok: false, error: 'File unavailable. Refresh Game Files and try again.' }
      }
      if (
        request.type === 'revision' &&
        request.value.commit &&
        !(await verifyCommit(project, request.value.commit))
      )
        return { ok: false, error: 'Choose a recent commit from this game’s current branch.' }
      return this.db.gameBuild(project.id, request)
    }).catch((error) => ({
      ok: false,
      error: error instanceof BuildError ? error.message : 'Reopen the selected game and retry.',
    }))
  }

  skills(id: unknown, action: unknown): Promise<SkillReply> {
    return this.selected(id, needsWorkspace(action), (project) =>
      skillRequest(this.db, project, action, this.dialogs),
    ).catch(skillFailure)
  }

  protected async selected<T>(
    id: unknown,
    verifyFolder: boolean,
    run: (project: Project) => Promise<T>,
  ): Promise<T> {
    const task = this.pending.then(async () => {
      if (this.closed || typeof id !== 'string' || id !== this.db.active())
        throw new Error('Select this game in Studio first.')
      const project = this.db.get(id)
      if (project.archived) throw new Error('Archived game.')
      if (verifyFolder && project.root) {
        if ((await realpath(project.root)) !== project.root) throw new Error('Relink game folder.')
        if (project.kind === 'workspace') await checkManifest(project.root, id)
        if (project.kind === 'import') {
          const file = project.descriptor
          if (!file || (await realpath(file)) !== file || !within(project.root, file))
            throw new Error('Relink game descriptor.')
          await readDescriptor(file)
        }
      }
      return run(project)
    })
    this.pending = task.then(
      () => {},
      () => {},
    )
    return task
  }

  // New project setup needs the shared directory even when no game is selected.
  workforce() {
    return this.pending.then(() => {
      if (this.closed) return null
      try {
        return this.db.workforce()
      } catch {
        return null
      }
    })
  }

  // Staffing lives entirely in SQLite. A disconnected game drive must not prevent planning.
  team(id: unknown, action: unknown): Promise<TeamReply> {
    const task = this.pending.then((): TeamReply => {
      try {
        if (this.closed || typeof id !== 'string' || id !== this.db.active())
          return { ok: false, error: 'Open the selected game before changing its team.' }
        return this.db.team(id, action)
      } catch {
        return { ok: false, error: 'Unable to access the team. Refresh the directory and retry.' }
      }
    })
    this.pending = task.then(() => {})
    return task
  }

  preferences(id: unknown, value: unknown) {
    if (this.closed || typeof id !== 'string' || id !== this.db.active()) return null
    if (value !== null && !isPreference(value)) return null
    const saved = this.db.preferences(id, value)
    // Older libraries can resume on this page without rewriting their other preferences.
    if (saved.page === 'inspiration') saved.page = 'game-build'
    return isPreference(saved) ? saved : null
  }

  async close() {
    this.closed = true
    const stopping = this.activityMonitor.close()
    await this.pending
    try {
      await Promise.all([stopping, this.monitor.close()])
    } finally {
      this.db.close()
    }
  }

  // Local camera preferences only. Avoid a library rescan for every pan.
  loft(id: unknown, view: unknown) {
    if (this.closed || typeof id !== 'string' || id !== this.db.active()) return null
    const key = 'loft:' + id
    const minimum = roundDesks(this.db.highestDesk(id) + 1)
    if (view === null) {
      const saved = this.db.getSetting(key)
      if (saved) {
        try {
          const parsed: unknown = JSON.parse(saved)
          if (validView(parsed))
            return { ...parsed, count: Math.max(minimum, roundDesks(parsed.count)) }
        } catch {
          /* Ignore malformed preferences. */
        }
      }
      return { ...defaultView, count: minimum }
    }
    if (!validView(view) || view.count !== roundDesks(view.count) || view.count < minimum)
      return null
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
    const identity = JSON.stringify([
      current?.id,
      current?.root,
      current?.paths,
      current?.descriptor,
    ])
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
    if (!this.closed) this.activityMonitor.follow(projects.find((p) => p.id === activeId) ?? null)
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
            other.id !== id &&
            other.root &&
            (within(other.root, target) || within(target, other.root)),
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
    const workspace = await createWorkspace(parent, p.name, p.id, p.setup, p)
    const paths = { ...workspace.paths, ...p.paths, unreal: workspace.paths.unreal! }
    return {
      ...p,
      ...workspace,
      paths,
      kind: 'workspace',
      ...(p.setup ? { setupStep: p.setup.remote === 'later' ? 'done' : 'remote' } : {}),
    }
  }

  private async create(action: Extract<ProjectAction, { type: 'create' }>): Promise<boolean> {
    const now = new Date().toISOString()
    const { name, description, kind } = action
    // Reject a stale or malformed plan before creating any files or opening a picker.
    const staffing = this.db.previewStaffing(action.staffing)
    let p: Project = {
      id: randomUUID(),
      ...(action.overview ? { overview: action.overview } : {}),
      ...(action.setup
        ? {
            setup: action.setup,
            setupStep: kind === 'import' && action.setup.remote !== 'later' ? 'remote' : 'done',
          }
        : {}),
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
      this.db.insert(p, staffing)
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
      case 'setupStep':
        if (!p.setup || this.db.active() !== p.id)
          throw new Error('Open this game to resume setup.')
        next.setupStep = action.step
        break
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
        if (action.overview) next.overview = action.overview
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
        if (p.kind === 'plan' && next.setup)
          next.setupStep = next.setup.remote === 'later' ? 'done' : 'remote'
        break
      }
      case 'map': {
        if (action.key === 'unreal' && p.descriptor)
          throw new Error('Relink the Unreal descriptor instead.')
        const folder = await this.dialogs.folder(
          'Choose the ' + action.key + ' folder for ' + p.name,
        )
        if (!folder) return true
        next.paths = { ...p.paths, [action.key]: await directory(folder) }
        break
      }
      case 'relinkRoot': {
        if (p.kind !== 'workspace')
          throw new Error('Choose the Unreal descriptor to relink this game.')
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
        next.gitIssue = await setupGit(p.root, p.kind, p.setup)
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
