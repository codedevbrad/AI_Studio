import type { DatabaseSync } from 'node:sqlite'
import { randomUUID } from 'node:crypto'
import type { LiveRun, LivePreview, LiveState } from '../../shared/live-review'
import type { RunSummary } from '../../shared/runs'
import type { Snapshot } from './ledger'
import { shareable } from './compose.ts'
import { isModelId } from '../../shared/orchestration.ts'

export const liveBusy = "'starting','running','stopping','interrupted'"
export const liveSchema = `
CREATE TABLE IF NOT EXISTS live_reviews (
 id TEXT PRIMARY KEY,
 project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
 task_id TEXT NOT NULL, employee_id TEXT NOT NULL, reviewer_id TEXT NOT NULL,
 revision TEXT NOT NULL CHECK(length(revision)=64),
 title TEXT NOT NULL, number INTEGER NOT NULL,
 owner TEXT NOT NULL, reviewer TEXT NOT NULL,
 model TEXT NOT NULL, effort TEXT NOT NULL, minutes INTEGER NOT NULL CHECK(minutes BETWEEN 1 AND 5),
 state TEXT NOT NULL CHECK(state IN (${liveBusy},'completed','failed','timed-out','cancelled')),
 started TEXT NOT NULL, updated TEXT NOT NULL,
 thread_id TEXT UNIQUE, turn_id TEXT,
 progress INTEGER NOT NULL DEFAULT 0,
 message TEXT NOT NULL, result TEXT,
 CHECK((state='completed')=(result IS NOT NULL)),
 CHECK(result IS NULL OR length(result) BETWEEN 1 AND 16384),
 CHECK(state NOT IN ('running','completed') OR (thread_id IS NOT NULL AND turn_id IS NOT NULL))
) STRICT;
CREATE UNIQUE INDEX IF NOT EXISTS one_live_slot ON live_reviews((1)) WHERE state IN (${liveBusy});
CREATE INDEX IF NOT EXISTS live_by_project ON live_reviews(project_id,started);
CREATE TRIGGER IF NOT EXISTS fixed_live_scope BEFORE UPDATE OF id,project_id,task_id,employee_id,reviewer_id,revision,title,number,owner,reviewer,model,effort,minutes,started ON live_reviews
BEGIN SELECT RAISE(ABORT,'Approved review scope is immutable'); END;
CREATE TRIGGER IF NOT EXISTS immutable_live_review BEFORE UPDATE ON live_reviews
WHEN OLD.state NOT IN (${liveBusy}) OR (OLD.thread_id IS NOT NULL AND NEW.thread_id IS NOT OLD.thread_id)
 OR (OLD.turn_id IS NOT NULL AND NEW.turn_id IS NOT OLD.turn_id)
BEGIN SELECT RAISE(ABORT,'This review cannot change'); END;
`

export function validResult(value: unknown): value is string {
  return typeof value === 'string' && value.length <= 16384 && shareable(value)
}
export function checkLiveSchema(db: DatabaseSync) {
  const rows = db.prepare(
    'SELECT id,project_id,task_id,employee_id,reviewer_id,revision,owner,reviewer,number,title,model,minutes,effort,state,started,updated,thread_id,turn_id,message,progress,result FROM live_reviews',
  )
  for (const row of rows.iterate()) {
    if (
      !isModelId(row.model) ||
      (row.state === 'completed' && !validResult(row.result)) ||
      (row.state !== 'completed' && row.result !== null)
    )
      throw Error('Invalid Codex review in backup.')
  }
}

const projection =
  'id,project_id AS projectId,task_id AS taskId,employee_id AS employeeId,owner,reviewer,title,number,model,minutes,effort,state,started AS startedAt,updated AS updatedAt,message,progress,result'
