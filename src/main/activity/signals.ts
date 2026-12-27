import type { DatabaseSync } from 'node:sqlite'
import { signalTTL, type Signal } from '../../shared/activity-state.ts'
import { active, decode, eventQuery, type Stored } from './store.ts'

// Page boundaries in the feed have no bearing on a person's state. Rank
// recent reports before returning a bounded projection, including the end of
// each session so an earlier start cannot reappear. Fail closed on overflow.
const limit = 1024
const recent = `WITH candidates AS (
  SELECT sequence, json_extract(event,'$.employeeId') AS employee,
    json_extract(event,'$.source') AS writer, json_extract(event,'$.timestamp') AS stamp,
    json_extract(event,'$.sessionId') AS session, json_extract(event,'$.runId') AS run,
    json_extract(event,'$.taskId') AS task
  FROM activity_events
  WHERE project_id=? AND employee_name IS NOT NULL
    AND received_at>? AND received_at<=? AND stamp>? AND stamp<=received_at
    AND json_extract(event,'$.type') IN ('work.started','work.progress','work.completed',
      'work.blocked','work.failed','test.failed','test.passed','delivery.reported')
), ranked AS (
  SELECT sequence, row_number() OVER (
    PARTITION BY employee, writer, session, run,
      CASE WHEN session IS NULL AND run IS NULL THEN task END
    ORDER BY stamp DESC, sequence DESC
  ) AS priority FROM candidates
)
${eventQuery} WHERE project_id=? AND sequence IN
 (SELECT sequence FROM ranked WHERE priority=1 LIMIT ?) `

export function readSignals(db: DatabaseSync, id: string, now = Date.now()): Signal[] {
  active(db, id)
  const after = new Date(now - signalTTL).toISOString()
  const rows = db.prepare(recent).all(id, after, new Date(now).toISOString(), after, id, limit + 1)
  if (rows.length > limit) throw Error('Too many simultaneous reports.')
  return rows.map((row) => {
    const { event, sequence, receivedAt } = decode(row as unknown as Stored)
    const { eventId, source, type, employeeId, timestamp, runId, sessionId, taskId } = event
    if (!employeeId || source === 'filesystem') throw Error('Invalid activity attribution.')
    return {
      sequence,
      receivedAt,
      employeeId,
      eventId,
      source,
      type,
      timestamp,
      ...(sessionId && { sessionId }),
      ...(runId && { runId }),
      ...(taskId && { taskId }),
      ...(event.payload.mode && { mode: event.payload.mode }),
    }
  })
}
