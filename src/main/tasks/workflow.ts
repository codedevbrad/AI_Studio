import type { DatabaseSync } from 'node:sqlite'
import type { Task, TaskChange, TaskReview } from '../../shared/tasks'
import {
  dependencyError,
  holdError,
  isClosed,
  transitionError,
  unmetDependencies,
} from '../../shared/task-workflow.ts'
import { checkDeliveryReports, checkRehearsal, context, credit, log, reviewFor } from './records.ts'
import { linkDelivery, recordDeliveryRevision, type CheckedDelivery } from './delivery.ts'
import { ensureTask, TaskError } from './validation.ts'

type WorkflowAction = Extract<TaskChange, { type: 'dependencies' | 'hold' | 'transition' | 'move' }>

// A changed prerequisite can affect multiple paths into one task. UNION
// records one warning per descendant, including already completed work.
// The audit entry does not mutate their status, approval or last-edit time.
function flagDependents(
  db: DatabaseSync,
  game: string,
  source: Task,
  at: string,
  issue: string,
  reason: string,
) {
  db.prepare(`WITH RECURSIVE affected(id) AS (
      SELECT task_id FROM task_dependencies WHERE project_id=? AND prerequisite_id=?
      UNION
      SELECT d.task_id FROM task_dependencies d JOIN affected a ON a.id=d.prerequisite_id
        WHERE d.project_id=?
    )
    INSERT INTO task_history(project_id,task_id,at,actor,message,reason,feature_title,milestone_title)
    SELECT t.project_id,t.id,?,'Local user',?,?,f.title,m.title FROM affected a
    JOIN tasks t ON t.id=a.id
    JOIN build_features f ON f.project_id=t.project_id AND f.id=t.feature_id
    LEFT JOIN build_milestones m ON m.project_id=t.project_id AND m.id=f.milestone_id
    WHERE t.project_id=? AND t.status<>'Cancelled' ORDER BY t.number`)
    .run(game, source.id, game, at, 'Dependency risk. Task #' + source.number + ' ' + issue, reason, game)
}

function setDependencies(
  db: DatabaseSync,
  game: string,
  tasks: Task[],
  current: Task,
  action: Extract<TaskChange, { type: 'dependencies' }>,
  at: string,
) {
  const { dependencies, id } = action
  const error = dependencyError(current, tasks, dependencies)
  if (error) throw new TaskError(error)
  db.prepare('DELETE FROM task_dependencies WHERE project_id=? AND task_id=?').run(game, id)
  const insert = db.prepare(`INSERT INTO task_dependencies(project_id,task_id,prerequisite_id,position)
    VALUES(?,?,?,?)`)
  dependencies.forEach((parent, i) => insert.run(game, id, parent, i))
  const numbers = new Map(tasks.map(task => [task.id, '#' + task.number]))
  const list = (ids: string[]) => ids.map(key => numbers.get(key)).join(', ') || 'none'
  const next = { ...current, dependencies }
  const before = new Set(unmetDependencies(current, tasks).map(task => task.id))
  const added = unmetDependencies(next, tasks).filter(task => !before.has(task.id))
  const reason = action.reason || 'Updated the prerequisites for task #' + current.number + '.'
  let message = 'Changed prerequisites from ' + list(current.dependencies) + ' to ' + list(dependencies) + '.'
  if (added.length) {
    message += ' Newly unmet prerequisites include #' + added[0]!.number + '.'
    flagDependents(db, game, current, at, 'has new unmet prerequisites.', reason)
  }
  return { message, reason }
}

function setHold(
  db: DatabaseSync,
  game: string,
  current: Task,
  action: Extract<TaskChange, { type: 'hold' }>,
) {
  const { hold, id } = action
  const error = holdError(current, hold, action.reason)
  if (error) throw new TaskError(error)
  if (hold) {
    db.prepare(`INSERT INTO task_holds(project_id,task_id,kind,reason) VALUES(?,?,?,?)
      ON CONFLICT(project_id,task_id) DO UPDATE SET kind=excluded.kind,reason=excluded.reason`)
      .run(game, id, hold, action.reason)
  } else {
    db.prepare('DELETE FROM task_holds WHERE project_id=? AND task_id=?').run(game, id)
  }
  const message = hold ? 'Marked ' + hold + ' during ' + current.status + '.' :
    'Released ' + current.hold!.kind + ' hold during ' + current.status + '.'
  return { message, reason: action.reason || 'Cleared the hold on task #' + current.number + '.' }
}

