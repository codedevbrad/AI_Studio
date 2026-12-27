import { randomUUID } from 'node:crypto'
import type { DatabaseSync } from 'node:sqlite'
import {
  manualStatuses,
  type ManualStatus,
  type Profile,
  type TeamSnapshot,
} from '../../shared/team.ts'
import { arrangeDesks, seatEmployee } from './seating.ts'
import { parseAppearance } from '../../shared/appearance.ts'
import { presets, workforce } from '../../shared/workforce.ts'
import type { StaffingPlan, WorkforceSnapshot } from '../../shared/staffing'
import {
  TeamError,
  ensure,
  record,
  exact,
  id,
  checkedPlan,
  missingPlan,
  namedDepartment,
  departmentKey,
  departmentLimit,
  type Row,
} from './staffing.ts'

export { TeamError }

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

function checkedAppearance(value: unknown) {
  try {
    return parseAppearance(value)
  } catch {
    throw new TeamError('Choose a valid employee appearance.')
  }
}

function savedAppearance(value: unknown) {
  ensure(typeof value === 'string' && value.length <= 2048, 'Invalid saved appearance.')
  return checkedAppearance(JSON.parse(value))
}

function profile(value: unknown): Omit<Profile, 'appearance'> & { appearance: string | null } {
  record(value)
  const hasAppearance = Object.hasOwn(value, 'appearance')
  exact(
    value,
    'name',
    'role',
    'specialisation',
    'seniority',
    'responsibilities',
    'personality',
    'colour',
    ...(hasAppearance ? ['appearance'] : []),
  )
  return {
    name: text(value.name, 'name', 80, true),
    role: text(value.role, 'role', 80, true),
    specialisation: text(value.specialisation, 'specialisation', 120),
    seniority: text(value.seniority, 'seniority', 60),
    responsibilities: text(value.responsibilities, 'responsibilities', 2000, false, true),
    personality: text(value.personality, 'personality', 1000, false, true),
    colour: colour(value.colour),
    appearance: hasAppearance ? JSON.stringify(checkedAppearance(value.appearance)) : null,
  }
}

const directoryLimit = 500
const addEmployee = `INSERT INTO employees(id,name,role,specialisation,seniority,responsibilities,personality,colour,appearance)
  VALUES(:id,:name,:role,:specialisation,:seniority,:responsibilities,:personality,:colour,:appearance)`

// Run under the startup transaction. Matching IDs include archived and renamed
// profiles. Only missing identities are added, in preset priority order.
export function seedWorkforce(db: DatabaseSync) {
  const existing = new Set(
    db
      .prepare('SELECT id FROM employees LIMIT ?')
      .all(directoryLimit)
      .map((row) => row.id),
  )
  const removed = db.prepare('SELECT 1 FROM settings WHERE key=?')
  const missing = workforce
    .filter((entry) => !existing.has(entry.id) && !removed.get('removed:employee:' + entry.id))
    .slice(0, directoryLimit - existing.size)
  if (!missing.length) return
  const insert = db.prepare(addEmployee)
  for (const entry of missing) insert.run({ id: id(entry.id), ...profile(entry.profile) })
  bumpTeamRevision(db)
}

const employeeColumns =
  'id,name,role,specialisation,seniority,responsibilities,personality,colour,archived'
