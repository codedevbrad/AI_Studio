import type { DatabaseSync } from 'node:sqlite'
import type { WorkChange } from '../../shared/work-change'
import { signalTTL } from '../../shared/activity-state.ts'

export interface WorkCursor {
  projectId: string
  version: number
  activity: number
  session: number
  stale: number
  files: number
}

// One read snapshot for both in-process writes and independent CLI commits.
// The cursor is local to this window. Only invalidations cross the bridge.
export function workCursor(db: DatabaseSync, previous?: WorkCursor): WorkCursor | undefined {
  const row = db.prepare(`SELECT p.id AS projectId,b.version,
    coalesce((SELECT max(sequence) FROM activity_events a WHERE a.project_id=p.id),0) AS activity,
    coalesce((SELECT max(sequence) FROM studio_events e WHERE e.project_id=p.id),0) AS session,
    (SELECT count(*) FROM studio_sessions s WHERE s.project_id=p.id AND s.ended IS NULL
      AND s.updated<=?) AS stale,
    EXISTS(SELECT 1 FROM activity_events a WHERE a.project_id=p.id AND a.sequence>?
      AND json_type(a.event,'$.payload.files')='array') AS files
    FROM selection c JOIN projects p ON p.id=c.project_id
    JOIN build_state b ON b.project_id=p.id WHERE c.singleton=1 AND p.archived=0`)
    .get(new Date(Date.now() - signalTTL).toISOString(), previous?.activity ?? 0)
  return row as unknown as WorkCursor | undefined
}

export function monitorWork(
  read: (previous?: WorkCursor) => WorkCursor | undefined,
  notify: (change: WorkChange) => void,
) {
  let previous: WorkCursor | undefined
  let disposed = false
  let retry = false
  function check(recover = false) {
    if (disposed) return
    try {
      const next = read(previous)
      if (next) {
        const reset = recover || retry || previous?.projectId !== next.projectId
        const tasks = reset || previous?.version !== next.version
        const activity = reset || previous?.activity !== next.activity
        const sessions = tasks || previous?.session !== next.session || previous?.stale !== next.stale
        const files = reset || (activity && !!next.files)
        if (sessions || activity) notify({ projectId: next.projectId, tasks, sessions, activity, files })
      }
      previous = next
      retry = false
    } catch {
      // A locked library or window reload cannot permanently lose an update.
      retry = true
    }
  }
  const timer = setInterval(check, 180)
  timer.unref()
  return {
    check: () => check(),
    recover: () => check(true),
    close() {
      disposed = true
      clearInterval(timer)
    },
  }
}
