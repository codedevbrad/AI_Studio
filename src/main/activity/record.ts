import { randomUUID } from 'node:crypto'
import type { ActivityEvent } from '../../shared/activity'
import type { Project, ProjectView } from '../../shared/projects'
import type { ProjectDatabase } from '../projects/database'
import { ActivityMonitor, type Observation } from './monitor'
import { readActivityBatch } from './reader'

type Selected = <T>(id: string, run: (current: Project) => Promise<T>) => Promise<T>
const labels = {
  'file.created': 'File created',
  'file.deleted': 'File deleted',
  'file.modified': 'File modified',
}

function observation(projectId: string, { type, path }: Observation): ActivityEvent {
  return {
    schemaVersion: 1,
    eventId: randomUUID(),
    timestamp: new Date().toISOString(),
    source: 'filesystem',
    type,
    projectId,
    payload: { summary: labels[type], files: [path] },
  }
}

// Queue one page at a time alongside project selection and relinking. A
// subscription that outlives A → B → A cannot append to the new selection.
export function monitorActivity(
  db: ProjectDatabase,
  selected: Selected,
  onError: () => void,
  onActivity: (id: string, count: number) => void,
  now = Date.now,
) {
  return new ActivityMonitor(async (project: ProjectView, changes, readReports, isCurrent) => {
    const { id } = project
    const matches = (current: Project) =>
      isCurrent() &&
      current.root === project.root &&
      current.kind === project.kind &&
      current.descriptor === project.descriptor
    if (changes.length && isCurrent()) {
      await selected(id, async (current) => {
        if (matches(current)) {
          const added = db.appendActivity(
            id,
            changes.map((change) => ({
              origin: 'observation',
              input: observation(id, change),
            })),
          )
          if (added) onActivity(id, added)
        }
      })
    }
    if (!readReports || project.kind !== 'workspace') return
    // Preserve one transaction and selection check per page. Group up to four
    // pages (512 events) for the feed, desk and alert readers, so a busy log
    // doesn't trigger a full UI refresh after every 128 rows.
    let pending = 0
    let pages = 0
    let since = now()
    function notify() {
      const count = pending
      pending = pages = 0
      since = now()
      if (count && isCurrent()) onActivity(id, count)
    }
    try {
      while (isCurrent()) {
        const more = await selected(id, async (current) => {
          if (!matches(current) || !current.root) return false
          const page = await readActivityBatch(current.root, id, db.activityCursor(id))
          if (!page || !matches(current)) return false
          pending += db.appendActivity(id, page.rows, page.cursor)
          if (++pages === 4 || now() - since >= 100) notify()
          return page.more
        })
        if (!more) return
      }
    } finally {
      // Preserve already committed notifications if the next read failed.
      notify()
    }
  }, onError)
}
