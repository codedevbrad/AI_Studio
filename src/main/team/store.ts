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

function employee(db: DatabaseSync, employeeId: string) {
  const row = db.prepare('SELECT name,role,archived FROM employees WHERE id=?').get(employeeId)
  ensure(row, 'This employee is missing. Refresh the directory.')
  return { name: String(row.name), role: String(row.role), archived: row.archived === 1 }
}

function release(
  db: DatabaseSync,
  projectId: string,
  employeeId: string,
  name: string,
  archive: boolean,
) {
  const leadership = db
    .prepare(
      `SELECT 'project' AS scope FROM project_leads WHERE project_id=? AND employee_id=?
    UNION ALL SELECT d.name FROM department_leads l JOIN departments d ON d.id=l.department_id
    WHERE l.project_id=? AND l.employee_id=?`,
    )
    .all(projectId, employeeId, projectId, employeeId)
  // Composite foreign keys also release the seat, leads and both sides of reporting lines.
  const result = db
    .prepare('DELETE FROM memberships WHERE project_id=? AND employee_id=?')
    .run(projectId, employeeId)
  ensure(result.changes, 'This employee does not belong to the current game.')
  if (leadership.length)
    log(
      db,
      projectId,
      employeeId,
      name + ' stepped down as lead of ' + leadership.map((row) => row.scope).join(' and ') + '.',
    )
  log(
    db,
    projectId,
    employeeId,
    name + (archive ? ' was archived and left the team.' : ' left the team.'),
  )
}

function changeEmployee(db: DatabaseSync, projectId: string, action: Row) {
  exact(action, 'type', 'revision', 'employeeId', ...(action.type === 'edit' ? ['profile'] : []))
  const employeeId = id(action.employeeId)
  const current = employee(db, employeeId)
  ensure(
    action.type === 'restore' ? current.archived : !current.archived,
    current.archived ? 'Restore this employee first.' : 'This employee is already active.',
  )
  switch (action.type) {
    case 'edit': {
      const p = profile(action.profile)
      db.prepare(
        `UPDATE employees SET name=:name,role=:role,specialisation=:specialisation,seniority=:seniority,
        responsibilities=:responsibilities,personality=:personality,colour=:colour WHERE id=:id`,
      ).run({ id: employeeId, ...p })
      log(db, projectId, employeeId, 'Updated the shared profile for ' + p.name + '.')
      return
    }
    case 'recruit': {
      ensure(
        !db
          .prepare('SELECT 1 FROM memberships WHERE project_id=? AND employee_id=?')
          .get(projectId, employeeId),
        'This employee is already on this team.',
      )
      recruit(db, projectId, employeeId, current.role)
      log(db, projectId, employeeId, current.name + ' joined as ' + current.role + '.')
      return
    }
    case 'remove':
      return release(db, projectId, employeeId, current.name, false)
    case 'archive': {
      const games = db
        .prepare('SELECT project_id FROM memberships WHERE employee_id=?')
        .all(employeeId)
      for (const game of games) release(db, String(game.project_id), employeeId, current.name, true)
      db.prepare('UPDATE employees SET archived=1 WHERE id=?').run(employeeId)
      if (!games.some((game) => game.project_id === projectId))
        log(db, projectId, employeeId, 'Archived ' + current.name + '.')
      return
    }
    case 'restore':
      db.prepare('UPDATE employees SET archived=0 WHERE id=?').run(employeeId)
      log(db, projectId, employeeId, 'Restored ' + current.name + ' to the directory.')
      return
    default:
      throw new TeamError('Unknown directory action.')
  }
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
    case 'edit':
    case 'recruit':
    case 'remove':
    case 'archive':
    case 'restore':
      return changeEmployee(db, projectId, action)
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
