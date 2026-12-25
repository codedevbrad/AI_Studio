import type { Employee } from './team'
import { presets, workforce } from './workforce.ts'

export interface StaffingPlan {
  revision: number
  groups: { department: string; employeeIds: string[] }[]
}

export interface WorkforceSnapshot {
  revision: number
  employees: Employee[]
}

const discipline = new Map(workforce.map((item) => [item.id, item.department]))

export function availableFor(department: string, employees: Employee[], taken: Set<string>) {
  const free = employees.filter((employee) => !employee.archived && !taken.has(employee.id))
  const matches = (employee: Employee) => discipline.get(employee.id) === department
  return [...free.filter(matches), ...free.filter((e) => !matches(e))]
}

export function defaultStaffing(employees: Employee[], revision: number): StaffingPlan {
  const active = new Set(employees.filter((e) => !e.archived).map((e) => e.id))
  const taken = new Set<string>()
  // Reserve specialists for their own departments before filling any gaps.
  const groups = presets.map(({ name }) => {
    const match = workforce.find((entry) => entry.department === name && active.has(entry.id))
    if (match) taken.add(match.id)
    return { department: name, employeeIds: match ? [match.id] : [] }
  })
  for (const group of groups) {
    if (group.employeeIds.length) continue
    const spare = availableFor(group.department, employees, taken)[0]
    if (spare) {
      taken.add(spare.id)
      group.employeeIds.push(spare.id)
    }
  }
  return { revision, groups }
}
