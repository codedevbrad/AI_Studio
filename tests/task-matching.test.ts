import { expect, it } from 'vitest'
import type { Category } from '../src/shared/game-build'
import type { Skill, SkillSnapshot } from '../src/shared/skills'
import { capacityWarnings, recommendOwners, suggestReviewer } from '../src/shared/task-matching'
import type { Task } from '../src/shared/tasks'
import type { Membership, TeamSnapshot } from '../src/shared/team'

function roster(...roles: string[]): TeamSnapshot {
  const employees = roles.map((role, index) => ({
    id: String(index),
    name: role,
    role,
    archived: false,
    specialisation: '',
    seniority: '',
    responsibilities: '',
    personality: '',
    colour: '',
  }))
  const members: Membership[] = employees.map(({ id, role }) => ({
    id: 'm' + id,
    employeeId: id,
    role,
    departmentId: 'a',
    managerId: null,
    allocation: 50,
    otherAllocation: 0,
    status: null,
    desk: null,
  }))
  return {
    revision: 1,
    employees,
    members,
    history: [],
    leadId: null,
    departments: ['a', 'b'].map((id) => ({
      id,
      name: id,
      leadId: null,
      icon: '',
      description: '',
      colour: '',
    })),
  }
}

const empty: SkillSnapshot = { revision: 1, skills: [], identities: [], overrides: [] }
function skill(id: string, fields: Partial<Skill>): Skill {
  return {
    id,
    employees: [],
    archived: false,
    studio: false,
    versions: [
      {
        version: 1,
        at: '',
        name: id,
        description: '',
        discipline: '',
        instructions: 'Private skill text',
        tools: [],
        files: [],
      },
    ],
    ...fields,
  }
}

const task: Task = {
  id: 'current',
  number: 1,
  title: 'Foley pass',
  category: 'Audio',
  status: 'Planning',
  dependencies: [],
  position: 0,
  locked: false,
  hold: null,
  assignment: null,
  featureId: 'f',
  description: '',
  priority: 'Medium',
  dueDate: null,
  effortMinutes: null,
  tokenEstimate: null,
  subtasks: [],
  criteria: [],
  createdAt: '',
  updatedAt: '',
}
function assigned(
  id: string,
  ownerId: string,
  reviewerId: string,
  effortMinutes: number | null,
): Task {
  return {
    ...task,
    id,
    effortMinutes,
    status: 'Assigned',
    assignment: {
      ownerId,
      reviewerId,
      departmentId: 'a',
      skillIds: [],
      instructions: '',
      ownerName: '',
      reviewerName: '',
      departmentName: '',
      skills: [],
    },
  }
}

it('only recommends current, active members assigned to an existing department', () => {
  const team = roster('Editor', 'Archived', 'Unplaced', 'Moved', 'Outside')
  team.employees[1]!.archived = true
  team.members[2]!.departmentId = null
  team.members[3]!.departmentId = 'retired'
  team.members.pop()
  expect(recommendOwners(task, [], team, empty)).toMatchObject([
    { employeeId: '0', departmentId: 'a' },
  ])
})

const roles: Record<Category, string> = {
  Gameplay: 'Gameplay Programmer',
  Programming: 'Unreal Engineer',
  'World Design': 'Environment Artist',
  'Level Design': 'Level Designer',
  'Art & Assets': 'Prop Artist',
  'Artificial Intelligence': 'AI Engineer',
  Audio: 'Sound Designer',
  'UI & UX': 'UI Designer',
  Optimisation: 'Performance Analyst',
  'Testing & Bugs': 'QA Engineer',
}
it.each(Object.keys(roles) as Category[])('explains a profession match for %s', (category) => {
  const team = roster('Producer', roles[category])
  const [first] = recommendOwners({ ...task, category }, [], team, empty)
  expect(first?.employeeId).toBe('1')
  expect(first?.reasons).toContain(roles[category])
})

it('uses current roles, specialisms and skill names independently of the job title', () => {
  const team = roster('Editor', 'Editor')
  team.members[1]!.role = 'Audio Designer'
  expect(recommendOwners(task, [], team, empty)[0]?.employeeId).toBe('1')
  team.members[1]!.role = 'Editor'
  team.employees[1]!.specialisation = 'Spatial audio'
  expect(recommendOwners(task, [], team, empty)[0]?.employeeId).toBe('1')
  team.employees[1]!.specialisation = ''
  const library = { ...empty, skills: [skill('foley-production', { employees: ['1'] })] }
  expect(recommendOwners(task, [], team, library)[0]?.employeeId).toBe('1')
  team.members.reverse()
  expect(recommendOwners(task, [], team, empty)[0]?.employeeId).toBe('0')
})

