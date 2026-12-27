import { liveBusy } from './live-store.ts'
import { resources } from './resource-keys.ts'
import { readDelivery } from './evidence.ts'
import type { RunDelivery, RunSummary } from '../../shared/runs'
import type { WorkspaceSnapshot } from './workspace'
import type { DatabaseSync } from 'node:sqlite'
import { randomUUID } from 'node:crypto'
import { runStates, type RunRecord, type RunState, type RunEvent } from '../../shared/runs.ts'

type Mutable =
  'events' | 'state' | 'startedAt' | 'approvedAt' | 'updatedAt' | 'sessionId' | 'turnId' | 'reason'
export type Snapshot = Omit<
  RunRecord,
  Mutable | 'id' | 'createdAt' | 'source' | 'delivery' | 'previousId'
> & { brief: string }
const reserved = "'running','waiting','interrupted','stopping'"
const current = "'proposed','queued'," + reserved
export const runSchema = `
CREATE TABLE IF NOT EXISTS agent_runs (
 id TEXT PRIMARY KEY, project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
 task_id TEXT NOT NULL, employee_id TEXT NOT NULL,
 snapshot TEXT NOT NULL CHECK(json_valid(snapshot) AND length(snapshot)<=131072),
 state TEXT NOT NULL CHECK(state IN (${runStates.map((s) => "'" + s + "'").join(',')})),
 created TEXT NOT NULL, updated TEXT NOT NULL, approved TEXT, started TEXT,
 session_id TEXT UNIQUE, turn_id TEXT UNIQUE
) STRICT;
CREATE UNIQUE INDEX IF NOT EXISTS active_task_run ON agent_runs(project_id,task_id) WHERE state IN (${current});
CREATE UNIQUE INDEX IF NOT EXISTS active_employee_run ON agent_runs(employee_id) WHERE state IN (${reserved});
CREATE INDEX IF NOT EXISTS game_runs ON agent_runs(project_id,state,created);
CREATE TABLE IF NOT EXISTS run_events(
 run_id TEXT NOT NULL REFERENCES agent_runs(id) ON DELETE CASCADE,
 sequence INTEGER NOT NULL, at TEXT NOT NULL, state TEXT NOT NULL, message TEXT NOT NULL,
 PRIMARY KEY(run_id,sequence)
) STRICT;
CREATE TRIGGER IF NOT EXISTS immutable_run BEFORE UPDATE OF snapshot,project_id,employee_id,task_id,created,id ON agent_runs
BEGIN SELECT RAISE(ABORT,'Run snapshot is immutable'); END;
CREATE TRIGGER IF NOT EXISTS immutable_event BEFORE UPDATE ON run_events
BEGIN SELECT RAISE(ABORT,'Run events are immutable'); END;
`
export const workspaceSchema = `
CREATE TABLE IF NOT EXISTS run_workspaces(
 run_id TEXT PRIMARY KEY REFERENCES agent_runs(id) ON DELETE CASCADE,
 manifest TEXT NOT NULL CHECK(json_valid(manifest) AND length(manifest)<=131072)
) STRICT;
CREATE TABLE IF NOT EXISTS run_reservations(
 resource TEXT PRIMARY KEY,
 run_id TEXT NOT NULL REFERENCES agent_runs(id) ON DELETE CASCADE
) STRICT;
CREATE INDEX IF NOT EXISTS reservations_by_run ON run_reservations(run_id);
CREATE TRIGGER IF NOT EXISTS free_reservations AFTER UPDATE OF state ON agent_runs
 WHEN NEW.state NOT IN (${reserved})
 BEGIN DELETE FROM run_reservations WHERE run_id=NEW.id; END;
`
export function checkWorkspaceSchema(db: DatabaseSync) {
  db.prepare('SELECT run_id,manifest FROM run_workspaces LIMIT 0').all()
  requireRun(
    !db
      .prepare(
        `SELECT 1 FROM run_reservations r LEFT JOIN agent_runs a ON r.run_id=a.id
 WHERE a.id IS NULL OR a.state NOT IN (${reserved}) OR length(r.resource)=0 LIMIT 1`,
      )
      .get(),
    'Invalid run reservations.',
  )
}
export class RunError extends Error {}
export function requireRun(ok: unknown, message = 'Refresh Operations and try again.'): asserts ok {
  if (!ok) throw new RunError(message)
}
export function checkRunSchema(db: DatabaseSync) {
  db.prepare(
    'SELECT id,project_id,employee_id,task_id,created,updated,approved,started,session_id,turn_id,state,snapshot FROM agent_runs LIMIT 0',
  ).all()
  db.prepare('SELECT run_id,sequence,at,state,message FROM run_events LIMIT 0').all()
  requireRun(
    !db
      .prepare(
        `SELECT 1 FROM agent_runs a WHERE
  json_extract(snapshot,'$.projectId') IS NOT project_id OR json_extract(snapshot,'$.taskId') IS NOT task_id OR
  json_extract(snapshot,'$.employeeId') IS NOT employee_id OR
  state IS NOT (SELECT state FROM run_events e WHERE e.run_id=a.id ORDER BY sequence DESC LIMIT 1) LIMIT 1`,
      )
      .get(),
    'Invalid run history.',
  )
}
const next: Record<RunState, RunState[]> = {
  proposed: ['queued', 'declined', 'cancelled'],
  queued: ['running', 'cancelled', 'failed'],
  running: ['waiting', 'delivered', 'timed-out', 'failed', 'stopping', 'interrupted'],
  waiting: ['running', 'timed-out', 'failed', 'stopping', 'interrupted'],
  stopping: ['cancelled', 'interrupted'],
  interrupted: ['failed', 'cancelled'],
  'timed-out': [],
  failed: [],
  delivered: [],
  declined: [],
  cancelled: [],
}
const descriptions: Record<RunState, string> = {
  proposed: 'Rehearsal proposed for review',
  queued: 'Approved for simulation only',
  running: 'Test adapter acknowledged',
  waiting: 'Waiting for the next rehearsal step',
  stopping: 'Stop requested, awaiting confirmation',
  cancelled: 'Rehearsal cancelled',
  failed: 'Rehearsal failed',
  interrupted: 'Connection interrupted, outcome unknown',
  'timed-out': 'Time limit reached',
  delivered: 'Rehearsal finished, no game work performed',
  declined: 'Proposal declined',
}

