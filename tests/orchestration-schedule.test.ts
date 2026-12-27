import { expect, it } from 'vitest'
import {
  candidate,
  schedule,
  simulationLimit,
  studioLimit,
  type Candidate,
} from '../src/main/orchestration/schedule'
import type { RunRecord } from '../src/shared/runs'
import type { Task, TaskSnapshot } from '../src/shared/tasks'
import { manualStatuses, type TeamSnapshot } from '../src/shared/team'

function fixture() {
  const employees = ['owner', 'reviewer', 'lead', 'director'].map((id) => ({
    id,
    name: id,
    role: id,
    archived: false,
    specialisation: '',
    seniority: '',
    responsibilities: '',
    personality: '',
    colour: '',
  }))
  const team: TeamSnapshot = {
    employees,
    leadId: 'director',
    revision: 3,
    history: [],
    departments: [
      { id: 'art', name: 'Art', leadId: 'lead', icon: '', colour: '', description: '' },
    ],
    members: employees.map(({ id }) => ({
      id: 'm-' + id,
      employeeId: id,
      departmentId: id === 'director' ? null : 'art',
      managerId: null,
      role: id,
      allocation: 0,
      otherAllocation: 0,
      status: null,
      desk: null,
    })),
  }
  const task: Task = {
    id: 'task',
    featureId: 'feature',
    number: 1,
    status: 'Assigned',
    locked: false,
    title: 'Sky',
    description: 'Check palette.',
    category: 'Art & Assets',
    priority: 'High',
    assignment: {
      ownerId: 'owner',
      reviewerId: 'reviewer',
      departmentId: 'art',
      ownerName: 'Owner',
      reviewerName: 'Reviewer',
      departmentName: 'Art',
      skillIds: [],
      skills: [],
      instructions: '',
    },
    dueDate: null,
    tokenEstimate: null,
    effortMinutes: null,
    createdAt: '',
    updatedAt: '',
    position: 0,
    hold: null,
    dependencies: [],
    criteria: [],
    subtasks: [],
  }
  const tasks: TaskSnapshot = { projectId: 'game', version: 2, tasks: [task], history: [] }
  const at = '2026-01-01T00:00:00.000Z'
  const run: RunRecord = {
    id: 'run',
    projectId: 'game',
    taskId: task.id,
    employeeId: 'owner',
    reviewerId: 'reviewer',
    departmentId: 'art',
    leadId: 'lead',
    title: task.title,
    number: task.number,
    owner: 'Owner',
    reviewer: 'Reviewer',
    lead: 'Lead',
    state: 'queued',
    source: 'simulation',
    revision: 'current',
    inputs: [],
    outputs: [],
    tools: [],
    scope: 'read-only',
    minutes: 20,
    createdAt: at,
    updatedAt: at,
    startedAt: null,
    approvedAt: at,
    sessionId: null,
    turnId: null,
    reason: '',
    events: [],
  }
  const check = (changes: Partial<RunRecord> = {}) =>
    candidate({ ...run, ...changes }, team, tasks, 'current').blocker
  return { task, tasks, team, run, check }
}

function slot(id: string, employeeId = id, ...resources: string[]): Candidate {
  return { id, projectId: 'game', employeeId, resources, blocker: null }
}

it('preserves queue order, skips blocked work and enforces normal and synthetic limits', () => {
  const queue = Array.from({ length: 19 }, (_, i) => slot('run-' + i))
  queue[0]!.blocker = 'Review the handoff.'
  const request = { queue, active: [], paused: false, limit: studioLimit }
  const original = structuredClone(request)
  const result = schedule(request)
  expect(result.starts).toEqual(['run-1', 'run-2'])
  expect(result.waiting['run-0']).toBe('Review the handoff.')
  expect(result.waiting['run-3']).toMatch(/limit/i)
  expect(schedule({ ...request, paused: true }).starts).toEqual([])
  expect(schedule({ ...request, limit: 0 }).starts).toEqual([])
  expect(schedule({ ...request, limit: Number.NaN }).starts).toEqual([])
  expect(schedule({ ...request, limit: 99 }).starts).toHaveLength(16)
  expect(simulationLimit).toBe(16)
  expect(schedule(request)).toEqual(result)
  expect(request).toEqual(original)
})