it('resolves selected, archived, core, studio and game-scoped skills without leaking text', () => {
  const team = roster('UI Designer', 'Sound Designer')
  const library: SkillSnapshot = {
    ...empty,
    skills: [
      skill('sound-effects', { coreEmployees: ['1'] }),
      skill('shared', { studio: true }),
      skill('direct', { employees: ['0'] }),
      skill('special', { specialist: true }),
      skill('archived', { archived: true, employees: ['1'] }),
    ],
    overrides: [{ employeeId: '0', skillId: 'special', instructions: 'Private game notes' }],
  }
  const [suggested] = recommendOwners(task, [], team, library)
  expect(suggested?.reasons).toContain('Core skill · sound-effects')
  const matches = recommendOwners(task, [], team, library, [
    'shared',
    'direct',
    'special',
    'direct',
  ])
  expect(matches[0]?.employeeId).toBe('0')
  expect(matches[0]?.reasons).toContain('3/3 selected skills')
  expect(matches[1]?.reasons).toContain('1/3 selected skills')
  expect(matches[1]?.warnings).toContain('Missing selected skills')
  expect(JSON.stringify(matches)).not.toContain('Private')
  expect(recommendOwners(task, [], team, library, ['archived'])[0]?.reasons).toContain(
    '0/1 selected skills',
  )
})

it('counts other assignments and reviews once and sums only known owner effort', () => {
  const team = roster('Editor', 'Editor', 'Editor')
  const current = assigned(task.id, '0', '1', 200)
  const tasks = [
    current,
    assigned('x', '0', '1', 45),
    assigned('y', '0', '2', null),
    assigned('z', '1', '2', 10),
    { ...task, id: 'backlog' },
  ]
  const matches = recommendOwners(current, tasks, team, empty)
  expect(matches).toMatchObject([
    { employeeId: '2', assigned: 0, reviewing: 2, effortMinutes: 0 },
    { employeeId: '1', assigned: 1, reviewing: 1, effortMinutes: 10 },
    { employeeId: '0', assigned: 2, reviewing: 0, effortMinutes: 45 },
  ])
  expect(recommendOwners(current, [current, tasks[1]!], team, empty)[0]?.employeeId).toBe('2')
})

it('warns without filtering, preserves null status and never reports other game details', () => {
  const team = roster('Editor', 'Editor', 'Editor', 'Editor', 'Editor')
  team.members[0]!.status = 'offline'
  team.members[1]!.allocation = 0
  team.members[2]!.otherAllocation = 73
  team.members[3]!.otherAllocation = 50
  team.members[4]!.status = 'available'
  const matches = recommendOwners(task, [], team, empty)
  expect(matches.map((m) => m.employeeId)).toEqual(['4', '3', '2', '1', '0'])
  expect(matches[1]?.reasons).toContain('50% allocated · no status')
  expect(matches.map((m) => m.warnings)).toEqual([
    [],
    [],
    ['Over-allocated across games'],
    ['No allocation for this game'],
    ['Marked offline'],
  ])
  expect(JSON.stringify(matches)).not.toContain('73')
  expect(capacityWarnings({ ...team.members[0]!, status: 'blocked' })).toContain('Marked blocked')
})

it('suggests a distinct active lead in department, game, then other department order', () => {
  const team = roster('Owner', 'Lead', 'Project lead', 'Other lead')
  team.departments[0]!.leadId = '1'
  team.leadId = '2'
  team.members[2]!.departmentId = null
  team.members[3]!.departmentId = 'b'
  team.departments[1]!.leadId = '3'
  expect(suggestReviewer('0', team)).toBe('1')
  expect(suggestReviewer('1', team)).toBe('2')
  team.employees[1]!.archived = true
  expect(suggestReviewer('0', team)).toBe('2')
  team.leadId = '0'
  expect(suggestReviewer('0', team)).toBe('3')
  team.members.pop()
  expect(suggestReviewer('0', team)).toBeNull()
  expect(suggestReviewer('absent', team)).toBeNull()
})
