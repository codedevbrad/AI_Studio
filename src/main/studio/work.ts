import type { DatabaseSync } from 'node:sqlite'
import type { Task, TaskCheck } from '../../shared/tasks'
import { unmetDependencies } from '../../shared/task-workflow.ts'
import { appendActivity } from '../activity/store.ts'
import { applyTaskAction } from '../tasks/store.ts'
import { isBriefPath } from '../orchestration/compose.ts'
import { assignment } from './queries.ts'
import { fields, identifier, message, requireStudio, type Fields } from './input.ts'

const options = {
  start: ['mode'],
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
export function updateWork(db: DatabaseSync, game: string, name: Action, body: Fields) {
  fields(body, ['projectId','taskId','employeeId','revision','requestId','summary', ...options[name]])
  const taskId = identifier(body.taskId)
  const employeeId = identifier(body.employeeId)
  const eventId = identifier(body.requestId)
  const summary = message(body.summary)
  const { task, current, plan, brief } = assignment(db, game, taskId)
  requireStudio(body.revision === brief.revision, 'Assignment changed. Read context again.')
  const reviewing = task.status === 'Internal review'
  const actor = reviewing ? plan.reviewerName : plan.ownerName
  requireStudio(employeeId === (reviewing ? plan.reviewerId : plan.ownerId),
    'Use the current assigned employee for this stage.')
  requireStudio(!task.locked && !task.hold && !unmetDependencies(task, current.tasks.tasks).length,
    'Resolve the hold, approval lock or prerequisites first.')
  requireStudio(!brief.blockers.length && brief.text, 'Refresh the task and resolve its blockers first.')
  requireStudio(task.status === 'In progress' || reviewing || (name === 'start' && task.status === 'Assigned'),
    'Start assigned work first. Closed and pending approval tasks cannot be modified.')
  const change = (action: Fields) => applyTaskAction(db, game, {
    ...action, id: taskId, version: current.tasks.version, reason: summary,
  }, 'Codex · ' + actor)
  const payload: Fields = { summary }
  let type: string
  switch (name) {
    case 'start':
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
    case 'submit':
      requireStudio(!reviewing && Array.isArray(body.reportIds) && body.reportIds.length > 0,
        'Submit at least one recorded delivery.')
      for (const id of body.reportIds) {
        const report = db.prepare(`SELECT event FROM activity_events WHERE project_id=? AND event_id=?`).get(game, identifier(id))
        const event = report && JSON.parse(String(report.event))
        requireStudio(event?.taskId === taskId && event.employeeId === employeeId &&
          event.type === 'delivery.reported' && event.payload.files?.length,
          'Attach delivery evidence from this assignment.')
      }
      change({ type: 'transition', to: 'Internal review', reportIds: body.reportIds })
      type = 'work.completed'
      break
    case 'review':
      requireStudio(reviewing && (body.decision === 'pass' || body.decision === 'changes'),
        'Choose pass or changes during internal review.')
      change({ type: 'transition', to: body.decision === 'pass' ? 'Awaiting approval' : 'In progress' })
      type = 'work.completed'
      break
  }
  const input = { schemaVersion: 1, projectId: game, taskId, eventId, employeeId,
    timestamp: new Date().toISOString(), source: 'codex', type, payload }
  requireStudio(appendActivity(db, game, [{ origin: 'report', input }]) === 1,
    'The linked activity report was rejected. No change was applied.')
  const after = assignment(db, game, taskId)
  return { projectId: game, taskId, employeeId, eventId, status: after.task.status, revision: after.brief.revision }
}
