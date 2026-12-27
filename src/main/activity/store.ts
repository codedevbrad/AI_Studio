import type { DatabaseSync } from 'node:sqlite'
import { isDeepStrictEqual } from 'node:util'
import {
  parseActivity,
  type ActivityDiagnostic,
  type ActivityEvent,
  type ActivityPage,
  type ActivityRecord,
} from '../../shared/activity.ts'

export type ActivityCursor = {
  identity: string
  offset: number
  fingerprint: string
  discarding: boolean
}
export type ActivityInput =
  { origin: 'report' | 'observation'; input: unknown } | { reason: ActivityDiagnostic }

const reasons: ActivityDiagnostic[] = ['malformed', 'oversize', 'invalid', 'reference', 'conflict']
const cursorQuery = 'SELECT identity,offset,fingerprint,discarding FROM activity_cursors'
const issueQuery = 'SELECT reason,at FROM activity_diagnostics'
export const eventQuery = `SELECT sequence,project_id AS projectId,event_id AS eventId,
  received_at AS receivedAt,event,employee_name AS employeeName,task_title AS taskTitle,
  feature_id AS featureId,milestone_id AS milestoneId FROM activity_events`

export function active(db: DatabaseSync, id: string) {
  if (
    !db
      .prepare(
        `SELECT 1 FROM selection s JOIN projects p ON p.id=s.project_id
    WHERE s.singleton=1 AND p.archived=0 AND p.id=?`,
      )
      .get(id)
  ) {
    throw Error('Open this game first.')
  }
}

export type Stored = Omit<ActivityRecord, 'event'> & {
  event: string
  projectId: string
  eventId: string
}

export function decode(row: Stored): ActivityRecord {
  const { event, projectId, eventId, ...record } = row
  const raw = JSON.parse(event)
  const parsed = parseActivity(
    raw,
    projectId,
    raw.source === 'filesystem' ? 'observation' : 'report',
  )
  if (
    parsed.eventId !== eventId ||
    Boolean(parsed.employeeId) !== (record.employeeName !== null) ||
    Boolean(parsed.taskId) !== (record.taskTitle !== null) ||
    !Number.isSafeInteger(record.sequence) ||
    record.sequence < 1 ||
    new Date(record.receivedAt).toISOString() !== record.receivedAt
  )
    throw Error('Check the saved activity records.')
  return { ...record, event: parsed }
}

export function checkActivitySchema(db: DatabaseSync) {
  db.prepare(cursorQuery + ' WHERE project_id=?')
  db.prepare(issueQuery + ' WHERE project_id=? ORDER BY id DESC')
  for (const row of db.prepare(eventQuery).iterate()) decode(row as unknown as Stored)
}

export function readActivityPage(
  db: DatabaseSync,
  id: string,
  before = Number.MAX_SAFE_INTEGER,
): ActivityPage {
  active(db, id)
  if (!Number.isSafeInteger(before) || before < 1) throw Error('Choose a valid activity position.')
  const rows = db
    .prepare(eventQuery + ' WHERE project_id=? AND sequence<? ORDER BY sequence DESC LIMIT 100')
    .all(id, before) as unknown as Stored[]
  const diagnostics = db
    .prepare(issueQuery + ' WHERE project_id=? ORDER BY id DESC LIMIT 20')
    .all(id) as unknown as ActivityPage['diagnostics']
  return { records: rows.map(decode), diagnostics }
}

export function readActivityCursor(db: DatabaseSync, id: string): ActivityCursor | null {
  active(db, id)
  const row = db.prepare(cursorQuery + ' WHERE project_id=?').get(id)
  if (!row) return null
  return {
    identity: String(row.identity),
    offset: Number(row.offset),
    fingerprint: String(row.fingerprint),
    discarding: row.discarding === 1,
  }
}

