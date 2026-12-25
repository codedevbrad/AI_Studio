import { expect, it } from 'vitest'
import type { TeamSnapshot } from '../src/shared/team'
import { seatPlan, requiredDesks, deskLabel } from '../src/shared/seating'
import { presets, workforce } from '../src/shared/workforce'
import { occupiedDesks, groupLabels } from '../src/renderer/src/features/studio/loft/occupancy'
import { cycle, defaultView } from '../src/renderer/src/features/studio/loft/layout'

function roster(n: number): TeamSnapshot {
  const employees = Array.from({ length:n }, (_,i) => ({
    ...workforce[i%24]!.profile, id:String(i), archived:false,
  }))
  const members = employees.map((e,i) => ({
    id:'member-'+i, employeeId:e.id, departmentId:String(Math.floor(i/4)%12),
    role:e.role, managerId:null, allocation:0, desk:null,
  }))
  const departments = presets.map((d,i) => ({ ...d, id:String(i), leadId:null }))
  return { employees, members, departments, revision:1, history:[], leadId:null }
}

it.each([0,1,8,12,24,48,49])('shows every seated employee exactly once while cycling %i members', (n) => {
  const team = roster(n)
  const seats = seatPlan(team,false)
  for (const m of team.members) m.desk = seats.get(m.employeeId) ?? null
  const map = occupiedDesks(team)
  const count = requiredDesks(team)
  expect(map.size).toBe(Math.min(n,48))
  let camera = { ...defaultView,count }
  const seen = new Set<string>()
  for (let group=0;group<count/3;group++) {
    camera = cycle(camera,1)
    expect(camera.row).toBe(Math.floor(group/4))
    expect(camera.team).toBe(group%4)
    const label = groupLabels(map,camera.row)[camera.team]
    for (let index=0;index<3;index++) {
      const person = map.get(group*3+index)
      if (!person) continue
      expect(label).toContain(person.department)
      seen.add(person.employee.id)
    }
  }
  expect(seen.size).toBe(map.size)
  expect(cycle(camera,1)).toMatchObject({ row:0,team:0 })
  expect(deskLabel(47)).toBe('Floor 2 · Row 2 · Desk 48')
})

it('separates departments, numbers additional groups and skips archived profiles', () => {
  const team = roster(8)
  const seats = seatPlan(team,false)
  for (const m of team.members) m.desk = seats.get(m.employeeId)!
  expect(groupLabels(occupiedDesks(team),0)).toEqual([
    'Production 1','Production 2','Game Design 1','Game Design 2',
  ])
  team.employees[3]!.archived = true
  expect(groupLabels(occupiedDesks(team),0)[1]).toBe('Vacant 2')
  expect(occupiedDesks(team).has(3)).toBe(false)
})
