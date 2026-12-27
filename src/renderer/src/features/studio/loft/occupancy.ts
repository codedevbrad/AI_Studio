import type { EmployeeState } from '../../../../../shared/activity-state'
import type { Employee, ManualStatus, TeamSnapshot } from '../../../../../shared/team'
import { groupSize, rowSize } from '../../../../../shared/seating'

export type Occupants = Map<number, {
  employee: Employee
  department: string
  status: ManualStatus | null
  state?: EmployeeState
}>

export function occupiedDesks(
  team?: TeamSnapshot,
  states?: ReadonlyMap<string, EmployeeState>,
): Occupants {
  const desks: Occupants = new Map()
  if (!team) return desks
  const profiles = new Map(team.employees.filter(p => !p.archived).map(p => [p.id, p]))
  const departments = new Map(team.departments.map(d => [d.id, d.name]))
  for (const member of team.members) {
    const employee = profiles.get(member.employeeId)
    if (!employee || member.desk === null) continue
    const department = departments.get(member.departmentId ?? '') ?? 'Unassigned'
    const state = states?.get(employee.id)
    desks.set(member.desk, { employee, department, status: member.status, ...(state && { state }) })
  }
  return desks
}

export function groupLabels(occupants: Occupants, row: number) {
  const labels = new Map<number, string[]>()
  for (const [desk, person] of occupants) {
    const bank = Math.floor(desk / groupSize)
    const names = labels.get(bank) ?? []
    if (!names.includes(person.department)) names.push(person.department)
    labels.set(bank, names)
  }
  const groupsPerRow = rowSize / groupSize
  return Array.from({ length: groupsPerRow }, (_, index) => {
    const bank = row * groupsPerRow + index
    const names = labels.get(bank)
    if (!names) return 'Vacant ' + (bank + 1)
    const title = names.join(' / ')
    const peers = [...labels.keys()].filter(key => labels.get(key)?.join(' / ') === title).sort((a,b) => a-b)
    return peers.length > 1 ? title + ' ' + (peers.indexOf(bank) + 1) : title
  })
}
