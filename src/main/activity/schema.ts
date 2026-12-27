import { maxActivityBytes } from '../../shared/activity.ts'

// Migration 18. Attribution is historical. Roster changes or a task rename
// should never alter a saved report. Only removing the project deletes it.
export const activitySchema = `
  CREATE TABLE IF NOT EXISTS activity_events (
    sequence INTEGER PRIMARY KEY,
    project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
    event_id TEXT NOT NULL,
    received_at TEXT NOT NULL,
    event TEXT NOT NULL CHECK (
      length(CAST(event AS BLOB)) BETWEEN 1 AND ${maxActivityBytes}
      AND json_valid(event) AND json_extract(event,'$.projectId') IS project_id
      AND json_extract(event,'$.eventId') IS event_id
    ),
    employee_name TEXT,
    task_title TEXT,
    feature_id TEXT,
    milestone_id TEXT,
    CHECK((task_title IS NULL)=(feature_id IS NULL)),
    CHECK(milestone_id IS NULL OR feature_id IS NOT NULL),
    UNIQUE(project_id,event_id)
  ) STRICT;
  CREATE INDEX IF NOT EXISTS activity_timeline ON activity_events(project_id,sequence);

  CREATE TABLE IF NOT EXISTS activity_cursors (
    project_id TEXT PRIMARY KEY REFERENCES projects(id) ON DELETE CASCADE,
    identity TEXT NOT NULL CHECK(length(identity) BETWEEN 1 AND 512),
    offset INTEGER NOT NULL CHECK(offset BETWEEN 0 AND 9007199254740991),
    fingerprint TEXT NOT NULL CHECK(length(fingerprint)<=128),
    discarding INTEGER NOT NULL CHECK(discarding IN (0,1))
  ) STRICT;

  CREATE TABLE IF NOT EXISTS activity_diagnostics (
    id INTEGER PRIMARY KEY,
    project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
    reason TEXT NOT NULL CHECK(reason IN ('malformed','oversize','invalid','reference','conflict')),
    at TEXT NOT NULL
  ) STRICT;
  CREATE INDEX IF NOT EXISTS activity_issues ON activity_diagnostics(project_id,id);
`
