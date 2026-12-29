import { expect, it } from 'vitest'
import { manualStatuses, type TeamSnapshot } from '../src/shared/team'
import { seatPlan, requiredDesks, deskLabel } from '../src/shared/seating'
import { presets, workforce } from '../src/shared/workforce'
import { occupiedDesks, groupLabels } from '../src/renderer/src/features/studio/loft/occupancy'
import { deskActivity, pose, sampleState } from '../src/renderer/src/features/studio/loft/motion'
import { cycle, defaultView } from '../src/renderer/src/features/studio/loft/layout'

import { officeDepartments, cycleOccupied } from '../src/renderer/src/features/studio/loft/departments'

it('keeps one department per ID and skips empty banks across both floors', () => {
  const team = roster(6)
  ;[0,1,12,13,14,47].forEach((desk,i) => { team.members[i]!.desk = desk })
  const groups = officeDepartments(team)
  expect(groups[0]?.desks).toEqual([0,1,12,13])
  expect(groups[1]?.desks).toEqual([14,47])
  const desks = groups.flatMap(g => g.desks)
  const first = cycleOccupied({ ...defaultView, count:48 },desks,1)
  const next = cycleOccupied(first,desks,1)
  expect(next).toMatchObject({ row:1,team:0 })
  expect(cycleOccupied(next,desks,-1)).toEqual(first)
  const last = cycleOccupied(first,desks,-1)
  expect(last).toMatchObject({ row:3,team:3 })
  expect(cycleOccupied(last,desks,1)).toEqual(first)
  expect(cycleOccupied(first,[],1)).toEqual(first)
})

function roster(n: number): TeamSnapshot {
  const employees = Array.from({ length:n }, (_,i) => ({
    ...workforce[i%workforce.length]!.profile, id:String(i), archived:false,
  }))
  const members = employees.map((e,i) => ({
    id:'member-'+i, employeeId:e.id, departmentId:String(Math.floor(i/4)%presets.length),
    role:e.role, managerId:null, allocation:0, otherAllocation:0, status:null, desk:null,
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

it('keeps eight manual desk poses distinct on a paused frame and idles without a status', () => {
  const team = roster(1)
  const member = team.members[0]!
  member.desk = 47
  member.allocation = 100
  member.otherAllocation = 50
  const postures = new Set<string>()
  for (const status of [...manualStatuses, null]) {
    member.status = status
    const occupant = occupiedDesks(team).get(47)!
    expect(occupant.status).toBe(status)
    const activity = deskActivity(47,0,false,occupant.status)
    const frame = pose(47,0,activity)
    if (!status) expect(activity).toBe('idle')
    expect(['type','mouse'].includes(frame.activity)).toBe(status === 'working')
    postures.add([frame.lean, frame.rise, frame.reach, frame.wrist].join(','))
  }
  expect(postures.size).toBe(9)
})

it('previews gestures separately from declared status and restores it when preview ends', () => {
  const team = roster(1)
  const member = team.members[0]!
  member.desk = 0
  member.status = 'offline'
  const before = structuredClone(team)
  const occupant = occupiedDesks(team).get(0)!
  for (const time of [0, 8, 19, 25, 31]) {
    expect(deskActivity(0,time,true,occupant.status)).toBe(sampleState(0,time))
    expect(deskActivity(0,time,false,occupant.status)).toBe('rest')
  }
  expect(team).toEqual(before)
})
