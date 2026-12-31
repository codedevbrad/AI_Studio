import type { DatabaseSync } from 'node:sqlite'
import { maxDeliveryReports } from '../../shared/tasks.ts'
import type { Task, TaskCheck } from '../../shared/tasks'
import { unmetDependencies } from '../../shared/task-workflow.ts'
import { bindSession, executionFor, reportSession } from './sessions.ts'
import { currentSession } from './session-read.ts'
import type { CheckedDelivery } from '../tasks/delivery.ts'
import { applyTaskAction } from '../tasks/store.ts'
import { isBriefPath } from '../orchestration/compose.ts'
import { assignment, workRevision } from './queries.ts'
import { fields, identifier, message, requireStudio, type Fields } from './input.ts'

const options = {
  start: ['mode','preparing','inputs','outputs','tools','execution'],
  interrupt: [],
  'acknowledge-stop': ['lastEventId'],
  reconcile: ['decision','lastEventId'],
  cancel: [],
  finish: [],
  progress: ['mode', 'progress'],
  checklist: ['subtasks', 'criteria'],
  evidence: ['files'],
  block: [],
  submit: ['reportIds'],
  review: ['decision'],
}
export type Action = keyof typeof options
export const writes = Object.keys(options)

function mark(items: TaskCheck[], selected: unknown) {
  if (selected === undefined) return items
  requireStudio(Array.isArray(selected) && new Set(selected).size === selected.length &&
    selected.every(i => Number.isSafeInteger(i) && i >= 1 && i <= items.length),
    'Select existing checklist rows by their one-based position.')
  return items.map((item, i) => selected.includes(i + 1) ? { ...item, done: true } : item)
}

function marked(task: Task, body: Fields) {
  const { title, description, category, priority, dueDate, effortMinutes, tokenEstimate } = task
  return {
    title, description, category, priority, dueDate, effortMinutes, tokenEstimate,
    subtasks: mark(task.subtasks, body.subtasks), criteria: mark(task.criteria, body.criteria),
  }
}