const employees = `SELECT ${employeeColumns},appearance FROM employees ORDER BY rowid`
// Expose only a percentage from the employee's other active games.
const membershipQuery = (
  withStatus: boolean,
) => `SELECT m.id,m.employee_id AS employeeId,m.role,m.department_id AS departmentId,
    r.manager_id AS managerId,m.allocation,d.desk,${withStatus ? 'm.manual_status' : 'NULL'} AS status,
    coalesce((SELECT sum(other.allocation) FROM memberships other
      JOIN projects p ON p.id=other.project_id
      WHERE other.employee_id=m.employee_id AND other.project_id<>m.project_id AND p.archived=0),0)
      AS otherAllocation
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
  'SELECT id,employee_id AS employeeId,at,message FROM team_history WHERE project_id=? ORDER BY rowid DESC LIMIT 100'

function revision(db: DatabaseSync) {
  const value = db.prepare('SELECT revision FROM team_state WHERE singleton=1').get()?.revision
  ensure(
    typeof value === 'number' && Number.isSafeInteger(value) && value >= 0,
    'Invalid team revision.',
  )
  return value
}

function checkStatus(value: unknown): asserts value is ManualStatus | null {
  ensure(
    value === null || manualStatuses.some((status) => status === value),
    'Choose a valid manual status.',
  )
}

export function checkTeamSchema(db: DatabaseSync, version: number) {
  revision(db)
  const people = version >= 6 ? employees : `SELECT ${employeeColumns} FROM employees`
  for (const query of [people, membershipQuery(version >= 7), departments, lead, history])
    db.prepare(query)
  if (version >= 7) {
    const statuses = db.prepare('SELECT DISTINCT manual_status FROM memberships')
    for (const row of statuses.iterate()) checkStatus(row.manual_status)
  }
  if (version >= 6) {
    const appearances = db.prepare('SELECT appearance FROM employees WHERE appearance IS NOT NULL')
    for (const row of appearances.iterate()) savedAppearance(row.appearance)
  }
}

export function bumpTeamRevision(db: DatabaseSync) {
  db.exec('UPDATE team_state SET revision=revision+1 WHERE singleton=1')
}

function directory(db: DatabaseSync) {
  return db
    .prepare(employees)
    .all()
    .map(({ archived, appearance, ...row }) => ({
      ...row,
      archived: archived === 1,
      ...(appearance === null ? {} : { appearance: savedAppearance(appearance) }),
    })) as TeamSnapshot['employees']
}

export function readWorkforce(db: DatabaseSync): WorkforceSnapshot {
  return { revision: revision(db), employees: directory(db).filter((e) => !e.archived) }
}

export function validateStaffing(db: DatabaseSync, staffing?: unknown): StaffingPlan {
  return checkedPlan(readWorkforce(db), staffing)
}

function snapshot(db: DatabaseSync, projectId: string): TeamSnapshot {
  const leadId = db.prepare(lead).get(projectId)?.employee_id
  return {
    revision: revision(db),
    employees: directory(db),
    members: roster(db, projectId),
    departments: groups(db, projectId),
    leadId: typeof leadId === 'string' ? leadId : null,
    history: db.prepare(history).all(projectId) as unknown as TeamSnapshot['history'],
  }
}

// Before manual seating was available, a missing assignment meant a member
// had never been placed. After this single pass, empty seats are intentional.
export function backfillSeating(db: DatabaseSync) {
  const key = 'team:initial-seating'
  if (db.prepare('SELECT 1 FROM settings WHERE key=?').get(key)) return
  const candidates = db
    .prepare(
      `SELECT DISTINCT m.project_id FROM memberships m
    LEFT JOIN desk_assignments d USING(project_id,employee_id)
    WHERE d.id IS NULL`,
    )
    .all()
  let changed = false
  for (const row of candidates) {
    const projectId = String(row.project_id)
    if (arrangeDesks(db, projectId, snapshot(db, projectId), true)) changed = true
  }
  if (changed) bumpTeamRevision(db)
  db.prepare('INSERT INTO settings(key,value) VALUES(?,?)').run(key, '1')
}

function placeRecruits(db: DatabaseSync, projectId: string, added: Set<string>) {
  if (!added.size) return
  const team = snapshot(db, projectId)
  // Never reclaim a desk for a member who was deliberately unseated.
  team.members = team.members.filter((m) => m.desk !== null || added.has(m.employeeId))
  arrangeDesks(db, projectId, team, true)
}

function log(db: DatabaseSync, projectId: string, employeeId: string | null, message: string) {
  db.prepare(
    'INSERT INTO team_history(id,project_id,employee_id,at,message) VALUES(?,?,?,?,?)',
  ).run(randomUUID(), projectId, employeeId, new Date().toISOString(), message)
}

function recruit(
  db: DatabaseSync,
  projectId: string,
  employeeId: string,
  role: string,
  departmentId: string | null = null,
) {
  db.prepare(
    'INSERT INTO memberships(id,project_id,employee_id,role,department_id) VALUES(?,?,?,?,?)',
  ).run(randomUUID(), projectId, employeeId, role, departmentId)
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
  ensure(
    !db.prepare('SELECT 1 FROM tasks WHERE project_id=? AND (owner_id=? OR reviewer_id=?)')
      .get(projectId, employeeId, employeeId),
    archive
      ? 'Reassign or unassign this employee’s tasks and reviews across all games before archiving.'
      : 'Reassign or unassign this employee’s tasks and reviews in Game Build before removal.',
  )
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
  exact(
    action,
    'type',
    'revision',
    'employeeId',
    ...(action.type === 'edit'
      ? ['profile']
      : action.type === 'recruitToDepartment'
        ? ['departmentId']
        : []),
  )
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
        responsibilities=:responsibilities,personality=:personality,colour=:colour,
        appearance=coalesce(:appearance,appearance) WHERE id=:id`,
      ).run({ id: employeeId, ...p })
      log(db, projectId, employeeId, 'Updated the shared profile for ' + p.name + '.')
      return
    }
    case 'recruit':
    case 'recruitToDepartment': {
      ensure(
        !db
          .prepare('SELECT 1 FROM memberships WHERE project_id=? AND employee_id=?')
          .get(projectId, employeeId),
        'This employee is already on this team.',
      )
      const group =
        action.type === 'recruitToDepartment'
          ? department(groups(db, projectId), action.departmentId)
          : null
      recruit(db, projectId, employeeId, current.role, group?.id)
      placeRecruits(db, projectId, new Set([employeeId]))
      log(
        db,
        projectId,
        employeeId,
        current.name + ' joined ' + (group ? group.name + ' ' : '') + 'as ' + current.role + '.',
      )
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

function roster(db: DatabaseSync, projectId: string) {
  const rows = db.prepare(membershipQuery(true)).all(projectId)
  for (const row of rows) checkStatus(row.status)
  return rows as unknown as TeamSnapshot['members']
}

function groups(db: DatabaseSync, projectId: string) {
  return db.prepare(departments).all(projectId) as unknown as TeamSnapshot['departments']
}

function department(list: TeamSnapshot['departments'], value: unknown) {
  const key = id(value)
  const group = list.find((row) => row.id === key)
  ensure(group, 'Choose a department in this game.')
  return group
}

function departmentFields(value: unknown) {
  record(value)
  exact(value, 'name', 'icon', 'colour', 'description')
  const name = text(value.name, 'department name', 80, true)
  return {
    name,
    nameKey: departmentKey(name),
    icon: text(value.icon, 'icon', 40, true),
    colour: colour(value.colour),
    description: text(value.description, 'description', 1000, false, true),
  }
}

function addDepartment(
  db: DatabaseSync,
  projectId: string,
  fields: ReturnType<typeof departmentFields>,
) {
  const departmentId = randomUUID()
  db.prepare(
    `INSERT INTO departments(id,project_id,name,name_key,icon,colour,description,position)
      VALUES(:id,:projectId,:name,:nameKey,:icon,:colour,:description,
        (SELECT COALESCE(MAX(position),-1)+1 FROM departments WHERE project_id=:projectId))`,
  ).run({ id: departmentId, projectId, ...fields })
  return departmentId
}

function changeDepartment(db: DatabaseSync, projectId: string, action: Row) {
  const list = groups(db, projectId)
  const current = action.type === 'addDepartment' ? null : department(list, action.departmentId)
  if (action.type === 'moveDepartment' && current) {
    exact(action, 'type', 'revision', 'departmentId', 'direction')
    ensure(action.direction === -1 || action.direction === 1, 'Choose a direction.')
    const index = list.indexOf(current)
    const destination = index + action.direction
    ensure(list[destination], 'The department cannot move any further.')
    list.splice(index, 1)
    list.splice(destination, 0, current)
    const update = db.prepare('UPDATE departments SET position=? WHERE project_id=? AND id=?')
    list.forEach((item, index) => update.run(index, projectId, item.id))
    log(db, projectId, null, 'Moved ' + current.name + ' to position ' + (destination + 1) + '.')
    return
  }
  if (action.type === 'retireDepartment' && current) {
    exact(action, 'type', 'revision', 'departmentId')
    ensure(
      !roster(db, projectId).some((m) => m.departmentId === current.id),
      'Unassign or transfer every member before retiring a department.',
    )
    db.prepare('DELETE FROM departments WHERE project_id=? AND id=?').run(projectId, current.id)
    log(db, projectId, null, 'Retired ' + current.name + '.')
    return
  }
  exact(action, 'type', 'revision', 'fields', ...(current ? ['departmentId'] : []))
  const fields = departmentFields(action.fields)
  const duplicate = db
    .prepare('SELECT id FROM departments WHERE project_id=? AND name_key=?')
    .get(projectId, fields.nameKey)
  ensure(
    !duplicate || duplicate.id === current?.id,
    'That department name is already in use in this game.',
  )
  if (current) {
    db.prepare(
      `UPDATE departments SET name=:name,name_key=:nameKey,icon=:icon,colour=:colour,description=:description
      WHERE project_id=:projectId AND id=:id`,
    ).run({ projectId, id: current.id, ...fields })
    log(
      db,
      projectId,
      null,
      current.name === fields.name
        ? 'Updated ' + current.name + '.'
        : 'Renamed ' + current.name + ' to ' + fields.name + '.',
    )
  } else {
    ensure(
      list.length < departmentLimit,
      'A game can have up to ' + departmentLimit + ' departments.',
    )
    addDepartment(db, projectId, fields)
    log(db, projectId, null, 'Added ' + fields.name + '.')
  }
}

function appoint(
  db: DatabaseSync,
  projectId: string,
  departmentId: string | null,
  employeeId: string,
) {
  if (departmentId) {
    db.prepare(
      'INSERT INTO department_leads(project_id,department_id,employee_id) VALUES(?,?,?)',
    ).run(projectId, departmentId, employeeId)
  } else {
    db.prepare('INSERT INTO project_leads(project_id,employee_id) VALUES(?,?)').run(
      projectId,
      employeeId,
    )
  }
}

function applyStaffing(
  db: DatabaseSync,
  projectId: string,
  current: TeamSnapshot,
  plan: StaffingPlan,
) {
  const profiles = new Map(current.employees.filter((e) => !e.archived).map((e) => [e.id, e]))
  const existing = new Set(current.members.map((m) => m.employeeId))
  const added = new Set<string>()
  let changed = false
  for (const [index, group] of plan.groups.entries()) {
    const prior = namedDepartment(current.departments, group.department)
    const departmentId = prior?.id ?? addDepartment(db, projectId, departmentFields(presets[index]))
    for (const employeeId of group.employeeIds) {
      if (existing.has(employeeId)) continue
      const person = profiles.get(employeeId)
      ensure(person, 'Choose an active employee.')
      recruit(db, projectId, employeeId, person.role, departmentId)
      added.add(employeeId)
      log(
        db,
        projectId,
        employeeId,
        person.name + ' joined ' + group.department + ' as ' + person.role + '.',
      )
      changed = true
    }
    const leadId = group.employeeIds[0]
    const leader = leadId && profiles.get(leadId)
    ensure(leader, 'Choose an active lead for each department.')
    if (!prior?.leadId) {
      appoint(db, projectId, departmentId, leader.id)
      log(db, projectId, leader.id, leader.name + ' now leads ' + group.department + '.')
      changed = true
    }
    if (group.department === 'Production' && !current.leadId) {
      appoint(db, projectId, null, leader.id)
      log(db, projectId, leader.id, leader.name + ' now leads the project.')
      changed = true
    }
  }
  placeRecruits(db, projectId, added)
  return changed
}

// Called only while inserting the project, before selection changes. Checking
// the revision again here closes the gap after the workspace preflight.
export function staffGame(db: DatabaseSync, projectId: string, staffing?: StaffingPlan) {
  ensure(db.isTransaction, 'Create the game and its team together.')
  const current = snapshot(db, projectId)
  ensure(!current.members.length && !current.departments.length, 'This game already has a team.')
  const plan = checkedPlan(current, staffing)
  applyStaffing(db, projectId, current, plan)
  bumpTeamRevision(db)
}

// Upgrade only games with a complete legacy layout. Partial and bespoke teams
// stay under the owner's control. Never match employees by display name.
const retiredProfiles = new Map([
  ['9f88d3e0-6673-491f-856a-a66b320589f0', 'Priya Shah'],
  ['4ff35e24-3d2f-4da0-887b-818bc454b66d', 'Lena Wagner'],
  ['2a65f650-e43e-493d-8f92-afd2bc19208b', 'Iris Cole'],
  ['7b8a6d60-d6bf-4bd5-bcbd-f27d2fa41489', 'Asha Patel'],
  ['af9850ab-e608-480f-a1bf-6b9f7fd261ef', 'Jules Martin'],
  ['f529de35-1bd2-4a44-9d47-7e24ec209c51', 'Ada Green'],
  ['ec3fdecd-9414-4726-bed3-6ded975796bc', 'Mei Lin'],
  ['ba337197-fbc9-4f76-afbb-d10022757a35', 'Leah Brown'],
])

export function upgradeCoreTeams(db: DatabaseSync) {
  let changed = false
  for (const [id, name] of retiredProfiles) {
    const person = db.prepare('SELECT name,archived,appearance FROM employees WHERE id=?').get(id)
    if (!person || person.archived || person.appearance || person.name !== name) continue
    const linked = ['team_history', 'memberships', 'employee_skills'].some((table) =>
      db.prepare('SELECT 1 FROM ' + table + ' WHERE employee_id=?').get(id),
    )
    const custom = db
      .prepare(
        "SELECT 1 FROM agent_identities WHERE employee_id=? AND (instructions<>'' OR conventions<>'')",
      )
      .get(id)
    if (linked || custom) continue
    db.prepare('DELETE FROM employees WHERE id=?').run(id)
    changed = true
  }

  const sourceNames: Record<string, string[]> = {
    Production: ['Production', 'Narrative'],
    'Game Design': ['Game Design', 'AI'],
    Engineering: ['Engineering'],
    'World Art': ['World Art'],
    'Characters & Animation': ['Character Art', 'Animation'],
    'Audio & UI/UX': ['Audio', 'UI/UX'],
    QA: ['QA'],
    'Technical Art & VFX': ['Technical Art'],
  }
  for (const project of db.prepare('SELECT id FROM projects WHERE archived=0').all()) {
    const game = String(project.id)
    const groups = snapshot(db, game).departments
    const byName = new Map(groups.map((group) => [group.name, group]))
    if (
      groups.length !== 12 ||
      !Object.values(sourceNames)
        .flat()
        .every((name) => byName.has(name))
    )
      continue
    for (const [position, preset] of presets.entries()) {
      const [primary, secondary] = sourceNames[preset.name]!
      const current = byName.get(primary!)!
      if (secondary) {
        const former = byName.get(secondary)!
        db.prepare('DELETE FROM department_leads WHERE department_id=?').run(former.id)
        db.prepare('UPDATE memberships SET department_id=? WHERE department_id=?').run(
          current.id,
          former.id,
        )
        db.prepare('DELETE FROM departments WHERE id=?').run(former.id)
      }
      db.prepare(
        'UPDATE departments SET name=?,name_key=?,description=?,position=? WHERE id=?',
      ).run(preset.name, departmentKey(preset.name), preset.description, position, current.id)
      for (const person of workforce.filter((p) => p.department === preset.name)) {
        db.prepare(
          'UPDATE memberships SET department_id=? WHERE employee_id=? AND project_id=? AND department_id IS NULL',
        ).run(current.id, person.id, game)
      }
    }
    const team = snapshot(db, game)
    if (
      team.employees.filter((e) => !e.archived).length >= presets.length &&
      team.departments.every((d) => d.leadId || team.members.some((m) => m.departmentId === d.id))
    ) {
      applyStaffing(db, game, team, missingPlan(team))
    }
    arrangeDesks(db, game, snapshot(db, game), false)
    log(
      db,
      game,
      null,
      'Consolidated the original departments and grouped the core team into eight desk banks.',
    )
    changed = true
  }
  if (changed) bumpTeamRevision(db)
}

function changeLead(db: DatabaseSync, projectId: string, action: Row) {
  exact(action, 'type', 'revision', 'departmentId', 'employeeId')
  const group =
    action.departmentId === null ? null : department(groups(db, projectId), action.departmentId)
  const employeeId = action.employeeId === null ? null : id(action.employeeId)
  const prior = group ? group.leadId : db.prepare(lead).get(projectId)?.employee_id
  const priorId = typeof prior === 'string' ? prior : null
  const previous = priorId ? employee(db, priorId).name : ''
  let name = ''
  if (employeeId) {
    const member = roster(db, projectId).find((m) => m.employeeId === employeeId)
    ensure(member, 'Choose a member of this game as lead.')
    ensure(
      !group || member.departmentId === group.id,
      'A department lead must belong to that department.',
    )
    name = employee(db, employeeId).name
  }
  if (group) {
    db.prepare('DELETE FROM department_leads WHERE project_id=? AND department_id=?').run(
      projectId,
      group.id,
    )
  } else {
    db.prepare('DELETE FROM project_leads WHERE project_id=?').run(projectId)
  }
  if (employeeId) appoint(db, projectId, group?.id ?? null, employeeId)
  const scope = group?.name ?? 'the project'
  const message = employeeId
    ? name +
      ' now leads ' +
      scope +
      (priorId && priorId !== employeeId ? ', replacing ' + previous : '') +
      '.'
    : priorId
      ? previous + ' stepped down as lead of ' + scope + '.'
      : 'Cleared the lead for ' + scope + '.'
  log(db, projectId, employeeId ?? priorId, message)
}

function changeStatus(db: DatabaseSync, projectId: string, action: Row) {
  exact(action, 'type', 'revision', 'employeeId', 'status')
  const employeeId = id(action.employeeId)
  const { status } = action
  checkStatus(status)
  const member = db
    .prepare(
      `SELECT m.manual_status,e.name FROM memberships m JOIN employees e ON e.id=m.employee_id
       WHERE m.project_id=? AND m.employee_id=?`,
    )
    .get(projectId, employeeId)
  ensure(member, 'Choose a member of this game.')
  if (member.manual_status === status) return false
  db.prepare('UPDATE memberships SET manual_status=? WHERE project_id=? AND employee_id=?').run(
    status,
    projectId,
    employeeId,
  )
  const message = status
    ? 'Set manual status for ' + member.name + ' to ' + status + '.'
    : 'Cleared manual status for ' + member.name + '.'
  log(db, projectId, employeeId, message)
  return true
}

function assign(db: DatabaseSync, projectId: string, action: Row) {
  exact(action, 'type', 'revision', 'departmentId', 'employeeId', 'managerId', 'role', 'allocation')
  const employeeId = id(action.employeeId)
  const managerId = action.managerId === null ? null : id(action.managerId)
  const role = text(action.role, 'project role', 80, true)
  const { allocation } = action
  ensure(
    typeof allocation === 'number' &&
      Number.isInteger(allocation) &&
      allocation >= 0 &&
      allocation <= 100,
    'Allocation must be a whole percentage between 0 and 100.',
  )
  const byId = new Map(roster(db, projectId).map((m) => [m.employeeId, m]))
  const member = byId.get(employeeId)
  ensure(member, 'Choose a member of this game.')
  const list = groups(db, projectId)
  const next = action.departmentId === null ? null : department(list, action.departmentId)
  const previous = list.find((d) => d.id === member.departmentId)
  if (previous?.id !== next?.id) {
    ensure(
      !db.prepare('SELECT 1 FROM tasks WHERE project_id=? AND owner_id=?').get(projectId, employeeId),
      'Reassign or unassign owned tasks in Game Build before changing departments.',
    )
  }
  const seen = new Set([employeeId])
  for (let current = managerId; current !== null;) {
    ensure(!seen.has(current), 'Employees cannot report to themselves or form a reporting cycle.')
    seen.add(current)
    const manager = byId.get(current)
    ensure(manager, 'Choose a manager on this team.')
    current = manager.managerId
  }
  const name = employee(db, employeeId).name
  if (previous?.leadId === employeeId && previous.id !== next?.id) {
    db.prepare('DELETE FROM department_leads WHERE project_id=? AND department_id=?').run(
      projectId,
      previous.id,
    )
    log(db, projectId, employeeId, name + ' stepped down as lead of ' + previous.name + '.')
  }
  db.prepare(
    'UPDATE memberships SET department_id=?,role=?,allocation=? WHERE project_id=? AND employee_id=?',
  ).run(next?.id ?? null, role, allocation, projectId, employeeId)
  if (managerId === null) {
    db.prepare('DELETE FROM reporting_lines WHERE project_id=? AND employee_id=?').run(
      projectId,
      employeeId,
    )
  } else {
    db.prepare(
      `INSERT INTO reporting_lines(id,project_id,employee_id,manager_id) VALUES(?,?,?,?)
      ON CONFLICT(project_id,employee_id) DO UPDATE SET manager_id=excluded.manager_id`,
    ).run(randomUUID(), projectId, employeeId, managerId)
  }
  const transfer =
    previous?.id === next?.id
      ? ''
      : ' Moved from ' +
        (previous?.name ?? 'unassigned') +
        ' to ' +
        (next?.name ?? 'unassigned') +
        '.'
  const manager =
    managerId === member.managerId
      ? ''
      : managerId
        ? ' Reports to ' + employee(db, managerId).name + '.'
        : ' Manager cleared.'
  log(
    db,
    projectId,
    employeeId,
    name + ' · ' + role + ' (' + allocation + '%).' + transfer + manager,
  )
}

function mutate(db: DatabaseSync, projectId: string, action: Row) {
  switch (action.type) {
    case 'create': {
      exact(action, 'type', 'revision', 'profile', 'join')
      ensure(typeof action.join === 'boolean', 'Choose whether to join this team.')
      const p = profile(action.profile)
      ensure(
        Number(db.prepare('SELECT count(*) AS total FROM employees').get()?.total) < directoryLimit,
        'The directory holds up to ' + directoryLimit + ' employees.',
      )
      const employeeId = randomUUID()
      db.prepare(addEmployee).run({ id: employeeId, ...p })
      if (action.join) {
        recruit(db, projectId, employeeId, p.role)
        placeRecruits(db, projectId, new Set([employeeId]))
      }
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
    case 'recruitToDepartment':
    case 'remove':
    case 'archive':
    case 'restore':
      return changeEmployee(db, projectId, action)
    case 'addDepartment':
    case 'editDepartment':
    case 'moveDepartment':
    case 'retireDepartment':
      return changeDepartment(db, projectId, action)
    case 'lead':
      return changeLead(db, projectId, action)
    case 'assign':
      return assign(db, projectId, action)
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
    if (action.type === 'status') {
      if (!changeStatus(db, projectId, action)) return snapshot(db, projectId)
    } else if (action.type === 'seat') {
      const team = snapshot(db, projectId)
      const move = seatEmployee(db, projectId, team, action)
      if (!move) return team
      const name = employee(db, move.employeeId).name
      log(
        db,
        projectId,
        move.employeeId,
        move.desk === null
          ? name + ' left their desk.'
          : name + ' moved to desk ' + (move.desk + 1) + '.',
      )
    } else if (action.type === 'autoSeat') {
      exact(action, 'type', 'revision')
      const team = snapshot(db, projectId)
      if (!arrangeDesks(db, projectId, team, false)) return team
      log(db, projectId, null, 'Arranged desks by department.')
    } else if (action.type === 'fillDepartments') {
      exact(action, 'type', 'revision')
      const current = snapshot(db, projectId)
      if (!applyStaffing(db, projectId, current, missingPlan(current))) return current
    } else mutate(db, projectId, action)
    bumpTeamRevision(db)
  }
  return snapshot(db, projectId)
}
