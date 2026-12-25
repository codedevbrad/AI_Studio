import { expect, it } from 'vitest'
import { filtered, initialFilters, roster } from '../src/renderer/src/features/team/people'
import type { TeamSnapshot } from '../src/shared/team'

const team: TeamSnapshot = {
  revision: 0,
  employees: Array.from({ length: 10 }, (_, i) => ({
    id: String(i),
    name: 'Staff ' + i,
    role: 'Designer',
    archived: i === 9,
    specialisation: i === 1 ? 'Landscapes' : 'UI',
    seniority: '',
    responsibilities: '',
    personality: '',
    colour: '#aceace',
  })),
  members: Array.from({ length: 8 }, (_, i) => ({
    id: 'm' + i,
    employeeId: String(i),
    role: i === 1 ? 'World artist' : 'Designer',
    otherAllocation: 0,
    status: null,
    allocation: i === 1 ? 50 : i === 2 ? 100 : 0,
    departmentId: i === 1 ? 'art' : null,
    managerId: null,
    desk: i === 1 ? 0 : null,
  })),
  departments: [
    { id: 'art', name: 'World Art', description: '', icon: '', colour: '#aaccff', leadId: '1' },
  ],
  leadId: '0',
  history: [],
}

it('separates the game roster, studio directory and archived people', () => {
  const rows = roster(team, 'team')
  expect(rows).toHaveLength(8)
  expect(roster(team, 'archived').map((r) => r.employee.id)).toEqual(['9'])
  const shared = roster(team, 'directory')
  expect(shared).toHaveLength(9)
  expect(shared[1]?.role).toBe('Designer')
  expect(rows[1]?.role).toBe('World artist')
  expect(
    filtered(shared, '', { ...initialFilters, availability: 'Not on team' }).map(
      (r) => r.employee.id,
    ),
  ).toEqual(['8'])
})

it('searches names, specialisations and either role without changing the original profiles', () => {
  const rows = roster(team, 'team')
  for (const search of ['  STAFF 1', 'landscapes', 'World ARTIST']) {
    expect(filtered(rows, search, initialFilters).map((r) => r.employee.id)).toEqual(['1'])
  }
  expect(filtered(rows, 'Designer', initialFilters)).toHaveLength(8)
  expect(team.employees[1]?.role).toBe('Designer')
})

it('combines all five filters, including occupied desk zero and dual leadership', () => {
  const rows = roster({ ...team, leadId: '1' }, 'team')
  for (const leadership of ['Project lead', 'Department lead']) {
    const selection = filtered(rows, '', {
      department: 'art',
      availability: 'Partly allocated',
      leadership,
      seating: 'Seated',
      role: 'World artist',
    })
    expect(selection.map((r) => r.employee.id)).toEqual(['1'])
  }
  expect(filtered(rows, 'Staff 1', { ...initialFilters, seating: 'Unseated' })).toHaveLength(0)
  expect(
    filtered(rows, '', { ...initialFilters, availability: 'Fully allocated' }).map(
      (r) => r.employee.id,
    ),
  ).toEqual(['2'])
  expect(
    filtered(rows, '', { ...initialFilters, leadership: 'Non-lead', department: 'none' }),
  ).toHaveLength(7)
})