function writer(db: DatabaseSync, id: string) {
  const previous = db.prepare('SELECT event FROM activity_events WHERE project_id=? AND event_id=?')
  const employee =
    db.prepare(`SELECT e.name FROM memberships m JOIN employees e ON e.id=m.employee_id
    WHERE m.project_id=? AND m.employee_id=? AND e.archived=0`)
  const task =
    db.prepare(`SELECT t.title,t.feature_id,f.milestone_id FROM tasks t JOIN build_features f
    ON f.project_id=t.project_id AND f.id=t.feature_id WHERE t.project_id=? AND t.id=?`)
  const skill = db.prepare(`SELECT 1 FROM skill_versions v JOIN skills s ON s.id=v.skill_id
    WHERE v.skill_id=? AND v.version=? AND s.archived=0`)
  const insert = db.prepare(`INSERT INTO activity_events(project_id,event_id,received_at,event,
    employee_name,task_title,feature_id,milestone_id) VALUES(?,?,?,?,?,?,?,?)`)

  return (row: ActivityInput): 'saved' | 'duplicate' | ActivityDiagnostic => {
    if ('reason' in row) return reasons.includes(row.reason) ? row.reason : 'invalid'
    if (row.origin !== 'report' && row.origin !== 'observation') return 'invalid'
    let event: ActivityEvent
    try {
      event = parseActivity(row.input, id, row.origin)
    } catch {
      return 'invalid'
    }
    const encoded = JSON.stringify(event)
    // Replays remain idempotent even if a credited member or skill has since
    // been archived. A conflicting ID never replaces the first accepted report.
    const prior = previous.get(id, event.eventId)
    if (prior)
      return isDeepStrictEqual(JSON.parse(String(prior.event)), event) ? 'duplicate' : 'conflict'
    const member = event.employeeId ? employee.get(id, event.employeeId) : null
    const linked = event.taskId ? task.get(id, event.taskId) : null
    if ((event.employeeId && !member) || (event.taskId && !linked)) return 'reference'
    if (event.payload.skills?.some((s) => !skill.get(s.id, s.version))) return 'reference'
    insert.run(
      id,
      event.eventId,
      new Date().toISOString(),
      encoded,
      member?.name ?? null,
      linked?.title ?? null,
      linked?.feature_id ?? null,
      linked?.milestone_id ?? null,
    )
    return 'saved'
  }
}

// The caller holds a single immediate transaction across the selection check,
// inserts, diagnostic retention and compare-and-swap of the transport cursor.
export function appendActivity(
  db: DatabaseSync,
  id: string,
  rows: ActivityInput[],
  cursor?: { expected: ActivityCursor | null; next: ActivityCursor },
) {
  if (!Array.isArray(rows) || rows.length > 512) throw Error('Split the activity batch.')
  if (cursor) {
    if (!isDeepStrictEqual(readActivityCursor(db, id), cursor.expected)) {
      throw Error('Activity cursor changed. Read this game again.')
    }
  } else active(db, id)
  const write = writer(db, id)
  const issues: ActivityDiagnostic[] = []
  let count = 0
  for (const row of rows) {
    const result = write(row)
    if (result === 'saved') count++
    else if (result !== 'duplicate') issues.push(result)
  }
  if (issues.length) {
    const record = db.prepare(
      'INSERT INTO activity_diagnostics(project_id,reason,at) VALUES(?,?,?)',
    )
    for (const reason of issues.slice(-20)) record.run(id, reason, new Date().toISOString())
    db.prepare(
      `DELETE FROM activity_diagnostics WHERE project_id=? AND id NOT IN
      (SELECT id FROM activity_diagnostics WHERE project_id=? ORDER BY id DESC LIMIT 20)`,
    ).run(id, id)
  }
  if (cursor) {
    const { identity, offset, fingerprint, discarding } = cursor.next
    if (
      typeof identity !== 'string' ||
      !identity.length ||
      identity.length > 512 ||
      typeof fingerprint !== 'string' ||
      fingerprint.length > 128 ||
      !Number.isSafeInteger(offset) ||
      offset < 0 ||
      typeof discarding !== 'boolean'
    ) {
      throw Error('Invalid activity cursor.')
    }
    db.prepare(
      `INSERT INTO activity_cursors(project_id,identity,offset,fingerprint,discarding)
      VALUES(?,?,?,?,?) ON CONFLICT(project_id) DO UPDATE SET identity=excluded.identity,
      offset=excluded.offset,fingerprint=excluded.fingerprint,discarding=excluded.discarding`,
    ).run(id, identity, offset, fingerprint, Number(discarding))
  }
  return count
}
