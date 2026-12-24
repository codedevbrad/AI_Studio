import { randomUUID } from 'node:crypto'
import type { DatabaseSync } from 'node:sqlite'
import type { Profile, TeamSnapshot } from '../../shared/team'

export class TeamError extends Error {}

function ensure(value: unknown, message: string): asserts value {
  if (!value) throw new TeamError(message)
}

type Row = Record<string, unknown>

function record(value: unknown): asserts value is Row {
  ensure(
    value !== null && typeof value === 'object' && !Array.isArray(value),
    'Expected team details.',
  )
}

function exact(value: Row, ...keys: string[]) {
  ensure(
    Object.keys(value).length === keys.length && keys.every((k) => Object.hasOwn(value, k)),
    'Unexpected team fields.',
  )
}

function id(value: unknown): string {
  ensure(
    typeof value === 'string' && /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(value),
    'Invalid team ID.',
  )
  return value
}

function text(value: unknown, label: string, max: number, required = false, multiline = false) {
  ensure(
    typeof value === 'string' &&
      value.length <= max &&
      (!required || value.trim()) &&
      !value.includes('\0') &&
      (multiline || !/[\r\n]/.test(value)),
    'Check ' + label + ' (up to ' + max + ' characters).',
  )
  return value.trim()
}

function colour(value: unknown) {
  ensure(
    typeof value === 'string' && /^#[0-9a-fA-F]{6}$/.test(value),
    'Choose a valid profile colour.',
  )
  return value
}

function profile(value: unknown): Profile {
  record(value)
  exact(
    value,
    'name',
    'role',
    'specialisation',
    'seniority',
    'responsibilities',
    'personality',
    'colour',
  )
  return {
    name: text(value.name, 'name', 80, true),
    role: text(value.role, 'role', 80, true),
    specialisation: text(value.specialisation, 'specialisation', 120),
    seniority: text(value.seniority, 'seniority', 60),
    responsibilities: text(value.responsibilities, 'responsibilities', 2000, false, true),
    personality: text(value.personality, 'personality', 1000, false, true),
    colour: colour(value.colour),
  }
}

const employees = `SELECT id,name,role,specialisation,seniority,responsibilities,personality,colour,archived
  FROM employees ORDER BY rowid`
const members = `SELECT m.id,m.employee_id AS employeeId,m.role,m.department_id AS departmentId,
    r.manager_id AS managerId,m.allocation,d.desk
  FROM memberships m
  LEFT JOIN reporting_lines r USING(project_id,employee_id)
  LEFT JOIN desk_assignments d USING(project_id,employee_id)
  WHERE m.project_id=? ORDER BY m.rowid`
const departments = `SELECT d.id,d.name,d.icon,d.colour,d.description,l.employee_id AS leadId
  FROM departments d
  LEFT JOIN department_leads l ON l.project_id=d.project_id AND l.department_id=d.id
  WHERE d.project_id=? ORDER BY d.position,d.id`
const lead = 'SELECT employee_id FROM project_leads WHERE project_id=?'
const history =
  'SELECT id,at,message FROM team_history WHERE project_id=? ORDER BY rowid DESC LIMIT 100'

function revision(db: DatabaseSync) {
  const value = db.prepare('SELECT revision FROM team_state WHERE singleton=1').get()?.revision
  ensure(
    typeof value === 'number' && Number.isSafeInteger(value) && value >= 0,
    'Invalid team revision.',
  )
  return value
}

export function checkTeamSchema(db: DatabaseSync) {
  revision(db)
  for (const query of [employees, members, departments, lead, history]) db.prepare(query)
}

export function bumpTeamRevision(db: DatabaseSync) {
  db.exec('UPDATE team_state SET revision=revision+1 WHERE singleton=1')
}

function snapshot(db: DatabaseSync, projectId: string): TeamSnapshot {
  const leadId = db.prepare(lead).get(projectId)?.employee_id
  return {
    revision: revision(db),
    employees: db
      .prepare(employees)
      .all()
      .map((row) => ({ ...row, archived: row.archived === 1 })) as TeamSnapshot['employees'],
    members: db.prepare(members).all(projectId) as unknown as TeamSnapshot['members'],
    departments: db.prepare(departments).all(projectId) as unknown as TeamSnapshot['departments'],
    leadId: typeof leadId === 'string' ? leadId : null,
    history: db.prepare(history).all(projectId) as unknown as TeamSnapshot['history'],
  }
}

function log(db: DatabaseSync, projectId: string, employeeId: string | null, message: string) {
  db.prepare(
    'INSERT INTO team_history(id,project_id,employee_id,at,message) VALUES(?,?,?,?,?)',
  ).run(randomUUID(), projectId, employeeId, new Date().toISOString(), message)
}

function recruit(db: DatabaseSync, projectId: string, employeeId: string, role: string) {
  db.prepare('INSERT INTO memberships(id,project_id,employee_id,role) VALUES(?,?,?,?)').run(
    randomUUID(),
    projectId,
    employeeId,
    role,
  )
}

function mutate(db: DatabaseSync, projectId: string, action: Row) {
  switch (action.type) {
    case 'create': {
      exact(action, 'type', 'revision', 'profile', 'join')
      ensure(typeof action.join === 'boolean', 'Choose whether to join this team.')
      const p = profile(action.profile)
      ensure(
        Number(db.prepare('SELECT count(*) AS total FROM employees').get()?.total) < 500,
        'The directory holds up to 500 employees.',
      )
      const employeeId = randomUUID()
      db.prepare(
        `INSERT INTO employees(id,name,role,specialisation,seniority,responsibilities,personality,colour)
        VALUES(:id,:name,:role,:specialisation,:seniority,:responsibilities,:personality,:colour)`,
      ).run({ id: employeeId, ...p })
      if (action.join) recruit(db, projectId, employeeId, p.role)
      log(
        db,
        projectId,
        employeeId,
        action.join
          ? p.name + ' joined as ' + p.role + '.'
          : 'Created a profile for ' + p.name + '.',
      )
      return
    }
    default:
      throw new TeamError('Unknown team action.')
  }
}

// ProjectDatabase holds a write transaction through authorization, mutation and
// snapshot. Shared profiles mean edits from *any* game invalidate older forms.
export function applyTeamAction(
  db: DatabaseSync,
  projectId: string,
  action: unknown,
): TeamSnapshot {
  id(projectId)
  ensure(
    db
      .prepare(
        `SELECT 1 FROM selection s JOIN projects p ON p.id=s.project_id
    WHERE s.singleton=1 AND p.id=? AND p.archived=0`,
      )
      .get(projectId),
    'Select this active project first.',
  )
  record(action)
  if (action.type === 'read') exact(action, 'type')
  else {
    ensure(action.revision === revision(db), 'This team changed. Refresh the roster before saving.')
    mutate(db, projectId, action)
    bumpTeamRevision(db)
  }
  return snapshot(db, projectId)
}
