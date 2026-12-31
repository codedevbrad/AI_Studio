import { randomUUID } from 'node:crypto'
import type { DatabaseSync } from 'node:sqlite'
import { isDeepStrictEqual } from 'node:util'
import { categories } from '../../shared/game-build.ts'
import { effectiveSkills, type SkillSnapshot } from '../../shared/skills.ts'
import type { TeamSnapshot } from '../../shared/team'
import { canAssignTask, canEditTask, isClosed } from '../../shared/task-workflow.ts'
import {
  priorities,
  taskStatuses,
  type Assignment,
  type Task,
  type TaskChange,
  type TaskEvent,
  type TaskFields,
  type TaskSnapshot,
} from '../../shared/tasks.ts'
import { applySkillAction } from '../team/skills.ts'
import { applyTeamAction } from '../team/store.ts'
import { checkDeliveryReports, checkRehearsal, context, credit, log, readReview } from './records.ts'
import { ensureTask, parseTaskAction } from './validation.ts'
import type { CheckedDelivery } from './delivery.ts'
import { applyWorkflow } from './workflow.ts'

function taskQuery(ordered: boolean) {
  return `SELECT id,number,feature_id AS featureId,title,description,category,priority,status,
    ${ordered ? 'position,' : ''}
    due_date AS dueDate,effort_minutes AS effortMinutes,token_estimate AS tokenEstimate,
    owner_id AS ownerId,owner_name AS ownerName,reviewer_id AS reviewerId,reviewer_name AS reviewerName,
    department_id AS departmentId,department_name AS departmentName,instructions,
    EXISTS(SELECT 1 FROM build_features f JOIN build_milestones m
      ON m.project_id=f.project_id AND m.id=f.milestone_id
      WHERE f.project_id=tasks.project_id AND f.id=tasks.feature_id AND m.approved_at IS NOT NULL
    ) AS scope_locked,
    created_at AS createdAt,updated_at AS updatedAt FROM tasks WHERE project_id=?`
}

const queries = {
  selected: `SELECT b.version FROM selection s JOIN projects p ON p.id=s.project_id
    JOIN build_state b ON b.project_id=p.id
    WHERE s.singleton=1 AND p.archived=0 AND p.id=?`,
  checks: `SELECT task_id,kind,text,done,position FROM task_checks WHERE project_id=?`,
  skills: `SELECT task_id,skill_id,name,version,position FROM task_skills WHERE project_id=?`,
}

function historyQuery(withReviews: boolean) {
  return `SELECT task_id AS taskId,at,actor,message,reason,feature_title AS featureTitle,
    milestone_title AS milestoneTitle${withReviews ? ',review' : ''}
    FROM task_history WHERE project_id=? ORDER BY id DESC`
}

const dependencies = 'SELECT task_id,prerequisite_id,position FROM task_dependencies WHERE project_id=?'
const holds = 'SELECT task_id,kind,reason FROM task_holds WHERE project_id=?'

export function checkTaskSchema(db: DatabaseSync, version = 18) {
  for (const query of Object.values(queries)) db.prepare(query)
  db.prepare(taskQuery(version >= 16))
  db.prepare(historyQuery(version >= 17))
  if (version >= 17) {
    const reviews = db.prepare('SELECT project_id,task_id,review FROM task_history WHERE review IS NOT NULL')
    for (const row of reviews.iterate()) {
      const review = readReview(row.review)
      if (review.reportIds) {
        ensureTask(version >= 18, 'This backup cannot contain delivery report links.')
        checkDeliveryReports(db, String(row.project_id), String(row.task_id), review.reportIds)
      }
      if (review.rehearsalRunId) {
        ensureTask(version >= 22, 'This backup cannot contain rehearsal links.')
        checkRehearsal(db, String(row.project_id), String(row.task_id), review.rehearsalRunId)
      }
    }
  }
  if (version >= 16) {
    const damaged = db.prepare(`SELECT 1 FROM tasks GROUP BY project_id,status
      HAVING min(position)<>0 OR max(position)<>count(*)-1 OR count(DISTINCT position)<>count(*)
      LIMIT 1`).get()
    ensureTask(!damaged, 'Check the task order in this backup.')
  }
  if (version >= 15) {
    db.prepare(dependencies)
    db.prepare(holds)
  }
}

