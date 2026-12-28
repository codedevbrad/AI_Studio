import type { DatabaseSync } from 'node:sqlite'
import { resources } from '../orchestration/resource-keys.ts'

export const sessionSchema = `
CREATE TABLE IF NOT EXISTS studio_sessions (
  id TEXT PRIMARY KEY, project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  task_id TEXT NOT NULL, employee_id TEXT NOT NULL, role TEXT NOT NULL CHECK(role IN ('Owner','Reviewer')),
  snapshot TEXT NOT NULL CHECK(json_valid(snapshot) AND length(snapshot)<=131072),
  state TEXT NOT NULL CHECK(state IN ('Preparing','Working','Testing','Reviewing','Waiting','Blocked','Interrupted','Finished','Cancelled')),
  started TEXT NOT NULL, updated TEXT NOT NULL, ended TEXT,
  last_event TEXT NOT NULL, UNIQUE(project_id,id),
  CHECK((ended IS NOT NULL)=(state IN ('Finished','Cancelled')))
) STRICT;
CREATE UNIQUE INDEX IF NOT EXISTS one_session_per_task ON studio_sessions(project_id,task_id) WHERE ended IS NULL;
CREATE UNIQUE INDEX IF NOT EXISTS one_session_per_employee ON studio_sessions(employee_id) WHERE ended IS NULL;
CREATE INDEX IF NOT EXISTS studio_session_history ON studio_sessions(project_id,updated DESC);
CREATE TABLE IF NOT EXISTS studio_events (
  sequence INTEGER PRIMARY KEY, project_id TEXT NOT NULL, session_id TEXT NOT NULL, event_id TEXT NOT NULL,
  command TEXT NOT NULL, state TEXT NOT NULL, UNIQUE(project_id,event_id),
  FOREIGN KEY(project_id,session_id) REFERENCES studio_sessions(project_id,id) ON DELETE CASCADE,
  FOREIGN KEY(project_id,event_id) REFERENCES activity_events(project_id,event_id) ON DELETE CASCADE
) STRICT;
CREATE INDEX IF NOT EXISTS studio_session_events ON studio_events(session_id,sequence);
CREATE TABLE IF NOT EXISTS studio_reservations (
  resource TEXT PRIMARY KEY, session_id TEXT NOT NULL REFERENCES studio_sessions(id) ON DELETE CASCADE
) STRICT;
CREATE INDEX IF NOT EXISTS studio_session_locks ON studio_reservations(session_id);`

// Check links and reservations before accepting a migration or a restored backup.
export function checkSessionSchema(db: DatabaseSync, version = 26) {
  if (version >= 26 && db.prepare(`SELECT 1 FROM studio_sessions s
      JOIN studio_events e ON e.session_id=s.id AND e.event_id=s.last_event
      JOIN activity_events a ON a.project_id=e.project_id AND a.event_id=e.event_id
      WHERE s.stop_requested_at IS NOT (CASE WHEN e.command='request-stop'
        THEN json_extract(a.event,'$.timestamp') ELSE NULL END) LIMIT 1`).get())
    throw Error('Invalid pending stop request.')
  const invalid = db.prepare(`SELECT 1 FROM studio_sessions s
    LEFT JOIN studio_events e ON e.project_id=s.project_id AND e.event_id=s.last_event
    WHERE e.session_id IS NOT s.id OR e.state IS NOT s.state OR e.sequence IS NOT
      (SELECT max(sequence) FROM studio_events WHERE session_id=s.id)
    LIMIT 1`).get()
  const mismatched = db.prepare(`SELECT 1 FROM studio_events e
    JOIN studio_sessions s ON s.id=e.session_id
    JOIN activity_events a ON a.project_id=e.project_id AND a.event_id=e.event_id
    WHERE json_extract(a.event,'$.sessionId') IS NOT e.session_id
       OR json_extract(a.event,'$.taskId') IS NOT s.task_id
       OR (json_extract(a.event,'$.employeeId') IS NOT s.employee_id AND NOT (
         json_type(a.event,'$.employeeId') IS NULL AND (
           (e.command IN ('reconcile','acknowledge-stop') AND e.state='Cancelled') OR
           (e.command IN ('request-stop','release') AND json_extract(a.event,'$.source')='tool')
         )
       )) LIMIT 1`).get()
  if (invalid || mismatched) throw Error('Invalid session history.')
  const held = db.prepare('SELECT resource FROM studio_reservations WHERE session_id=? ORDER BY resource')
  for (const row of db.prepare('SELECT * FROM studio_sessions').iterate()) {
    const snapshot = JSON.parse(String(row.snapshot))
    const keys = resources(String(row.project_id), snapshot.inputs, snapshot.outputs, snapshot.tools)
    const actual = held.all(row.id!).map(r => r.resource).sort()
    if (JSON.stringify(actual) !== JSON.stringify(row.ended ? [] : keys))
      throw Error('Invalid session reservations.')
  }
}
