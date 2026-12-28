import type { DatabaseSync } from 'node:sqlite'
import {
  signalTTL, type DeskSignal, type LiveSignal, type RehearsalSignal, type Signal,
} from '../../shared/activity-state.ts'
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
    AND NOT EXISTS (SELECT 1 FROM studio_sessions s
      WHERE s.project_id=activity_events.project_id AND s.ended IS NOT NULL
        AND s.id=json_extract(activity_events.event,'$.sessionId')
        AND s.employee_id=json_extract(activity_events.event,'$.employeeId'))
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

// A rehearsal is acknowledged only after approval and assignment of both
// test identifiers. Keep prompts, tool names and task details off this bridge.
function rehearsals(db: DatabaseSync, id: string): RehearsalSignal[] {
  const rows = db.prepare(
    "SELECT id,employee_id,state,started,json_extract(snapshot,'$.minutes') AS minutes " +
    "FROM agent_runs WHERE project_id=? AND state IN ('running','waiting','stopping','interrupted') " +
    "AND approved IS NOT NULL AND started IS NOT NULL " +
    "AND session_id GLOB 'test-*' AND turn_id GLOB 'step-*' " +
    "AND json_extract(snapshot,'$.projectId')=project_id " +
    "AND json_extract(snapshot,'$.employeeId')=employee_id " +
    "AND json_extract(snapshot,'$.taskId')=task_id LIMIT 201",
  ).all(id)
  if (rows.length > 200) throw Error('Too many simultaneous rehearsals.')
  return rows.map((row) => {
    const started = Date.parse(String(row.started))
    const minutes = Number(row.minutes)
    if (!Number.isFinite(started) || !Number.isInteger(minutes) || minutes < 1 || minutes > 120)
      throw Error('Invalid rehearsal time limit.')
    return {
      source: 'simulation',
      runId: String(row.id),
      employeeId: String(row.employee_id),
      state: row.state as RehearsalSignal['state'],
      deadline: started + minutes * 60_000,
    }
  })
}

export function readSignals(db: DatabaseSync, id: string, now = Date.now()): DeskSignal[] {
  active(db, id)
  const runs:DeskSignal[] = rehearsals(db, id)
  // A starting connection stays in the waiting pose until both IDs are confirmed.
  const live=db.prepare(`SELECT id,employee_id,state,started,minutes FROM live_reviews
   WHERE project_id=? AND state IN ('starting','running','stopping','interrupted')
   AND (state!='running' OR (thread_id IS NOT NULL AND turn_id IS NOT NULL))`).get(id)
  if(live)runs.unshift({source:'live',runId:String(live.id),employeeId:String(live.employee_id),
    state:live.state as LiveSignal['state'],deadline:Date.parse(String(live.started))+Number(live.minutes)*60000})
  const after = new Date(now - signalTTL).toISOString()
  const rows = db.prepare(recent).all(id, after, new Date(now).toISOString(), after, id, limit + 1)
  if (rows.length > limit) throw Error('Too many simultaneous reports.')
  const reports = rows.map((row): Signal => {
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
  return [...runs, ...reports]
}