type TaskRow = Omit<Task, 'locked' | 'assignment' | 'subtasks' | 'criteria' | 'hold' | 'dependencies'> & {
  scope_locked: number
  ownerId: string | null
  ownerName: string | null
  reviewerId: string | null
  reviewerName: string | null
  departmentId: string | null
  departmentName: string | null
  instructions: string
}

const invalid = 'Check your backup. The saved task records are incomplete or unsupported.'

// Read each collection once. Order is stored explicitly, including the order
// of the selected skill versions and of each checklist within a task.
function readTasks(db: DatabaseSync, projectId: string, id?: string) {
  const params = id ? [projectId, id] : [projectId]
  const related = id ? ' AND task_id=?' : ''
  const tasks = new Map<string, Task>()
  const sql = taskQuery(true) + (id ? ' AND id=?' : ' ORDER BY number')
  const rows = db.prepare(sql).all(...params) as unknown as TaskRow[]
  for (const row of rows) {
    const {
      scope_locked,
      ownerId,
      ownerName,
      reviewerId,
      reviewerName,
      departmentId,
      departmentName,
      instructions,
      ...fields
    } = row
    ensureTask(categories.includes(row.category) && priorities.includes(row.priority), invalid)
    ensureTask(taskStatuses.includes(row.status), invalid)
    let assignment: Task['assignment'] = null
    if (['Assigned', 'In progress', 'Internal review', 'Awaiting approval'].includes(row.status)) {
      ensureTask(
        ownerId && ownerName && reviewerId && reviewerName && departmentId && departmentName,
        invalid,
      )
      assignment = {
        ownerId,
        ownerName,
        reviewerId,
        reviewerName,
        departmentId,
        departmentName,
        instructions,
        skills: [],
        skillIds: [],
      }
    } else {
      ensureTask(!ownerId, invalid)
    }
    tasks.set(row.id, { ...fields, locked: scope_locked === 1, assignment, criteria: [], subtasks: [], dependencies: [], hold: null })
  }
  const edges = db.prepare(dependencies + related + ' ORDER BY task_id,position')
  for (const row of edges.iterate(...params)) {
    const task = tasks.get(String(row.task_id))
    ensureTask(task && (id || tasks.has(String(row.prerequisite_id))), invalid)
    task.dependencies.push(String(row.prerequisite_id))
  }
  for (const row of db.prepare(holds + related).iterate(...params)) {
    const task = tasks.get(String(row.task_id))
    ensureTask(task && !isClosed(task) && (row.kind === 'Blocked' || row.kind === 'Waiting'), invalid)
    task.hold = { kind: row.kind, reason: String(row.reason) }
  }
  const checks = db.prepare(queries.checks + related + ' ORDER BY task_id,kind,position')
  for (const row of checks.iterate(...params)) {
    const task = tasks.get(String(row.task_id))
    ensureTask(task && (row.kind === 'subtasks' || row.kind === 'criteria'), invalid)
    task[row.kind].push({ text: String(row.text), done: row.done === 1 })
  }
  const skills = db.prepare(queries.skills + related + ' ORDER BY task_id,position')
  for (const row of skills.iterate(...params)) {
    const assignment = tasks.get(String(row.task_id))?.assignment
    ensureTask(assignment, invalid)
    const id = String(row.skill_id)
    assignment.skillIds.push(id)
    assignment.skills.push({ id, name: String(row.name), version: Number(row.version) })
  }
  return [...tasks.values()]
}

function snapshot(db: DatabaseSync, projectId: string, version: number): TaskSnapshot {
  type EventRow = Omit<TaskEvent, 'review'> & { review: string | null }
  const rows = db.prepare(historyQuery(true)).all(projectId) as unknown as EventRow[]
  const history = rows.map(({ review, ...event }) =>
    review === null ? event : { ...event, review: readReview(review) },
  )
  const tasks = readTasks(db, projectId)
  const slots = new Map<string, Set<number>>()
  for (const task of tasks) {
    const lane = slots.get(task.status) ?? new Set<number>()
    ensureTask(!lane.has(task.position), invalid)
    lane.add(task.position)
    slots.set(task.status, lane)
  }
  ensureTask(tasks.every(t => t.position >= 0 && t.position < slots.get(t.status)!.size), invalid)
  return { projectId, version, tasks, history }
}

