import { randomUUID } from 'node:crypto'
import type { DatabaseSync } from 'node:sqlite'
import type { ControlReply } from '../../shared/work-sessions'
import { active, appendActivity } from '../activity/store.ts'
import { fields, identifier, requireStudio } from './input.ts'
import { isStale } from './session-read.ts'

// Version 26 keeps older clients from ignoring a pending stop. The request is
// durable and independent of the employee's reported state and last update.
export function controlSchema(db: DatabaseSync) {
  const column = db.prepare(
    "SELECT type FROM pragma_table_info('studio_sessions') WHERE name='stop_requested_at'",
  ).get()
  if (!column) {
    db.exec(`ALTER TABLE studio_sessions ADD COLUMN stop_requested_at TEXT
      CHECK(stop_requested_at IS NULL OR ended IS NULL)`)
  } else if (column.type !== 'TEXT') {
    throw Error('Unexpected session control schema.')
  }
  db.exec('CREATE INDEX IF NOT EXISTS studio_task_history ON studio_sessions(project_id,task_id,updated DESC)')
}

// The caller holds the writer transaction. The renderer can neither choose
// the credited employee nor close a different attempt after a stale read.
export function controlSession(db: DatabaseSync, projectId: string, input: unknown): ControlReply {
  active(db, projectId)
  fields(input, ['type','sessionId','lastEventId','confirmedStopped'])
  const { type } = input
  requireStudio(type === 'request-stop' || type === 'release')
  if (type === 'request-stop') fields(input, ['type','sessionId','lastEventId'])
  const sessionId = identifier(input.sessionId)
  const expected = identifier(input.lastEventId)
  const session = db.prepare(`SELECT task_id,state,updated,stop_requested_at FROM studio_sessions
    WHERE project_id=? AND id=? AND last_event=? AND ended IS NULL`).get(projectId, sessionId, expected)
  requireStudio(session, 'The session changed. Refresh Operations before continuing.')
  const closing = type === 'release'
  if (closing) {
    requireStudio(input.confirmedStopped === true, 'Confirm that work has stopped before releasing.')
    requireStudio(session.stop_requested_at || session.state === 'Blocked' ||
      session.state === 'Interrupted' || isStale(String(session.updated)),
      'Request a stop before releasing active work.')
  } else {
    requireStudio(!session.stop_requested_at, 'A stop has already been requested.')
  }
  const eventId = randomUUID()
  const now = new Date().toISOString()
  const state = closing ? 'Cancelled' : String(session.state)
  const summary = closing
    ? 'Technical director confirmed work stopped and released the session. Task stage unchanged.'
    : 'Technical director requested a stop. Waiting for acknowledgement.'
  // Control events are local operator actions, never progress by an employee.
  const event = { schemaVersion: 1, projectId, taskId: session.task_id, eventId, sessionId,
    runId: sessionId, source: 'tool', timestamp: now, type: closing ? 'work.completed' : 'work.progress',
    payload: { summary } }
  requireStudio(appendActivity(db, projectId, [{ origin: 'report', input: event }]) === 1)
  db.prepare(`INSERT INTO studio_events(project_id,session_id,event_id,command,state)
    VALUES(?,?,?,?,?)`).run(projectId, sessionId, eventId, type, state)
  const write = db.prepare(`UPDATE studio_sessions SET last_event=?,state=?,stop_requested_at=?,
    updated=?,ended=? WHERE id=? AND project_id=? AND last_event=? AND ended IS NULL`)
    .run(eventId, state, closing ? null : now, closing ? now : String(session.updated),
      closing ? now : null, sessionId, projectId, expected)
  requireStudio(write.changes === 1)
  if (closing) db.prepare('DELETE FROM studio_reservations WHERE session_id=?').run(sessionId)
  return { ok: true, projectId, sessionId }
}
