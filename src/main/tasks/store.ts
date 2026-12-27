import { randomUUID } from 'node:crypto'
import type { DatabaseSync } from 'node:sqlite'
import { isDeepStrictEqual } from 'node:util'
import { categories } from '../../shared/game-build.ts'
import { priorities, type Task, type TaskChange, type TaskEvent, type TaskFields, type TaskSnapshot } from '../../shared/tasks.ts'
import { ensureTask, parseTaskAction } from './validation.ts'

const queries = {
  selected: `SELECT b.version FROM selection s JOIN projects p ON p.id=s.project_id
    JOIN build_state b ON b.project_id=p.id
    WHERE s.singleton=1 AND p.archived=0 AND p.id=?`,
  tasks: `SELECT id,number,feature_id AS featureId,title,description,category,priority,status,
    due_date AS dueDate,effort_minutes AS effortMinutes,token_estimate AS tokenEstimate,
    owner_id AS ownerId,owner_name AS ownerName,reviewer_id AS reviewerId,reviewer_name AS reviewerName,
    department_id AS departmentId,department_name AS departmentName,instructions,
    created_at AS createdAt,updated_at AS updatedAt FROM tasks WHERE project_id=?`,
  checks: `SELECT task_id,kind,text,done,position FROM task_checks WHERE project_id=?`,
  skills: `SELECT task_id,skill_id,name,version,position FROM task_skills WHERE project_id=?`,
  history: `SELECT task_id AS taskId,at,actor,message,reason,feature_title AS featureTitle,
    milestone_title AS milestoneTitle FROM task_history WHERE project_id=? ORDER BY id DESC`,
}

export function checkTaskSchema(db: DatabaseSync) {
  for (const query of Object.values(queries)) db.prepare(query)
}

