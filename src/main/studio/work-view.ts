import type { DatabaseSync } from 'node:sqlite'
import type { WorkEvent, WorkReply, WorkSummary } from '../../shared/work-sessions'
import { isExecution } from '../../shared/execution.ts'
import { active } from '../activity/store.ts'
import { fields, identifier, requireStudio } from './input.ts'
import { isStale } from './session-read.ts'

const pageSize = 25
const reportLimit = 40

// Prefer the decision saved at the time of review. Current task status can
// belong to a later round with different findings or even a different owner.
const command = `CASE WHEN e.command='review' THEN
  CASE json_extract(r.receipt,'$.status')
    WHEN 'In progress' THEN 'changes-requested'
    WHEN 'Awaiting approval' THEN 'review-passed'
    ELSE e.command END
  ELSE e.command END`
const reports = `JOIN activity_events a ON a.project_id=e.project_id AND a.event_id=e.event_id
  LEFT JOIN studio_receipts r ON r.project_id=e.project_id AND r.request_id=e.event_id`
const query = `SELECT s.id,s.project_id AS projectId,s.task_id AS taskId,s.employee_id AS employeeId,
  s.role,s.state,s.started,s.updated,s.ended,s.last_event AS lastEventId,
  t.status AS taskStatus,t.feature_id AS featureId,f.title AS feature,
  json_extract(s.snapshot,'$.number') AS number,json_extract(s.snapshot,'$.title') AS title,
  json_extract(s.snapshot,'$.employee') AS employee,json_extract(s.snapshot,'$.execution') AS execution,
  CASE WHEN s.role='Reviewer' THEN json_extract(s.snapshot,'$.handoff.reviewer.department')
    ELSE coalesce(json_extract(s.snapshot,'$.handoff.owner.department'),
      json_extract(s.snapshot,'$.assignment.departmentName')) END AS department,
  ${command} AS command,json_extract(a.event,'$.payload.summary') AS summary,
  (SELECT json_extract(activity.event,'$.payload.progress')
    FROM studio_events prior JOIN activity_events activity
      ON activity.project_id=prior.project_id AND activity.event_id=prior.event_id
    WHERE prior.session_id=s.id AND prior.project_id=s.project_id
      AND json_type(activity.event,'$.payload.progress')='integer'
    ORDER BY prior.sequence DESC LIMIT 1) AS progress
  FROM studio_sessions s
  JOIN tasks t ON t.project_id=s.project_id AND t.id=s.task_id
  JOIN build_features f ON f.project_id=t.project_id AND f.id=t.feature_id
  JOIN studio_events e ON e.project_id=s.project_id AND e.session_id=s.id AND e.event_id=s.last_event
  ${reports} WHERE s.project_id=?`

function summary(row: unknown): WorkSummary {
  const item = row as Omit<WorkSummary,'stale'>
  requireStudio(item && isExecution(item.execution), 'Choose an attempt in this game.')
  return { ...item, stale: !item.ended && isStale(item.updated) }
}

function offset(value: unknown, fallback: number) {
  if (value === undefined) return fallback
  requireStudio(typeof value === 'number' && Number.isSafeInteger(value) && value >= 0)
  return value
}

// Use a consistent snapshot while the conversation can still be reporting.
// Return only the UI fields. Do not expose the raw assignment or instructions.
export function workView(db: DatabaseSync, projectId: string, input: unknown): WorkReply {
  active(db, projectId)
  fields(input, ['type','taskId','offset','sessionId','before'])
  if (input.type === 'list') {
    fields(input, ['type','taskId','offset'])
    const task = input.taskId === undefined ? null : identifier(input.taskId)
    if (task) requireStudio(db.prepare('SELECT 1 FROM tasks WHERE project_id=? AND id=?').get(projectId, task))
    const rows = db.prepare(query + ` AND (? IS NULL OR s.task_id=?)
      ORDER BY s.ended IS NULL DESC,s.updated DESC,s.rowid DESC LIMIT ? OFFSET ?`)
      .all(projectId, task, task, pageSize + 1, offset(input.offset, 0))
    return { ok: true, type: 'list', projectId, more: rows.length > pageSize,
      sessions: rows.slice(0, pageSize).map(summary) }
  }
  fields(input, ['type','sessionId','before'])
  requireStudio(input.type === 'detail')
  const id = identifier(input.sessionId)
  const before = offset(input.before, Number.MAX_SAFE_INTEGER)
  requireStudio(before > 0)
  const session = summary(db.prepare(query + ' AND s.id=?').get(projectId, id))
  const row = db.prepare('SELECT snapshot FROM studio_sessions WHERE project_id=? AND id=?').get(projectId, id)!
  const snapshot = JSON.parse(String(row.snapshot))
  const person = session.role === 'Reviewer' ? snapshot.handoff?.reviewer : snapshot.handoff?.owner
  const skills = person?.skills ?? (session.role === 'Owner' ? snapshot.assignment.skills : [])
  const rows = db.prepare(`SELECT e.sequence,e.event_id AS eventId,${command} AS command,e.state,
    json_extract(a.event,'$.timestamp') AS at,json_extract(a.event,'$.payload.summary') AS summary,
    json_extract(a.event,'$.payload.progress') AS progress,json_extract(a.event,'$.payload.files') AS files
    FROM studio_events e ${reports}
    WHERE e.project_id=? AND e.session_id=? AND e.sequence<? ORDER BY e.sequence DESC LIMIT ?`)
    .all(projectId, id, before, reportLimit + 1)
  const events = rows.slice(0, reportLimit).reverse().map(row => ({
    ...row, files: row.files ? JSON.parse(String(row.files)) : [],
  })) as WorkEvent[]
  return { ok: true, type: 'detail', projectId, session, skills, events, older: rows.length > reportLimit,
    inputs: snapshot.inputs, outputs: snapshot.outputs, tools: snapshot.tools }
}