const now = () => new Date().toISOString()
const lost = 'Provider outcome unknown. Check the session before releasing the slot.'
export class LiveStore {
  private readonly db: DatabaseSync
  constructor(db: DatabaseSync) {
    this.db = db
  }
  interrupt() {
    this.db
      .prepare(
        "UPDATE live_reviews SET state='interrupted',message=?,updated=? WHERE state IN ('starting','running','stopping')",
      )
      .run(lost, now())
  }
  active() {
    return this.db
      .prepare(
        `SELECT id,project_id AS projectId,task_id AS taskId,employee_id AS employeeId FROM live_reviews WHERE state IN (${liveBusy})`,
      )
      .get() as { id: string; projectId: string; taskId: string; employeeId: string } | undefined
  }
  begin(scope: Snapshot, preview: LivePreview) {
    const id = randomUUID()
    const at = now()
    this.db
      .prepare(
        `INSERT INTO live_reviews(id,project_id,task_id,employee_id,reviewer_id,revision,title,number,owner,reviewer,model,effort,minutes,state,started,updated,message)
    VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,'starting',?,?,?)`,
      )
      .run(
        id,
        scope.projectId,
        scope.taskId,
        scope.employeeId,
        scope.reviewerId,
        scope.revision,
        scope.title,
        scope.number,
        scope.owner,
        scope.reviewer,
        preview.model,
        preview.effort,
        preview.minutes,
        at,
        at,
        'Connecting to Codex. Waiting for the provider to acknowledge the turn.',
      )
    return id
  }
  list(game: string) {
    return this.db
      .prepare(
        'SELECT ' +
          projection +
          ' FROM live_reviews WHERE project_id=? ORDER BY rowid DESC LIMIT 50',
      )
      .all(game)
      .map((row) => {
        if (row.result !== null && !validResult(row.result)) throw Error('Invalid review output.')
        return row as unknown as LiveRun
      })
  }
  timeline(game: string) {
    return this.db
      .prepare(
        `SELECT id,project_id AS projectId,task_id AS taskId,employee_id AS employeeId,reviewer_id AS reviewerId,title,owner,number,minutes,state,'live' AS source,updated AS updatedAt,started AS startedAt,0 AS hasDelivery FROM live_reviews WHERE project_id=? ORDER BY rowid DESC LIMIT 50`,
      )
      .all(game) as unknown as RunSummary[]
  }
  thread(id: string, thread: string) {
    const r = this.db
      .prepare(
        "UPDATE live_reviews SET thread_id=?,updated=? WHERE id=? AND thread_id IS NULL AND state IN ('starting','stopping')",
      )
      .run(thread, now(), id)
    if (!r.changes) throw Error('Unexpected provider thread.')
  }
  started(id: string, thread: string, turn: string) {
    const r = this.db
      .prepare(
        `UPDATE live_reviews SET turn_id=?,updated=?,state=CASE WHEN state='starting' THEN 'running' ELSE state END,
   message=CASE WHEN state='starting' THEN 'Codex acknowledged the review.' ELSE message END
   WHERE id=? AND thread_id=? AND turn_id IS NULL AND state IN ('starting','stopping')`,
      )
      .run(turn, now(), id, thread)
    if (!r.changes) throw Error('Unexpected provider turn.')
  }
  progress(id: string, count: number) {
    this.db
      .prepare(
        "UPDATE live_reviews SET updated=?,progress=?,message='Codex is composing a response.' WHERE id=? AND state='running'",
      )
      .run(now(), count, id)
  }
  stop(id: string) {
    this.db
      .prepare(
        "UPDATE live_reviews SET updated=?,state='stopping',message='Stop requested. Waiting for provider confirmation.' WHERE id=? AND state IN ('starting','running')",
      )
      .run(now(), id)
  }
  finish(
    id: string,
    state: Exclude<LiveState, 'starting' | 'running' | 'stopping'>,
    message: string,
    result: string | null = null,
  ) {
    this.db
      .prepare(
        `UPDATE live_reviews SET state=?,message=?,result=?,updated=? WHERE id=? AND state IN (${liveBusy})`,
      )
      .run(state, message, result, now(), id)
  }
}