type TaskRow = Omit<Task, 'assignment' | 'subtasks' | 'criteria'> & {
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
  const sql = queries.tasks + (id ? ' AND id=?' : ' ORDER BY number')
  const rows = db.prepare(sql).all(...params) as unknown as TaskRow[]
  for (const row of rows) {
    const {
      ownerId, ownerName, reviewerId, reviewerName, departmentId, departmentName, instructions,
      ...fields
    } = row
    ensureTask(categories.includes(row.category) && priorities.includes(row.priority), invalid)
    let assignment: Task['assignment'] = null
    if (row.status === 'Assigned') {
      ensureTask(ownerId && ownerName && reviewerId && reviewerName && departmentId && departmentName, invalid)
      assignment = {
        ownerId, ownerName, reviewerId, reviewerName, departmentId, departmentName,
        instructions, skills: [], skillIds: [],
      }
    } else {
      ensureTask((row.status === 'Planning' || row.status === 'Backlog') && !ownerId, invalid)
    }
    tasks.set(row.id, { ...fields, assignment, criteria: [], subtasks: [] })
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
  const history = db.prepare(queries.history).all(projectId) as unknown as TaskEvent[]
  return { projectId, version, tasks: readTasks(db, projectId), history }
}

function task(db: DatabaseSync, game: string, id: string) {
  const current = readTasks(db, game, id)[0]
  ensureTask(current, 'Choose a task in the current game.')
  return current
}

function context(db: DatabaseSync, game: string, featureId: string) {
  const row = db.prepare(`SELECT f.title,m.title AS milestone,m.approved_at FROM build_features f
    LEFT JOIN build_milestones m ON m.project_id=f.project_id AND m.id=f.milestone_id
    WHERE f.project_id=? AND f.id=?`).get(game, featureId)
  ensureTask(row, 'Choose a feature in the current game.')
  ensureTask(row.approved_at === null, 'Reopen the approved milestone before changing its tasks.')
  return { title: String(row.title), milestone: row.milestone === null ? null : String(row.milestone) }
}

function log(db: DatabaseSync, game: string, id: string, at: string,
  feature: ReturnType<typeof context>, message: string, reason: string) {
  db.prepare(`INSERT INTO task_history
    (project_id,task_id,at,actor,message,reason,feature_title,milestone_title)
    VALUES(?,?,?,'Local user',?,?,?,?)`)
    .run(game, id, at, message, reason, feature.title, feature.milestone)
}

const labels: Record<keyof TaskFields, string> = {
  title: 'title', description: 'brief', category: 'category', priority: 'priority', dueDate: 'due date',
  effortMinutes: 'effort', tokenEstimate: 'tokens', subtasks: 'subtasks', criteria: 'acceptance criteria',
}

function save(db: DatabaseSync, game: string, action: Extract<TaskChange, { type: 'save' }>) {
  const { featureId, value } = action
  const feature = context(db, game, featureId)
  const current = action.id ? task(db, game, action.id) : null
  ensureTask(!current || current.featureId === featureId, 'Edit the task from its original feature.')
  const brief = value.description.trim()
  ensureTask(!current?.assignment || brief, 'Return the task to planning before removing its brief.')
  const status = current?.assignment ? 'Assigned' : brief ? 'Planning' : 'Backlog'
  const id = current?.id ?? randomUUID()
  const at = new Date().toISOString()
  const fields = [value.title, value.description, value.category, value.priority, value.dueDate,
    value.effortMinutes, value.tokenEstimate, status, at]
  let message: string
  if (current) {
    const changes = (Object.keys(labels) as (keyof TaskFields)[])
      .filter(key => !isDeepStrictEqual(current[key], value[key]))
      .map(key => labels[key])
    ensureTask(changes.length, 'Change a task field before saving.')
    db.prepare(`UPDATE tasks SET title=?,description=?,category=?,priority=?,due_date=?,
      effort_minutes=?,token_estimate=?,status=?,updated_at=? WHERE project_id=? AND id=?`)
      .run(...fields, game, id)
    db.prepare('DELETE FROM task_checks WHERE project_id=? AND task_id=?').run(game, id)
    message = 'Updated ' + changes.join(', ') + ' for “' + value.title + '”.'
    if (current.status !== status) message += ' Moved to ' + status + '.'
  } else {
    db.prepare(`INSERT INTO tasks(id,project_id,feature_id,created_at,title,description,
      category,priority,due_date,effort_minutes,token_estimate,status,updated_at,number)
      SELECT ?,?,?,?,?,?,?,?,?,?,?,?,?,coalesce(max(number),0)+1 FROM tasks WHERE project_id=?`)
      .run(id, game, featureId, at, ...fields, game)
    message = 'Created “' + value.title + '” in ' + status + '.'
  }
  const insert = db.prepare('INSERT INTO task_checks(project_id,task_id,kind,position,text,done) VALUES(?,?,?,?,?,?)')
  for (const kind of ['subtasks', 'criteria'] as const) {
    value[kind].forEach((check, position) =>
      insert.run(game, id, kind, position, check.text, Number(check.done)))
  }
  const reason = current ? 'Revised the plan for ' : 'Planned work for '
  log(db, game, id, at, feature, message, action.reason || reason + feature.title + '.')
}

// ProjectDatabase holds an immediate transaction across selection, version
// comparison, task history and the resulting snapshot.
export function applyTaskAction(db: DatabaseSync, projectId: string, input: unknown): TaskSnapshot {
  ensureTask(typeof projectId === 'string', 'Open this game first.')
  const active = db.prepare(queries.selected).get(projectId)
  ensureTask(active, 'Open this game first.')
  const action = parseTaskAction(input)
  if (action.type === 'read') return snapshot(db, projectId, Number(active.version))
  ensureTask(action.type === 'save', 'Choose a supported task operation.')
  const updated = db.prepare('UPDATE build_state SET version=version+1 WHERE project_id=? AND version=?')
    .run(projectId, action.version)
  ensureTask(updated.changes, 'Game Build changed. Refresh before saving the task.')
  save(db, projectId, action)
  return snapshot(db, projectId, action.version + 1)
}
