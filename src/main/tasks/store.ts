import type { DatabaseSync } from 'node:sqlite'
import { categories } from '../../shared/game-build.ts'
import { priorities, type Task, type TaskEvent, type TaskSnapshot } from '../../shared/tasks.ts'
import { ensureTask, parseTaskAction } from './validation.ts'

const queries = {
  selected: `SELECT b.version FROM selection s JOIN projects p ON p.id=s.project_id
    JOIN build_state b ON b.project_id=p.id
    WHERE s.singleton=1 AND p.archived=0 AND p.id=?`,
  tasks: `SELECT id,number,feature_id AS featureId,title,description,category,priority,status,
    due_date AS dueDate,effort_minutes AS effortMinutes,token_estimate AS tokenEstimate,
    owner_id AS ownerId,owner_name AS ownerName,reviewer_id AS reviewerId,reviewer_name AS reviewerName,
    department_id AS departmentId,department_name AS departmentName,instructions,
    created_at AS createdAt,updated_at AS updatedAt FROM tasks WHERE project_id=? ORDER BY number`,
  checks: `SELECT task_id,kind,text,done FROM task_checks
    WHERE project_id=? ORDER BY task_id,kind,position`,
  skills: `SELECT task_id,skill_id,name,version FROM task_skills
    WHERE project_id=? ORDER BY task_id,position`,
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
function snapshot(db: DatabaseSync, projectId: string, version: number): TaskSnapshot {
  const tasks = new Map<string, Task>()
  const rows = db.prepare(queries.tasks).all(projectId) as unknown as TaskRow[]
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
  for (const row of db.prepare(queries.checks).iterate(projectId)) {
    const task = tasks.get(String(row.task_id))
    ensureTask(task && (row.kind === 'subtasks' || row.kind === 'criteria'), invalid)
    task[row.kind].push({ text: String(row.text), done: row.done === 1 })
  }
  for (const row of db.prepare(queries.skills).iterate(projectId)) {
    const assignment = tasks.get(String(row.task_id))?.assignment
    ensureTask(assignment, invalid)
    const id = String(row.skill_id)
    assignment.skillIds.push(id)
    assignment.skills.push({ id, name: String(row.name), version: Number(row.version) })
  }
  const history = db.prepare(queries.history).all(projectId) as unknown as TaskEvent[]
  return { projectId, version, tasks: [...tasks.values()], history }
}

// ProjectDatabase holds an immediate transaction across selection, version
// comparison, task history and the resulting snapshot.
export function applyTaskAction(db: DatabaseSync, projectId: string, input: unknown): TaskSnapshot {
  ensureTask(typeof projectId === 'string', 'Open this game first.')
  const active = db.prepare(queries.selected).get(projectId)
  ensureTask(active, 'Open this game first.')
  const action = parseTaskAction(input)
  ensureTask(action.type === 'read', 'Only reading tasks is available.')
  return snapshot(db, projectId, Number(active.version))
}
