import type { TeamSnapshot, Department } from '../../shared/team'
import {
  availableFor,
  defaultStaffing,
  type StaffingPlan,
  type WorkforceSnapshot,
} from '../../shared/staffing.ts'
import { presets, workforce } from '../../shared/workforce.ts'

export class TeamError extends Error {}

export function ensure(value: unknown, message: string): asserts value {
  if (!value) throw new TeamError(message)
}

export type Row = Record<string, unknown>

export function record(value: unknown): asserts value is Row {
  ensure(
    value !== null && typeof value === 'object' && !Array.isArray(value),
    'Expected team details.',
  )
}

export function exact(value: Row, ...keys: string[]) {
  ensure(
    Object.keys(value).length === keys.length && keys.every((k) => Object.hasOwn(value, k)),
    'Unexpected team fields.',
  )
}

export function id(value: unknown): string {
  ensure(
    typeof value === 'string' && /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(value),
    'Invalid team ID.',
  )
  return value
}

export const departmentLimit = 100

export function departmentKey(name: string) {
  return name.trim().normalize('NFC').toLowerCase()
}

export function namedDepartment(departments: Department[], name: string) {
  const key = departmentKey(name)
  return departments.find((d) => departmentKey(d.name) === key)
}

// Normalize a renderer plan into a detached value. It authorizes only the
// ordered presets and the active identities from this exact directory revision.
export function checkedPlan(directory: WorkforceSnapshot, input?: unknown): StaffingPlan {
  const { revision } = directory
  const active = directory.employees.filter((e) => !e.archived)
  const plan = input === undefined ? defaultStaffing(active, revision) : input
  record(plan)
  exact(plan, 'revision', 'groups')
  ensure(
    plan.revision === revision,
    'The workforce changed. Refresh the staffing preview before creating this game.',
  )
  const requested = plan.groups
  ensure(
    Array.isArray(requested) &&
      requested.length === presets.length &&
      Object.keys(requested).length === requested.length,
    'Choose at least one employee for each department.',
  )
  const free = new Set(active.map((e) => e.id))
  const groups = presets.map(({ name }, index) => {
    const group: unknown = requested[index]
    record(group)
    exact(group, 'department', 'employeeIds')
    ensure(group.department === name, 'Use the default departments in preset order.')
    ensure(
      Array.isArray(group.employeeIds) &&
        group.employeeIds.length > 0 &&
        group.employeeIds.length <= active.length &&
        Object.keys(group.employeeIds).length === group.employeeIds.length,
      'Choose at least one active employee per department.',
    )
    const employeeIds: string[] = []
    for (const key of group.employeeIds) {
      const employeeId = id(key)
      ensure(free.delete(employeeId), 'Choose distinct active employees for this team.')
      employeeIds.push(employeeId)
    }
    return { department: name, employeeIds }
  })
  return { revision, groups }
}

// Keep every membership, including unassigned staff. An existing member fills
// a vacant lead position before recruiting someone from the directory.
export function missingPlan(team: TeamSnapshot): StaffingPlan {
  const taken = new Set(team.members.map((m) => m.employeeId))
  let count = team.departments.length
  const groups = presets.map(({ name }) => {
    const current = namedDepartment(team.departments, name)
    if (!current) count++
    const leadId =
      current?.leadId ??
      (current ? team.members.find((m) => m.departmentId === current.id)?.employeeId : null)
    return { department: name, employeeIds: leadId ? [leadId] : [] }
  })
  ensure(
    count <= departmentLimit,
    'Retire unused departments to make room for the missing presets.',
  )
  const active = team.employees.filter((e) => !e.archived)
  const specialties = new Map(workforce.map((entry) => [entry.id, entry.department]))
  // Reserve specialists for their own vacancies before considering substitutes.
  for (const specialistsOnly of [true, false]) {
    for (const group of groups) {
      if (group.employeeIds.length) continue
      const next = availableFor(group.department, active, taken).find(
        (e) => !specialistsOnly || specialties.get(e.id) === group.department,
      )
      if (next) {
        group.employeeIds.push(next.id)
        taken.add(next.id)
      }
    }
  }
  ensure(
    groups.every((g) => g.employeeIds.length),
    'Create or restore more employees to fill the missing departments without moving anyone.',
  )
  for (const person of workforce) {
    if (taken.has(person.id) || !active.some((e) => e.id === person.id)) continue
    const group = groups.find((g) => g.department === person.department)!
    group.employeeIds.push(person.id)
    taken.add(person.id)
  }
  return { revision: team.revision, groups }
}