it('reserves employees and shared assets in the same pass without disclosing another game', () => {
  const active = [
    { ...slot('private-id', 'busy', 'shared/SECRET.uasset'), projectId: 'private-game' },
  ]
  const queue = [
    slot('one', 'busy'),
    slot('two', 'artist', 'shared\\secret.uasset'),
    slot('three', 'artist', 'shared/Stone.uasset'),
    slot('four', 'artist'),
    slot('five', 'audio', 'SHARED/stone.uasset'),
    slot('six', 'audio', 'shared/Stone.wav'),
  ]
  const result = schedule({ active, queue, paused: false, limit: 3 })
  expect(result.starts).toEqual(['three', 'six'])
  expect(result.waiting.one).toMatch(/employee/i)
  expect(result.waiting.two).toMatch(/resource/i)
  expect(result.waiting.four).toMatch(/employee/i)
  expect(result.waiting.five).toMatch(/resource/i)
  expect(JSON.stringify(result)).not.toMatch(/private|secret|shared\/|artist|audio/i)
})

it('recovers queued duplicates without double-counting reservations or restarting an active ID', () => {
  const a = slot('a'),
    b = slot('b'),
    c = slot('c')
  const request = { active: [a, a], queue: [a, b, b, c], paused: false, limit: 2 }
  expect(schedule(request).starts).toEqual(['b'])
  expect(schedule({ ...request, active: [a, b] }).starts).toEqual([])
  expect(schedule({ ...request, active: [b], queue: [b, c] }).starts).toEqual(['c'])
})

it('admits only a fresh approval with its exact task, assignment and roster', () => {
  const { check, task, team, tasks } = fixture()
  expect(check()).toBeNull()
  for (const state of [
    'proposed',
    'running',
    'stopping',
    'interrupted',
    'cancelled',
    'delivered',
  ] as const)
    expect(check({ state })).toBeTruthy()
  expect(check({ approvedAt: null })).toBeTruthy()
  expect(check({ sessionId: 'old' })).toMatch(/reconcile/i)
  expect(check({ revision: 'stale' })).toMatch(/scope/i)
  expect(check({ projectId: 'elsewhere' })).toBeTruthy()
  expect(check({ employeeId: 'other' })).toBeTruthy()
  expect(check({ reviewerId: 'other' })).toBeTruthy()
  expect(check({ departmentId: 'other' })).toBeTruthy()
  task.status = 'In progress'
  expect(check()).toBeNull()
  team.employees[1]!.archived = true
  expect(check()).toBeTruthy()
  team.employees[1]!.archived = false
  task.locked = true
  expect(check()).toBeTruthy()
  task.locked = false
  tasks.tasks = []
  expect(check()).toBeTruthy()
})

it('waits for holds, missing prerequisites and reopened transitive dependencies', () => {
  const { task, tasks, check } = fixture()
  task.hold = { kind: 'Waiting', reason: 'Private detail' }
  expect(check()).toMatch(/hold/i)
  task.hold = null
  task.dependencies = ['middle']
  expect(check()).toMatch(/prerequisite/i)
  const middle: Task = {
    ...task,
    id: 'middle',
    status: 'Completed',
    assignment: null,
    dependencies: ['first'],
  }
  const first: Task = { ...middle, id: 'first', dependencies: [] }
  tasks.tasks.push(first, middle)
  expect(check()).toBeNull()
  first.status = 'Planning'
  expect(check()).toMatch(/prerequisite/i)
})

it('routes through department or project leads and falls back to a reviewer only when no lead exists', () => {
  const { team, check } = fixture()
  team.members[2]!.status = 'blocked'
  expect(check()).toMatch(/lead/i)
  team.departments[0]!.leadId = null
  expect(check()).toMatch(/lead/i)
  expect(check({ leadId: 'director' })).toBeNull()
  team.members[3]!.status = 'offline'
  expect(check({ leadId: 'director' })).toMatch(/lead/i)
  team.leadId = null
  expect(check({ leadId: null })).toBeNull()
  team.members[1]!.status = 'error'
  expect(check({ leadId: null })).toMatch(/reviewer/i)
})

it('checks manual overrides and capacity using only aggregate allocation from other games', () => {
  const { team, check } = fixture()
  const owner = team.members[0]!
  for (const status of manualStatuses) {
    owner.status = status
    expect(check() === null).toBe(status === 'available')
  }
  owner.status = null
  owner.otherAllocation = 100
  expect(check()).toMatch(/capacity/i)
  owner.otherAllocation = 70
  owner.allocation = 30
  expect(check()).toBeNull()
  owner.allocation = 31
  expect(check()).toMatch(/capacity/i)
})
