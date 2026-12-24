import { watch, type FSWatcher } from 'chokidar'
import { join, normalize } from 'node:path'
import { stat } from 'node:fs/promises'
import type { Project } from '../../shared/projects'

// Monitor the selected project's registered locations only. The stat fallback
// detects directory moves on Windows when the underlying watcher loses its handle.
export class ProjectMonitor {
  private stop?: () => Promise<void>
  private identity = ''

  constructor(
    private notify: () => void,
    private onError: () => void,
    private pollMs = 5000,
  ) {}

  async follow(project: Project | null) {
    const root = project?.root
    const paths = project
      ? [
          ...new Set([
            ...(root ? [root, join(root, '.git')] : []),
            ...Object.values(project.paths),
            ...(project.descriptor ? [project.descriptor] : []),
            ...(root && project.kind === 'workspace' ? [join(root, '.ai-studio', 'project.json')] : []),
          ]),
        ]
      : []
    const identity = JSON.stringify([project?.id, paths])
    if (this.identity === identity) return
    await this.close()
    this.identity = identity
    if (!paths.length) return
    const selected = new Set(paths.map((p) => normalize(p).toLowerCase()))
    let timer: ReturnType<typeof setTimeout>
    const changed = () => {
      clearTimeout(timer)
      timer = setTimeout(() => {
        if (this.identity === identity) this.notify()
      }, 120)
    }
    let watcher: FSWatcher | undefined
    const failed = () => {
      if (this.identity === identity) this.onError()
    }
    try {
      watcher = watch(paths, {
        depth: 0,
        ignoreInitial: true,
        followSymlinks: false,
        ignored: (path) => !selected.has(normalize(path).toLowerCase()),
      })
      watcher.on('error', failed).on('all', changed)
    } catch {
      failed()
    }
    const signature = async () =>
      JSON.stringify(
        await Promise.all(
          paths.map(async (p) => {
            try {
              const s = await stat(p)
              return s.isDirectory() ? s.ino : [s.mtimeMs, s.size]
            } catch {
              return null
            }
          }),
        ),
      )
    let previous = await signature()
    const interval = setInterval(async () => {
      const current = await signature()
      if (current !== previous && this.identity === identity) changed()
      previous = current
    }, this.pollMs)
    interval.unref()
    this.stop = async () => {
      clearTimeout(timer)
      clearInterval(interval)
      await watcher?.close()
    }
  }

  async close() {
    this.identity = ''
    const stop = this.stop
    delete this.stop
    await stop?.()
  }
}