function transition(
  db: DatabaseSync,
  game: string,
  tasks: Task[],
  current: Task,
  action: Extract<TaskChange, { type: 'transition' | 'move' }>,
  at: string,
) {
  const { id, to } = action
  const error = transitionError(current, tasks, to, action.reason)
  if (error) throw new TaskError(error)
  const review = reviewFor(db, game, current, to, action.reason)
  const reason = action.reason || 'Advanced task #' + current.number + ' to ' + to + '.'
  let message = 'Moved from ' + current.status + ' to ' + to + '.'
  if (isClosed({ ...current, status: to })) {
    if (current.assignment) message += ' Assignment — ' + credit(current.assignment) + '.'
    if (current.hold) message += ' Released ' + current.hold.kind + ' hold.'
    db.prepare(`UPDATE tasks SET status=?,owner_id=NULL,owner_name=NULL,reviewer_id=NULL,
      reviewer_name=NULL,department_id=NULL,department_name=NULL,instructions=''
      WHERE project_id=? AND id=?`).run(to, game, id)
    db.prepare('DELETE FROM task_skills WHERE project_id=? AND task_id=?').run(game, id)
    db.prepare('DELETE FROM task_holds WHERE project_id=? AND task_id=?').run(game, id)
    if (to === 'Cancelled') flagDependents(db, game, current, at, 'was cancelled.', reason)
  } else {
    db.prepare('UPDATE tasks SET status=? WHERE project_id=? AND id=?').run(to, game, id)
    if (isClosed(current)) {
      message = 'Reopened from ' + current.status + ' to ' + to + '.'
      flagDependents(db, game, current, at, 'was reopened.', reason)
    }
  }
  return review ? { message, reason, review } : { message, reason }
}

function move(
  db: DatabaseSync,
  game: string,
  tasks: Task[],
  current: Task,
  action: Extract<TaskChange, { type: 'move' }>,
  at: string,
) {
  const { to, beforeId } = action
  const same = current.status === to
  const lane = tasks.filter(t => t.status === to && t.id !== current.id)
    .sort((a, b) => a.position - b.position)
  const target = beforeId === null ? lane.length : lane.findIndex(t => t.id === beforeId)
  ensureTask(target >= 0, 'Choose an anchor in the destination column of this game.')
  const start = same ? current.position : lane.length
  ensureTask(!same || start !== target, 'Choose a different position.')

  // A change of stage always passes through the same policy, history and
  // assignment cleanup as a transition requested from the task editor.
  const event = same
    ? { message: 'Reordered within ' + to + '.', reason: action.reason || 'Adjusted board order.' }
    : transition(db, game, tasks, current, action, at)
  if (start !== target) {
    const update = db.prepare(`UPDATE tasks SET position=CASE WHEN id=? THEN ? ELSE position+? END
      WHERE project_id=? AND status=? AND position BETWEEN ? AND ?`)
      .run(current.id, target, start < target ? -1 : 1, game, to,
        Math.min(start, target), Math.max(start, target))
    ensureTask(update.changes === Math.abs(start - target) + 1, 'Refresh before moving this task.')
  }
  return { ...event, message: event.message + ' Placed at position ' + (target + 1) + '.' }
}

export function applyWorkflow(
  db: DatabaseSync,
  game: string,
  tasks: Task[],
  action: WorkflowAction,
  actor?: string,
  delivery?: CheckedDelivery,
) {
  const current = tasks.find(task => task.id === action.id)
  ensureTask(current, 'Choose a task in the current game.')
  const feature = context(db, game, current.featureId)
  const { reportIds, rehearsalRunId } = action.type === 'transition' || action.type === 'move' ? action : {}
  let files: string[] = []
  if (reportIds || rehearsalRunId) {
    ensureTask(current.status === 'In progress' && current.assignment, 'Attach evidence only to a new submission.')
    if (reportIds) files = checkDeliveryReports(db, game, current.id, reportIds)
    if (rehearsalRunId) checkRehearsal(db, game, current.id, rehearsalRunId, current.assignment)
  }
  const at = new Date().toISOString()
  let event: { message: string; reason: string; review?: TaskReview }
  switch (action.type) {
    case 'dependencies':
      event = setDependencies(db, game, tasks, current, action, at)
      break
    case 'hold':
      event = setHold(db, game, current, action)
      break
    case 'move':
      event = move(db, game, tasks, current, action, at)
      break
    case 'transition':
      event = transition(db, game, tasks, current, action, at)
      break
  }
  if (reportIds || rehearsalRunId) {
    ensureTask(event.review?.kind === 'Submitted', 'Attach evidence only to a new submission.')
    if (reportIds) {
      event.review.reportIds = reportIds
      if (delivery) linkDelivery(db, game, current.featureId, files, delivery)
    }
    if (rehearsalRunId) event.review.rehearsalRunId = rehearsalRunId
  }
  db.prepare('UPDATE tasks SET updated_at=? WHERE project_id=? AND id=?').run(at, game, action.id)
  log(db, game, action.id, at, feature, event.message, event.reason, event.review, actor)
  if (event.review?.kind === 'Approved' && current.assignment)
    recordDeliveryRevision(db, game, current, current.assignment.ownerId)
}