// The caller holds BEGIN IMMEDIATE across assignment validation, task history,
// activity insertion and receipt. Reports cannot invoke arbitrary task actions.
export function updateWork(
  db: DatabaseSync, game: string, name: Action, body: Fields, delivery?: CheckedDelivery,
) {
  fields(body, ['projectId','taskId','employeeId','revision','requestId','summary', ...(name === 'start' ? [] : ['sessionId']), ...options[name]])
  const taskId = identifier(body.taskId)
  const employeeId = identifier(body.employeeId)
  const eventId = identifier(body.requestId)
  const summary = message(body.summary)
  const execution = executionFor(db, game, taskId, name, body)
  const update = { game, taskId, employeeId, eventId, name, body, execution }
  // A reassignment or manual close can invalidate the old scope. Release only
  // that exact attempt, never change the new task, and require its last report.
  const acknowledgement = name === 'acknowledge-stop'
  if (acknowledgement || (name === 'reconcile' && body.decision === 'release')) {
    const previous = currentSession(db, game, taskId)
    requireStudio(previous && previous.employeeId === employeeId && previous.id === identifier(body.sessionId) &&
      previous.lastEventId === identifier(body.lastEventId), 'Inspect the current session before releasing it.')
    if (acknowledgement) requireStudio(previous.stopRequestedAt, 'There is no pending stop request.')
    else requireStudio(!previous.stopRequestedAt, 'Acknowledge the pending stop before releasing this session.')
    const task = applyTaskAction(db, game, { type: 'read' }).tasks.find(t => t.id === taskId)
    const revision = task?.assignment ? assignment(db, game, taskId).revision : null
    requireStudio(task && body.revision === revision, 'Check the current assignment before release.')
    const result = reportSession(db, update, String(previous.id), previous.role === 'Reviewer',
      'work.completed', { summary: ((acknowledgement ? 'Stop acknowledged. ' : 'Session released. ') + summary).slice(0, 500) })
    return { ...result, status: task.status,
      revision: revision === null ? null : assignment(db, game, taskId).revision }
  }
  const scope = assignment(db, game, taskId)
  const { task, current, plan, brief } = scope
  requireStudio(!scope.stopRequestedAt, 'Stop requested. Inspect this session before acknowledging the stop.')
  requireStudio(body.revision === scope.revision, 'Assignment changed. Read context again.')
  const reviewing = task.status === 'Internal review'
  const credit = { coordinated: 'Codex', delegated: 'Delegated', manual: 'Manual', external: 'External' }
  const actor = reviewing ? scope.handoff.reviewer.name : scope.handoff.owner.name
  requireStudio(employeeId === (reviewing ? plan.reviewerId : plan.ownerId),
    'Use the current assigned employee for this stage.')
  requireStudio(!task.locked && !task.hold && !unmetDependencies(task, current.tasks.tasks).length,
    'Resolve the hold, approval lock or prerequisites first.')
  requireStudio(!brief.blockers.length && brief.text, 'Refresh the task and resolve its blockers first.')
  requireStudio(task.status === 'In progress' || reviewing || (name === 'start' && task.status === 'Assigned'),
    'Start assigned work first. Closed and pending approval tasks cannot be modified.')
  const sessionId = bindSession(db, update, scope)
  const change = (action: Fields) => applyTaskAction(db, game, {
    ...action, id: taskId, version: current.tasks.version, reason: summary,
  }, credit[execution] + ' · ' + actor, delivery)
  const payload: Fields = { summary }
  let type: string
  switch (name) {
    case 'finish':
    case 'cancel':
      type = 'work.completed'
      if (name === 'cancel') payload.summary = ('Session cancelled. ' + summary).slice(0, 500)
      break
    case 'interrupt':
      type = 'work.blocked'
      break
    case 'reconcile':
      type = 'work.started'
      payload.mode = reviewing ? 'testing' : 'typing'
      break
    case 'start':
      requireStudio(body.preparing === undefined || typeof body.preparing === 'boolean')
      if (task.status === 'Assigned') change({ type: 'transition', to: 'In progress' })
      type = 'work.started'
      payload.mode = body.mode ?? (reviewing ? 'testing' : 'typing')
      break
    case 'progress':
      type = 'work.progress'
      if (body.mode !== undefined) payload.mode = body.mode
      if (body.progress !== undefined) payload.progress = body.progress
      break
    case 'checklist': {
      requireStudio(!reviewing)
      const value = marked(task, body)
      requireStudio(value.subtasks.some((s,i) => s.done && !task.subtasks[i]!.done) ||
        value.criteria.some((c,i) => c.done && !task.criteria[i]!.done), 'Choose an unchecked row to confirm.')
      change({ type: 'save', featureId: task.featureId, value })
      const all = [...value.subtasks, ...value.criteria]
      type = 'work.progress'
      payload.progress = Math.floor(100 * all.filter(c => c.done).length / all.length)
      break
    }
    case 'evidence':
      requireStudio(Array.isArray(body.files) && body.files.length > 0 && body.files.every(isBriefPath),
        'Use safe game-relative file references.')
      type = 'delivery.reported'
      payload.files = body.files
      break
    case 'block':
      change({ type: 'hold', hold: 'Blocked' })
      type = 'work.blocked'
      break
    case 'submit': {
      requireStudio(!reviewing && Array.isArray(body.reportIds) && body.reportIds.length > 0 &&
        body.reportIds.length <= maxDeliveryReports && new Set(body.reportIds).size === body.reportIds.length,
        'Submit one to eight distinct recorded deliveries.')
      // A file-import report can name any session. Only the atomic session
      // journal establishes that this attempt actually reported the delivery.
      const delivery = db.prepare(`SELECT a.event FROM studio_events e JOIN activity_events a
        ON a.project_id=e.project_id AND a.event_id=e.event_id
        WHERE e.project_id=? AND e.session_id=? AND e.event_id=? AND e.command='evidence'`)
      for (const id of body.reportIds) {
        const report = delivery.get(game, sessionId, identifier(id))
        const event = report && JSON.parse(String(report.event))
        requireStudio(event?.taskId === taskId && event.employeeId === employeeId &&
          event.type === 'delivery.reported' && event.payload.files?.length,
          'Attach delivery evidence recorded by this owner in the current session.')
      }
      change({ type: 'transition', to: 'Internal review', reportIds: body.reportIds })
      type = 'work.completed'
      break
    }
    case 'review':
      requireStudio(reviewing && (body.decision === 'pass' || body.decision === 'changes'),
        'Choose pass or changes during internal review.')
      change({ type: 'transition', to: body.decision === 'pass' ? 'Awaiting approval' : 'In progress' })
      type = 'work.completed'
      break
  }
  const receipt = reportSession(db, update, sessionId, reviewing, type, payload)
  // A progress report only advances the session cursor. The same transaction
  // validated the full brief above and did not edit the task or its inputs.
  if (name === 'progress')
    return { ...receipt, status: task.status, revision: workRevision(brief.revision, eventId) }
  const after = assignment(db, game, taskId)
  return { ...receipt, status: after.task.status, revision: after.revision }
}
