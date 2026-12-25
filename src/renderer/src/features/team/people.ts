import type { TeamSnapshot } from '../../../../shared/team'
import { workforce } from '../../../../shared/workforce'

// Studio disciplines describe the presets independently of this game's department assignments.
const disciplines = new Map<string, string>(workforce.map(({ id, department }) => [id, department]))

export type DirectoryView = 'team' | 'directory' | 'archived'

export function roster(team: TeamSnapshot, view: DirectoryView) {
  const members = new Map(team.members.map((m) => [m.employeeId, m]))
  const departments = new Map(team.departments.map((d) => [d.id, d]))
  return team.employees
    .filter((e) =>
      view === 'archived' ? e.archived : !e.archived && (view === 'directory' || members.has(e.id)),
    )
    .map((employee) => {
      const member = members.get(employee.id)
      const department = member?.departmentId ? departments.get(member.departmentId) : undefined
      const projectLead = team.leadId === employee.id
      const departmentLead = department?.leadId === employee.id
      const role = view === 'team' && member ? member.role : employee.role
      const availability = !member
        ? 'Not on team'
        : member.allocation === 0
          ? 'Unallocated'
          : member.allocation < 100
            ? 'Partly allocated'
            : 'Fully allocated'
      return {
        employee,
        member,
        role,
        department,
        projectLead,
        departmentLead,
        availability,
        discipline: disciplines.get(employee.id),
      }
    })
    .sort((a, b) => a.employee.name.localeCompare(b.employee.name))
}

export type DirectoryRow = ReturnType<typeof roster>[number]

export const initialFilters = {
  role: '',
  department: '',
  availability: '',
  leadership: '',
  seating: '',
}

export function filtered(rows: DirectoryRow[], search: string, filters: typeof initialFilters) {
  const query = search.trim().toLowerCase()
  return rows.filter(
    ({
      employee: e,
      member: m,
      department: d,
      discipline,
      availability,
      role,
      projectLead,
      departmentLead,
    }) =>
      (!query ||
        [e.name, e.role, m?.role, d?.name, discipline, e.specialisation, e.seniority].some(
          (value) => value?.toLowerCase().includes(query),
        )) &&
      (!filters.role || filters.role === role) &&
      (!filters.department || filters.department === (d?.id ?? 'none')) &&
      (!filters.availability || filters.availability === availability) &&
      (!filters.leadership ||
        (filters.leadership === 'Project lead'
          ? projectLead
          : filters.leadership === 'Department lead'
            ? departmentLead
            : !departmentLead && !projectLead)) &&
      (!filters.seating || filters.seating === (m?.desk == null ? 'Unseated' : 'Seated')),
  )
}