function task(db: DatabaseSync, game: string, id: string) {
  const current = readTasks(db, game, id)[0]
  ensureTask(current, 'Choose a task in the current game.')
  return current
}

const labels: Record<keyof TaskFields, string> = {
  title: 'title',
  description: 'brief',
  category: 'category',
  priority: 'priority',
  dueDate: 'due date',
  effortMinutes: 'effort',
  tokenEstimate: 'tokens',
  subtasks: 'subtasks',
  criteria: 'acceptance criteria',
}

function save(db: DatabaseSync, game: string, action: Extract<TaskChange, { type: 'save' }>, actor?: string) {
  const { featureId, value } = action
  const feature = context(db, game, featureId)
  const current = action.id ? task(db, game, action.id) : null
  ensureTask(
    !current || current.featureId === featureId,
    'Edit the task from its original feature.',
  )
  const brief = value.description.trim()
  ensureTask(!current || canEditTask(current), 'Return this task to an editable stage before changing it.')
  ensureTask(
    !current?.assignment || brief,
    'Return the task to planning before removing its brief.',
  )
  const status = current?.assignment ? current.status : brief ? 'Planning' : 'Backlog'
  const id = current?.id ?? randomUUID()
  const at = new Date().toISOString()
  const fields = [
    value.title,
    value.description,
    value.category,
    value.priority,
    value.dueDate,
    value.effortMinutes,
    value.tokenEstimate,
    status,
    at,
  ]
  let message: string
  if (current) {
    const changes = (Object.keys(labels) as (keyof TaskFields)[])
      .filter((key) => !isDeepStrictEqual(current[key], value[key]))
      .map((key) => labels[key])
    ensureTask(changes.length, 'Change a task field before saving.')
    db.prepare(
      `UPDATE tasks SET title=?,description=?,category=?,priority=?,due_date=?,
      effort_minutes=?,token_estimate=?,status=?,updated_at=? WHERE project_id=? AND id=?`,
    ).run(...fields, game, id)
    db.prepare('DELETE FROM task_checks WHERE project_id=? AND task_id=?').run(game, id)
    message = 'Updated ' + changes.join(', ') + ' for “' + value.title + '”.'
    if (current.status !== status) message += ' Moved to ' + status + '.'
  } else {
    db.prepare(
      `INSERT INTO tasks(id,project_id,feature_id,created_at,title,description,
      category,priority,due_date,effort_minutes,token_estimate,status,updated_at,number)
      SELECT ?,?,?,?,?,?,?,?,?,?,?,?,?,coalesce(max(number),0)+1 FROM tasks WHERE project_id=?`,
    ).run(id, game, featureId, at, ...fields, game)
    message = 'Created “' + value.title + '” in ' + status + '.'
  }
  const insert = db.prepare(
    'INSERT INTO task_checks(project_id,task_id,kind,position,text,done) VALUES(?,?,?,?,?,?)',
  )
  for (const kind of ['subtasks', 'criteria'] as const) {
    value[kind].forEach((check, position) =>
      insert.run(game, id, kind, position, check.text, Number(check.done)),
    )
  }
  const reason = current ? 'Revised the plan for ' : 'Planned work for '
  log(db, game, id, at, feature, message, action.reason || reason + feature.title + '.', undefined, actor)
}

type Assigned = NonNullable<Task['assignment']>

// Resolve display names and exact effective skill versions inside the write
// transaction. No employee, department or skill metadata comes from the UI.
function resolveAssignment(
  team: TeamSnapshot,
  library: SkillSnapshot,
  value: Assignment,
): Assigned {
  const { ownerId, reviewerId, departmentId, skillIds } = value
  ensureTask(ownerId !== reviewerId, 'Choose a different reviewer.')
  const owner = team.employees.find((e) => e.id === ownerId && !e.archived)
  const reviewer = team.employees.find((e) => e.id === reviewerId && !e.archived)
  const department = team.departments.find((d) => d.id === departmentId)
  ensureTask(
    owner &&
      department &&
      team.members.some((m) => m.employeeId === ownerId && m.departmentId === departmentId),
    'Choose a current owner in the selected department.',
  )
  ensureTask(
    reviewer && team.members.some((m) => m.employeeId === reviewerId),
    'Choose a current reviewer from this game.',
  )

  const allowed = new Map(
    effectiveSkills(library, ownerId).map((item) => [item.skill.id, item.version]),
  )
  const skills = skillIds.map((id) => {
    const version = allowed.get(id)
    ensureTask(version, 'Choose each skill once from the owner’s current skills.')
    allowed.delete(id)
    return { id, name: version.name, version: version.version }
  })
  return {
    ...value,
    ownerName: owner.name,
    reviewerName: reviewer.name,
    departmentName: department.name,
    skills,
  }
}

