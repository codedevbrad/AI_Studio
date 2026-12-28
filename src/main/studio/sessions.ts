import { randomUUID } from 'node:crypto'
import type { DatabaseSync } from 'node:sqlite'
import { resources } from '../orchestration/resource-keys.ts'
import { appendActivity } from '../activity/store.ts'
import { currentSession, isStale } from './session-read.ts'
import type { assignment } from './queries.ts'
import type { Action } from './work.ts'
import { isExecution, type Execution } from '../../shared/execution.ts'
import { identifier, requireStudio, type Fields } from './input.ts'

type Assignment = ReturnType<typeof assignment>
type SessionUpdate = {
  game: string; name: Action; taskId: string; employeeId: string
  eventId: string; body: Fields; execution: Execution
}

export function executionFor(db: DatabaseSync, game: string, taskId: string, name: Action, body: Fields) {
  const active = name === 'start' ? null : currentSession(db, game, taskId)
  const value: unknown = name === 'start'
    ? (body.execution === undefined ? 'coordinated' : body.execution)
    : active && JSON.parse(String(active.snapshot)).execution
  requireStudio(isExecution(value), 'Choose a valid work origin and session.')
  return value
}

function open(db: DatabaseSync, update: SessionUpdate, scope: Assignment) {
  const { game, taskId, employeeId, body, eventId, execution } = update
  const { task, plan } = scope
  const { inputs = [], outputs = [], tools = [] } = body
  requireStudio(Array.isArray(inputs) && Array.isArray(outputs) && Array.isArray(tools))
  const keys = resources(game, inputs, outputs, tools)
  const reviewing = task.status === 'Internal review'
  const role = reviewing ? 'Reviewer' : 'Owner'
  const employee = reviewing ? scope.handoff.reviewer.name : scope.handoff.owner.name
  const snapshot = JSON.stringify({
    title: task.title, number: task.number, featureId: task.featureId, employee, execution,
    assignment: plan, handoff: scope.handoff, scopeKey: scope.scopeKey, inputs, outputs, tools,
  })
  requireStudio(!db.prepare('SELECT 1 FROM studio_sessions WHERE ended IS NULL AND (employee_id=? OR (project_id=? AND task_id=?))')
    .get(employeeId, game, taskId), 'This task or employee already has an open session.')
  const conflict = db.prepare('SELECT 1 FROM studio_reservations WHERE resource=?')
  requireStudio(!keys.some(key => conflict.get(key)), 'A requested file, package or tool is reserved.')
  const now = new Date().toISOString()
  const id = randomUUID()
  db.prepare(`INSERT INTO studio_sessions
    (id,project_id,task_id,employee_id,role,snapshot,state,started,updated,last_event)
    VALUES(?,?,?,?,?,?,'Preparing',?,?,?)`)
    .run(id, game, taskId, employeeId, role, snapshot, now, now, eventId)
  const reserve = db.prepare('INSERT INTO studio_reservations(resource,session_id) VALUES(?,?)')
  for (const key of keys) reserve.run(key, id)
  return id
}

export function bindSession(db: DatabaseSync, update: SessionUpdate, scope: Assignment) {
  const { game, taskId, name, body, employeeId } = update
  if (name === 'start') return open(db, update, scope)
  const session = currentSession(db, game, taskId)
  requireStudio(session && session.id === identifier(body.sessionId) && session.employeeId === employeeId,
    'Choose the current employee session for this task.')
  requireStudio(JSON.parse(String(session.snapshot)).scopeKey === scope.scopeKey &&
    session.role === (scope.task.status === 'Internal review' ? 'Reviewer' : 'Owner'),
    'The assignment changed. Reconcile and release the previous attempt.')
  const stale = isStale(String(session.updated))
  if (name === 'reconcile') {
    requireStudio(body.decision === 'resume' && body.lastEventId === session.lastEventId &&
      (session.state === 'Interrupted' || stale || session.state === 'Blocked'),
      'Check the latest interruption before resuming.')
  } else {
    requireStudio(session.state !== 'Interrupted' && (!stale || name === 'interrupt') &&
      (session.state !== 'Blocked' || name === 'interrupt'),
      'Inspect this session and reconcile before continuing.')
  }
  return String(session.id)
}

function nextState(name: Action, mode: unknown, body: Fields, reviewing: boolean) {
  if (name === 'submit' || name === 'review' || name === 'finish') return 'Finished'
  if (name === 'acknowledge-stop' || name === 'cancel' || (name === 'reconcile' && body.decision === 'release')) return 'Cancelled'
  if (name === 'interrupt') return 'Interrupted'
  if (name === 'block' || mode === 'attention') return 'Blocked'
  if (name === 'evidence' || mode === 'waiting') return 'Waiting'
  if (name === 'start' && body.preparing === true) return 'Preparing'
  if (reviewing) return 'Reviewing'
  return mode === 'testing' ? 'Testing' : 'Working'
}

export function reportSession(db: DatabaseSync, update: SessionUpdate, sessionId: string,
  reviewing: boolean, type: string, payload: Fields) {
  const { name, game, taskId, eventId, employeeId, body } = update
  const state = nextState(name, payload.mode, body, reviewing)
  const now = new Date().toISOString()
  const ended = state === 'Finished' || state === 'Cancelled' ? now : null
  // A historical owner can leave the roster after an unassignment. Keep their
  // session snapshot without crediting a new activity to a departed member.
  const release = (name === 'acknowledge-stop' || name === 'reconcile') && state === 'Cancelled'
  const credit = !release || db.prepare(`SELECT 1 FROM memberships m JOIN employees e ON e.id=m.employee_id
    WHERE m.project_id=? AND m.employee_id=? AND e.archived=0`).get(game, employeeId)
  const input = { schemaVersion: 1, projectId: game, taskId, eventId, ...(credit ? { employeeId } : {}),
    sessionId, runId: sessionId, timestamp: now, source: update.execution === 'manual' || update.execution === 'external' ? 'tool' : 'codex', type, payload }
  requireStudio(appendActivity(db, game, [{ origin: 'report', input }]) === 1,
    'The linked activity report was rejected. No change was applied.')
  db.prepare(`INSERT INTO studio_events(project_id,session_id,event_id,command,state)
    VALUES(?,?,?,?,?)`).run(game, sessionId, eventId, name, state)
  const changed = db.prepare(`UPDATE studio_sessions SET state=?,updated=?,ended=?,last_event=?,stop_requested_at=NULL
    WHERE id=? AND project_id=? AND ended IS NULL`).run(state, now, ended, eventId, sessionId, game)
  requireStudio(changed.changes === 1)
  if (ended) db.prepare('DELETE FROM studio_reservations WHERE session_id=?').run(sessionId)
  return { projectId: game, taskId, employeeId, eventId, sessionId, state, execution: update.execution }
}
