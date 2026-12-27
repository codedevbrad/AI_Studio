import { watch, type FSWatcher } from 'chokidar'
import type { Stats } from 'node:fs'
import { lstat, realpath } from 'node:fs/promises'
import { isAbsolute, join, parse, relative, sep } from 'node:path'
import { gamePathComponent } from '../../shared/game-path'
import type { ProjectView } from '../../shared/projects'
import { catalog, classify } from '../game-build/catalog'

export type Observation = {
  type: 'file.created' | 'file.modified' | 'file.deleted'
  path: string
}

type OnChange = (
  project: ProjectView,
  observations: Observation[],
  readReports: boolean,
  isCurrent: () => boolean,
) => Promise<void>

const log = '.ai-studio/local/activity.jsonl'
const transport = new Set(['.ai-studio', '.ai-studio/local', log])
const maxFiles = 5000
const maxEntries = 20000
const batchSize = 128
const handoff = /^Documentation\/Game-Build-[^/]+\.md$/i

function key(root: string, path: string) {
  return relative(root, path).split(sep).join('/')
}

async function ordinary(path: string) {
  return (await lstat(path)).isDirectory() && (await realpath(path)) === path
}

// null means missing. An inaccessible, linked or redirected item is unknown,
// never evidence of a deletion. No game file contents are read here.
async function signature(root: string, path: string, directories: Map<string, Promise<boolean>>) {
  try {
    let parent = root
    for (const name of path.split('/').slice(0, -1)) {
      parent = join(parent, name)
      const valid = directories.get(parent) ?? ordinary(parent)
      directories.set(parent, valid)
      if (!(await valid)) return undefined
    }
    const file = join(root, path)
    const s = await lstat(file, { bigint: true })
    if (!s.isFile() || s.nlink !== 1n || (await realpath(file)) !== file) return undefined
    return [s.dev, s.ino, s.size, s.mtimeNs, s.ctimeNs].join(':')
  } catch (error) {
    return (error as NodeJS.ErrnoException).code === 'ENOENT' ? null : undefined
  }
}

// Each selection has a unique lifetime, including A → B → A. The service
// checks isCurrent again after waiting for its database queue.
class Subscription {
  private active = true
  private watcher?: FSWatcher
  private interval?: ReturnType<typeof setInterval>
  private timer?: ReturnType<typeof setTimeout>
  private readonly known = new Map<string, string>()
  private readonly tracked = new Set<string>()
  private readonly excluded: string[]
  private pending = new Set<string>()
  private reports = false
  private full = false
  private baseline = true
  private busy = false

  constructor(
    private readonly project: ProjectView,
    private readonly root: string,
    private readonly change: OnChange,
    private readonly error: () => void,
  ) {
    this.excluded = [project.paths.builds, project.paths.reports]
      .filter((p): p is string => !!p)
      .map((p) => key(root, p).toLowerCase())
  }

  private current = () => this.active

  private async currentRoot() {
    if (!this.active) return false
    if (!(await ordinary(this.root))) throw new Error('Unavailable game folder.')
    return this.active
  }

  private allowed(path: string) {
    const parts = path.split('/')
    const lower = path.toLowerCase()
    return (
      path.length <= 512 &&
      parts.length <= 20 &&
      parts.every(gamePathComponent) &&
      !handoff.test(path) &&
      !this.excluded.some((dir) => lower === dir || lower.startsWith(dir + '/'))
    )
  }

  // Chokidar may call ignored before it has stat information. Keep eligible
  // directories traversable, but cap subscriptions independently of polling.
  private ignored = (absolute: string, stats?: Stats) => {
    if (!this.active || stats?.isSymbolicLink()) return true
    const path = key(this.root, absolute)
    if (!path) return false
    if (transport.has(path)) return this.project.kind !== 'workspace'
    if (!this.allowed(path)) return true
    if (!stats) return false
    if (!stats.isDirectory() && !(stats.isFile() && Number(stats.nlink) === 1 && classify(path)))
      return true
    if (this.tracked.size >= maxEntries && !this.tracked.has(path)) return true
    this.tracked.add(path)
    return false
  }

  async start(pollMs: number) {
    try {
      if (!(await this.currentRoot())) return
      this.interval = setInterval(this.reconcile, pollMs)
      this.interval.unref()
      this.watcher = watch(this.root, {
        depth: 19,
        followSymlinks: false,
        ignoreInitial: true,
        ignored: this.ignored,
      })
      this.watcher
        .on('error', () => {
          if (this.active) this.error()
        })
        .on('ready', this.reconcile)
        .on('all', (event, absolute) => {
          if (!this.active) return
          const path = key(this.root, absolute)
          if (event === 'unlink' || event === 'unlinkDir') this.tracked.delete(path)
          if (this.project.kind === 'workspace' && transport.has(path)) this.reports = true
          else if (
            event === 'addDir' ||
            event === 'unlinkDir' ||
            !this.allowed(path) ||
            !classify(path)
          )
            return
          else if (this.pending.size >= maxFiles) this.full = true
          else this.pending.add(path)
          this.schedule()
        })
    } catch {
      if (!this.active) return
      this.error()
      if (this.interval) this.reconcile()
    }
  }

