import type { DatabaseSync } from 'node:sqlite'
import { signalTTL } from '../../shared/activity-state.ts'
import { fields, identifier, requireStudio, type Fields } from './input.ts'

const columns = `id,project_id AS projectId,task_id AS taskId,employee_id AS employeeId,
  role,state,started,updated,ended,last_event AS lastEventId,stop_requested_at AS stopRequestedAt`

export function isStale(updated: string) {
  return Date.now() - Date.parse(updated) >= signalTTL
}

export function currentSession(db: DatabaseSync, game: string, taskId: string) {
  return db.prepare(`SELECT ${columns}, snapshot FROM studio_sessions
    WHERE project_id=? AND task_id=? AND ended IS NULL`).get(game, taskId)
}

export function sessionQuery(db: DatabaseSync, game: string, body: Fields) {
  if (!Object.hasOwn(body, 'sessionId')) {
    fields(body, ['projectId', 'taskId', 'offset'])
    const offset = body.offset ?? 0
    requireStudio(typeof offset === 'number' && Number.isSafeInteger(offset) && offset >= 0)
    const filter = body.taskId === undefined ? null : identifier(body.taskId)
    const rows = db.prepare(`SELECT ${columns},json_extract(snapshot,'$.title') AS title,
      json_extract(snapshot,'$.employee') AS employee, json_extract(snapshot,'$.execution') AS execution
      FROM studio_sessions WHERE project_id=? AND (? IS NULL OR task_id=?)
      ORDER BY ended IS NULL DESC,updated DESC,rowid DESC LIMIT 100 OFFSET ?`).all(game, filter, filter, offset)
    return { projectId: game, sessions: rows.map(row => ({
      ...row, stale: !row.ended && isStale(String(row.updated)),
    })) }
  }
  fields(body, ['projectId', 'sessionId', 'before'])
  const id = identifier(body.sessionId)
  const before = body.before ?? Number.MAX_SAFE_INTEGER
  requireStudio(typeof before === 'number' && Number.isSafeInteger(before) && before > 0)
  const row = db.prepare(`SELECT ${columns},snapshot FROM studio_sessions WHERE project_id=? AND id=?`).get(game, id)
  requireStudio(row, 'Choose a session from this game.')
  const events = db.prepare(`SELECT e.sequence,e.event_id AS eventId,e.command,e.state,
    json_extract(a.event,'$.timestamp') AS at,json_extract(a.event,'$.payload.summary') AS summary,
    json_extract(a.event,'$.payload.files') AS files FROM studio_events e
    JOIN activity_events a ON a.project_id=e.project_id AND a.event_id=e.event_id
    WHERE e.project_id=? AND e.session_id=? AND e.sequence<? ORDER BY e.sequence DESC LIMIT 50`)
    .all(game, id, before).reverse().map(r => ({ ...r, files: r.files ? JSON.parse(String(r.files)) : [] }))
  return { session: { ...row, snapshot: JSON.parse(String(row.snapshot)),
    stale: !row.ended && isStale(String(row.updated)) }, events }
}
