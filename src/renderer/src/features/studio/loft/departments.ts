import type { TeamSnapshot } from '../../../../../shared/team'
import { groupSize, rowSize } from '../../../../../shared/seating'
import { focus, type LoftView } from './layout'

export function officeDepartments(team: TeamSnapshot) {
  const departments = [...team.departments.map(({ id, name }) => ({ id, name })),
    { id: '', name: 'Unassigned' }]
  return departments.flatMap(({ id, name }) => {
    const members = team.members.filter(m => (m.departmentId ?? '') === id)
    if (!id && !members.length) return []
    const desks = members.flatMap(m => m.desk ?? []).sort((a,b) => a-b)
    return [{ id, name, desks, employees: members.map(m => m.employeeId) }]
  }).sort((a,b) => (a.desks[0] ?? Infinity) - (b.desks[0] ?? Infinity))
}

export function deskGroup(view: LoftView, desk: number, select = false) {
  const local = desk % rowSize
  return focus({ ...view, row: Math.floor(desk / rowSize) }, Math.floor(local / groupSize), select ? local : -1)
}

// Arrows follow the physical desks, even if one department occupies several
// groups or two departments share one. Never stop at an empty bank.
export function cycleOccupied(view: LoftView, desks: number[], direction: number) {
  if (!desks.length) return view
  const groups = [...new Set(desks.map(d => Math.floor(d / groupSize)))].sort((a,b) => a-b)
  const first = view.row * rowSize / groupSize
  const current = first + (view.team < 0 && direction < 0 ? 0 : view.team)
  const group = direction > 0
    ? groups.find(n => n > current) ?? groups[0]!
    : groups.findLast(n => n < current) ?? groups.at(-1)!
  return deskGroup(view, group * groupSize)
}