function assign(db: DatabaseSync, game: string, action: Extract<TaskChange, { type: 'assign' }>) {
  const { id, value, reason } = action
  const current = task(db, game, id)
  const feature = context(db, game, current.featureId)
  const prior = current.assignment
  ensureTask(canAssignTask(current), 'Assign a task from Planning or Assigned.')
  ensureTask(prior || value, 'This task has no assignment.')
  ensureTask(!prior || reason.trim(), 'Give a reason for changing the assignment.')
  ensureTask(!value || current.description.trim(), 'Add a task brief before assigning work.')
  const team = applyTeamAction(db, game, { type: 'read' })
  const library = applySkillAction(db, game, { type: 'read' })
  ensureTask(
    team.revision === action.teamRevision && library.revision === action.skillRevision,
    'The roster or skills changed. Refresh before assigning work.',
  )
  const next = value ? resolveAssignment(team, library, value) : null
  ensureTask(!isDeepStrictEqual(prior, next), 'Change the assignment before saving.')
  const at = new Date().toISOString()
  db.prepare(
    `UPDATE tasks SET status=?,owner_id=?,owner_name=?,reviewer_id=?,reviewer_name=?,
    department_id=?,department_name=?,instructions=?,updated_at=? WHERE project_id=? AND id=?`,
  ).run(
    next ? 'Assigned' : 'Planning',
    next?.ownerId ?? null,
    next?.ownerName ?? null,
    next?.reviewerId ?? null,
    next?.reviewerName ?? null,
    next?.departmentId ?? null,
    next?.departmentName ?? null,
    next?.instructions ?? '',
    at,
    game,
    id,
  )
  db.prepare('DELETE FROM task_skills WHERE project_id=? AND task_id=?').run(game, id)
  const insert =
    db.prepare(`INSERT INTO task_skills(project_id,task_id,position,skill_id,name,version)
    VALUES(?,?,?,?,?,?)`)
  next?.skills.forEach((skill, position) =>
    insert.run(game, id, position, skill.id, skill.name, skill.version),
  )

  const changes: string[] = []
  if (prior) changes.push('Previous assignment — ' + credit(prior) + '.')
  if (next) changes.push('Assigned to ' + credit(next) + '.')
  else changes.push('Returned to Planning.')
  if (prior && next && prior.instructions !== next.instructions)
    changes.push('Updated task instructions.')
  log(db, game, id, at, feature, changes.join(' '), reason || 'Selected an owner and reviewer.')
}

// ProjectDatabase holds an immediate transaction across selection, version
// comparison, task history and the resulting snapshot.
export function applyTaskAction(
  db: DatabaseSync, projectId: string, input: unknown, actor?: string, delivery?: CheckedDelivery,
): TaskSnapshot {
  ensureTask(typeof projectId === 'string', 'Open this game first.')
  const active = db.prepare(queries.selected).get(projectId)
  ensureTask(active, 'Open this game first.')
  const action = parseTaskAction(input)
  if (action.type === 'read') return snapshot(db, projectId, Number(active.version))
  const updated = db
    .prepare('UPDATE build_state SET version=version+1 WHERE project_id=? AND version=?')
    .run(projectId, action.version)
  ensureTask(updated.changes, 'Game Build changed. Refresh before saving the task.')
  if (action.type === 'save') save(db, projectId, action, actor)
  else if (action.type === 'plan') {
    for (const value of action.entries) {
      save(db, projectId, {
        type: 'save',
        id: null,
        featureId: action.featureId,
        value,
        reason: 'Accepted a proposed Codex task plan.',
      })
    }
  } else if (action.type === 'assign') assign(db, projectId, action)
  else applyWorkflow(db, projectId, readTasks(db, projectId), action, actor, delivery)
  return snapshot(db, projectId, action.version + 1)
}