  private reconcile = () => {
    this.full = true
    if (this.project.kind === 'workspace') this.reports = true
    this.schedule()
  }

  // One bounded coalescing window, even during continuous editor writes.
  private schedule() {
    if (!this.active || this.timer || this.busy || (this.baseline && !this.full)) return
    this.timer = setTimeout(() => {
      delete this.timer
      void this.flush()
    // A single append can contain hundreds of ready reports. Keep the longer
    // window for editor saves, where rename/write pairs need coalescing.
    }, this.baseline ? 0 : this.reports && !this.full && !this.pending.size ? 25 : 150)
    this.timer.unref()
  }

  // The database accepts finite batches. Only move the baseline after each
  // successful batch so a failed commit can be retried without duplicating
  // earlier observations. The report reader owns a separate cursor.
  private async compare(paths: string[]) {
    const directories = new Map<string, Promise<boolean>>()
    const updates = new Map<string, string | null>()
    const observations: Observation[] = []
    let count = this.known.size
    for (let index = 0; index < paths.length; index += 8) {
      if (!this.active) return
      const group = paths.slice(index, index + 8)
      const stamps = await Promise.all(group.map((path) => signature(this.root, path, directories)))
      for (const [i, path] of group.entries()) {
        const old = this.known.get(path)
        const stamp = stamps[i]
        if (stamp === undefined || stamp === old || (stamp === null && !old)) continue
        if (!old && count >= maxFiles) continue
        if (!old) count++
        if (stamp === null) count--
        updates.set(path, stamp)
        if (!this.baseline)
          observations.push({
            path,
            type: stamp === null ? 'file.deleted' : old ? 'file.modified' : 'file.created',
          })
      }
    }
    if (observations.length && (await this.currentRoot()))
      await this.change(this.project, observations, false, this.current)
    for (const [path, stamp] of updates) {
      if (stamp === null) this.known.delete(path)
      else this.known.set(path, stamp)
    }
  }

  private async flush() {
    this.busy = true
    const paths = this.pending
    const reports = this.reports
    const full = this.full
    this.pending = new Set()
    this.full = this.reports = false
    try {
      if (!(await this.currentRoot())) return
      if (full) {
        // Reuse Game Files' bounded inventory. Missing entries in a truncated
        // inventory are rechecked individually before recording a removal.
        const inventory = await catalog(this.project)
        for (const path of this.known.keys()) paths.add(path)
        for (const file of inventory.files) if (this.allowed(file.path)) paths.add(file.path)
      }
      const entries = [...paths]
      for (let index = 0; index < entries.length; index += batchSize) {
        if (!this.active) return
        await this.compare(entries.slice(index, index + batchSize))
      }
      this.baseline = false
      if (reports && (await this.currentRoot()))
        await this.change(this.project, [], true, this.current)
    } catch {
      if (this.active) this.error()
    } finally {
      this.busy = false
      if (this.pending.size || this.reports || this.full) this.schedule()
    }
  }

  async stop() {
    this.active = false
    clearTimeout(this.timer)
    clearInterval(this.interval)
    await this.watcher?.close()
  }
}

export class ActivityMonitor {
  private subscription?: Subscription
  private identity = ''
  private closing = Promise.resolve()

  constructor(
    private readonly onChange: OnChange,
    private readonly onError: () => void,
    private readonly pollMs = 30000,
  ) {}

  follow(project: ProjectView | null): void {
    const root = project?.root
    if (
      !project ||
      !root ||
      project.kind === 'plan' ||
      project.archived ||
      project.status === 'Archived' ||
      project.status === 'Disconnected' ||
      !isAbsolute(root) ||
      parse(root).root === root ||
      (process.platform === 'win32' && !/^[a-z]:\\/i.test(root))
    ) {
      void this.close()
      return
    }
    const identity = JSON.stringify([project.id, root, project.kind, project.descriptor, project.paths])
    if (this.identity === identity) return
    void this.close()
    this.identity = identity
    this.subscription = new Subscription(project, root, this.onChange, this.onError)
    void this.subscription.start(this.pollMs)
  }

  close(): Promise<void> {
    const previous = this.subscription
    if (previous) {
      delete this.subscription
      this.identity = ''
      // Do not wait for an in-flight callback queued behind ProjectService.close.
      this.closing = Promise.all([this.closing, previous.stop()]).then(
        () => {},
        this.onError,
      )
    }
    return this.closing
  }
}