export class RunLedger {
  private readonly db: DatabaseSync
  constructor(db: DatabaseSync) {
    this.db = db
  }
  atomic<T>(work: () => T): T {
    if (this.db.isTransaction) return work()
    this.db.exec('BEGIN IMMEDIATE')
    try {
      const value = work()
      this.db.exec('COMMIT')
      return value
    } catch (error) {
      if (this.db.isTransaction) this.db.exec('ROLLBACK')
      throw error
    }
  }
  private append(id: string, state: RunState, at: string, issue?: 'staging' | 'conflict') {
    this.db
      .prepare(
        `INSERT INTO run_events SELECT ?,coalesce(max(sequence),0)+1,?,?,? FROM run_events WHERE run_id=?`,
      )
      .run(
        id,
        at,
        state,
        issue === 'staging'
          ? 'Staging failed. Check approved file paths, game location and availability.'
          : issue === 'conflict'
            ? 'Workspace changed or could not be verified. Inspect the game and staging area.'
            : descriptions[state],
        id,
      )
  }
  // An in-process simulation cannot survive the previous app owner. Keep
  // reservations until reconciliation proves this is that exact local run.
  interruptSessions() {
    this.atomic(() => {
      const rows = this.db
        .prepare("SELECT id FROM agent_runs WHERE state IN ('running','waiting','stopping')")
        .all()
      if (!rows.length) return
      const at = new Date().toISOString()
      const mark = this.db.prepare("UPDATE agent_runs SET state='interrupted',updated=? WHERE id=?")
      for (const row of rows) {
        mark.run(at, row.id!)
        this.append(String(row.id), 'interrupted', at)
      }
    })
  }
  finish(
    run: RunRecord,
    state: 'failed' | 'cancelled' | 'delivered' | 'timed-out',
    delivery: RunDelivery,
    issue?: 'staging' | 'conflict',
  ) {
    this.atomic(() => {
      const current = this.get(run.projectId, run.id)
      requireRun(
        current.state === run.state &&
          current.sessionId === run.sessionId &&
          current.turnId === run.turnId,
      )
      this.move(run.projectId, run.id, state, issue)
      const value = JSON.stringify(delivery)
      readDelivery(value, { ...run, state })
      this.db.prepare('INSERT INTO run_deliveries(run_id,evidence) VALUES(?,?)').run(run.id, value)
    })
  }
  private selected(game: string) {
    requireRun(
      this.db
        .prepare(
          'SELECT 1 FROM selection s JOIN projects p ON p.id=s.project_id WHERE p.id=? AND p.archived=0',
        )
        .get(game),
      'Select this game first.',
    )
  }
  get(game: string, id: string): RunRecord {
    this.selected(game)
    const row = this.db
      .prepare('SELECT * FROM agent_runs WHERE project_id=? AND id=?')
      .get(game, id)
    requireRun(row, 'Run unavailable in this game.')
    const stored = JSON.parse(String(row.snapshot)) as Snapshot
    requireRun(
      stored.employeeId === row.employee_id &&
        stored.taskId === row.task_id &&
        stored.projectId === game,
    )
    // No prompts, free-form provider data or native paths on the list bridge.
    const { brief, ...snapshot } = stored
    const saved = this.db.prepare('SELECT evidence FROM run_deliveries WHERE run_id=?').get(id)
    const previous = this.db
      .prepare(
        'SELECT id FROM agent_runs WHERE project_id=? AND task_id=? AND rowid < (SELECT rowid FROM agent_runs WHERE id=?) ORDER BY rowid DESC LIMIT 1',
      )
      .get(game, stored.taskId, id)
    requireRun(typeof brief === 'string' && brief.length <= 65536)
    const events = this.db
      .prepare('SELECT sequence,state,at,message FROM run_events WHERE run_id=? ORDER BY sequence')
      .all(id) as unknown as RunEvent[]
    return {
      ...snapshot,
      ...(saved && {
        delivery: readDelivery(saved.evidence, { ...stored, state: row.state as RunState }),
      }),
      ...(previous && { previousId: String(previous.id) }),
      id,
      events,
      source: 'simulation',
      state: row.state as RunState,
      reason: events.at(-1)!.message,
      createdAt: String(row.created),
      updatedAt: String(row.updated),
      startedAt: row.started as string | null,
      approvedAt: row.approved as string | null,
      sessionId: row.session_id as string | null,
      turnId: row.turn_id as string | null,
    }
  }
  // One projection per project. No prompts, paths or activity text cross this bridge.
  timeline(game: string): RunSummary[] {
    this.selected(game)
    return this.db
      .prepare(
        `SELECT id,project_id AS projectId,task_id AS taskId,employee_id AS employeeId,
        json_extract(snapshot,'$.reviewerId') AS reviewerId, json_extract(snapshot,'$.title') AS title,
        json_extract(snapshot,'$.owner') AS owner, json_extract(snapshot,'$.number') AS number,
        json_extract(snapshot,'$.minutes') AS minutes,state,'simulation' AS source,updated AS updatedAt,started AS startedAt,
        EXISTS(SELECT 1 FROM run_deliveries d WHERE d.run_id=agent_runs.id AND json_type(d.evidence,'$.partial')='false') AS hasDelivery
      FROM agent_runs WHERE project_id=? AND (state IN (${current}) OR id IN
        (SELECT id FROM agent_runs WHERE project_id=? AND state NOT IN (${current}) ORDER BY updated DESC,rowid DESC LIMIT 100))
      ORDER BY state IN (${reserved}) DESC, updated DESC,rowid DESC`,
      )
      .all(game, game) as unknown as RunSummary[]
  }
  list(game: string): RunRecord[] {
    this.selected(game)
    return this.db
      .prepare(
        `SELECT id FROM agent_runs WHERE project_id=? AND (state IN (${current}) OR id IN
   (SELECT id FROM agent_runs WHERE project_id=? AND state NOT IN (${current}) ORDER BY rowid DESC LIMIT 100))
   ORDER BY rowid DESC`,
      )
      .all(game, game)
      .map((row) => this.get(game, String(row.id)))
  }
  reserve(game: string, id: string, manifest: WorkspaceSnapshot, keys: string[], limit: number) {
    this.atomic(() => {
      const run = this.get(game, id)
      requireRun(
        run.state === 'queued' &&
          manifest.runId === id &&
          manifest.projectId === game &&
          manifest.scope === run.scope,
      )
      const occupied = this.occupied()
      requireRun(occupied.length < limit, 'Studio capacity changed.')
      requireRun(!occupied.some((slot) => slot.employeeId === run.employeeId), 'Employee is busy.')
      const required = resources(game, run.inputs, run.outputs, run.tools)
      requireRun(
        required.length === keys.length && required.every((key) => keys.includes(key)),
        'Reservation scope changed.',
      )
      requireRun(
        !occupied.some((slot) => slot.resources.some((key) => keys.includes(key))),
        'Shared resource is busy.',
      )
      this.db.prepare('INSERT INTO run_workspaces VALUES(?,?)').run(id, JSON.stringify(manifest))
      const insert = this.db.prepare('INSERT INTO run_reservations(resource,run_id) VALUES(?,?)')
      for (const key of keys) insert.run(key, id)
      this.move(game, id, 'running')
    })
  }
  workspace(game: string, id: string): WorkspaceSnapshot {
    const run = this.get(game, id)
    const row = this.db.prepare('SELECT manifest FROM run_workspaces WHERE run_id=?').get(id)
    requireRun(row, 'Staging area is unavailable.')
    const manifest = JSON.parse(String(row.manifest)) as WorkspaceSnapshot
    requireRun(manifest.projectId === game && manifest.runId === id && manifest.scope === run.scope)
    const matches = (key: 'input' | 'output', expected: string[]) => {
      const selected = manifest.files.filter((f) => f[key])
      return selected.length === expected.length && selected.every((f) => expected.includes(f.path))
    }
    requireRun(matches('input', run.inputs) && matches('output', run.outputs))
    return manifest
  }
  reservations(id: string) {
    return this.db
      .prepare('SELECT resource FROM run_reservations WHERE run_id=? ORDER BY resource')
      .all(id)
      .map((row) => String(row.resource))
  }
  // Losing one reservation does not release an interrupted run's claim.
  // Include both the immutable scope and every surviving row across games.
  openTask(game: string, task: string) {
    return this.db
      .prepare(
        `SELECT 1 FROM agent_runs WHERE project_id=? AND task_id=? AND state IN (${current})`,
      )
      .get(game, task)
  }
  private liveSlot() {
    return this.db
      .prepare(
        `SELECT id,project_id AS projectId,employee_id AS employeeId,task_id AS taskId FROM live_reviews WHERE state IN (${liveBusy})`,
      )
      .get() as { id: string; projectId: string; employeeId: string; taskId: string } | undefined
  }
  occupied() {
    const scope = this.db.prepare('SELECT snapshot FROM agent_runs WHERE project_id=? AND id=?')
    const slots = this.active().map((slot) => {
      const row = scope.get(slot.projectId, slot.id)
      requireRun(row)
      const run = JSON.parse(String(row.snapshot)) as Snapshot
      requireRun(run.projectId === slot.projectId && run.employeeId === slot.employeeId)
      const expected = resources(slot.projectId, run.inputs, run.outputs, run.tools)
      return { ...slot, resources: [...new Set([...expected, ...this.reservations(slot.id)])] }
    })
    const live = this.liveSlot()
    if (live) slots.push({ ...live, resources: [] })
    return slots
  }
  active() {
    return this.db
      .prepare(
        `SELECT id,project_id AS projectId,employee_id AS employeeId FROM agent_runs WHERE state IN (${reserved})`,
      )
      .all() as unknown as { id: string; projectId: string; employeeId: string }[]
  }
  propose(snapshot: Snapshot) {
    return this.atomic(() => {
      const { projectId: game, taskId, employeeId } = snapshot
      this.selected(game)
      requireRun(
        this.liveSlot()?.taskId !== taskId,
        'Finish the active Codex review for this task first.',
      )
      const prior = this.db
        .prepare(
          `SELECT id FROM agent_runs WHERE project_id=? AND task_id=? AND state IN (${current})`,
        )
        .get(game, taskId)
      if (prior) {
        const run = this.get(game, String(prior.id))
        requireRun(
          run.revision === snapshot.revision,
          'Resolve the existing proposal or run for this task first.',
        )
        return run
      }
      requireRun(
        Number(
          this.db
            .prepare(
              `SELECT count(*) n FROM agent_runs WHERE project_id=? AND state IN (${current})`,
            )
            .get(game)?.n,
        ) < 200,
        'Resolve existing proposals before adding more.',
      )
      const id = randomUUID(),
        at = new Date().toISOString()
      this.db
        .prepare(
          `INSERT INTO agent_runs(id,project_id,task_id,employee_id,snapshot,state,created,updated)
    VALUES(?,?,?,?,?,'proposed',?,?)`,
        )
        .run(id, game, taskId, employeeId, JSON.stringify(snapshot), at, at)
      this.append(id, 'proposed', at)
      return this.get(game, id)
    })
  }
  move(game: string, id: string, state: RunState, issue?: 'staging' | 'conflict') {
    return this.atomic(() => {
      const run = this.get(game, id)
      if (run.state === state) return run
      requireRun(next[run.state].includes(state), 'This run changed. Refresh before continuing.')
      const at = new Date().toISOString()
      const start = state === 'running' && !run.startedAt
      requireRun(!start || run.approvedAt, 'Approve the rehearsal first.')
      this.db
        .prepare(
          `UPDATE agent_runs SET state=?,updated=?,approved=?,started=?,session_id=?,turn_id=? WHERE project_id=? AND id=?`,
        )
        .run(
          state,
          at,
          state === 'queued' ? at : run.approvedAt,
          start ? at : run.startedAt,
          start ? 'test-' + randomUUID() : run.sessionId,
          start ? 'step-' + randomUUID() : run.turnId,
          game,
          id,
        )
      this.append(id, state, at, issue)
      return this.get(game, id)
    })
  }
}
