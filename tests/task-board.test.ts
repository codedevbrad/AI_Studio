import { expect, it } from 'vitest'
import type { BuildSnapshot, Feature } from '../src/shared/game-build'
import type { Task } from '../src/shared/tasks'
import {
  afterItem,
  emptyFilters,
  filteredTasks,
  laneItems,
  taskItems,
  taskTotals,
  unchanged,
} from '../src/renderer/src/features/tasks/task-board'

function feature(id: string, title: string, milestoneId: string | null): Feature {
  return {
    id,
    title,
    milestoneId,
    status: 'Planned',
    category: 'Gameplay',
    kind: 'Major feature',
    description: '',
    foundation: null,
  }
}

const build: BuildSnapshot = {
  projectId: 'test',
  version: 1,
  milestones: [
    {
      id: 'planning',
      title: 'Concept',
      description: '',
      foundation: true,
      approvedAt: '2026-01-02T00:00:00Z',
    },
    { id: 'slice', title: 'Vertical slice', description: '', foundation: false },
  ],
  features: [
    feature('brief', 'World brief', 'planning'),
    feature('locomotion', 'Movement', 'slice'),
    feature('independent', 'Sound effects', null),
  ],
  revisions: [],
  links: [],
}

function task(number: number, values: Partial<Task> = {}): Task {
  return {
    id: 'task-' + number,
    number,
    title: 'Tuning ' + number,
    locked: false,
    description: '',
    featureId: 'locomotion',
    priority: 'Medium',
    category: 'Gameplay',
    status: 'Backlog',
    assignment: null,
    position: number,
    hold: null,
    dependencies: [],
    criteria: [],
    subtasks: [],
    dueDate: null,
    effortMinutes: null,
    tokenEstimate: null,
    createdAt: '2026-01-02T01:00:00Z',
    updatedAt: '2026-01-02T01:00:00Z',
    ...values,
  }
}

const assigned = task(2, {
  title: 'Slide speed',
  description: 'Rebalance sprint acceleration',
  priority: 'High',
  status: 'Assigned',
  hold: { kind: 'Waiting', reason: 'Input mapping pending' },
  assignment: {
    ownerId: 'artist',
    ownerName: 'Ari',
    reviewerId: 'lead',
    reviewerName: 'Leo',
    departmentId: 'motion',
    departmentName: 'Animation',
    instructions: '',
    skills: [],
    skillIds: [],
  },
})

it('sorts by workflow then position and number without mutating the snapshot', () => {
  const source = [
    assigned,
    task(4, { position: 1 }),
    task(1, { position: 3 }),
    task(3, { position: 1 }),
  ]
  expect(taskItems(build, source).map((row) => row.number)).toEqual([
    'T-003',
    'T-004',
    'T-001',
    'T-002',
  ])
  expect(source.map((entry) => entry.number)).toEqual([2, 4, 1, 3])
})

it('combines every filter with multi-term search and matches owner or reviewer by identity', () => {
  const items = taskItems(build, [assigned, task(7)])
  const filters = {
    search: '  T-002  SPRINT   animation  ',
    milestone: 'slice',
    feature: 'locomotion',
    priority: 'High',
    department: 'motion',
    employee: 'lead',
    status: 'Assigned',
  }
  expect(filteredTasks(items, filters).map((item) => item.task)).toEqual([assigned])
  expect(filteredTasks(items, { ...filters, employee: 'artist' })).toHaveLength(1)
  expect(filteredTasks(items, { ...filters, status: 'Waiting' })).toHaveLength(1)
  for (const key of Object.keys(filters)) {
    expect(filteredTasks(items, { ...filters, [key]: 'missing' })).toHaveLength(0)
  }
})

it('counts holds without moving lanes and distinguishes closed work from project assignments', () => {
  const items = taskItems(build, [
    task(1, { featureId: 'brief', status: 'Completed' }),
    assigned,
    task(3, { featureId: 'independent', status: 'Cancelled' }),
    { ...assigned, id: 'review', number: 4, status: 'Internal review', hold: null },
    { ...assigned, id: 'approve', number: 5, status: 'Awaiting approval', hold: null },
  ])
  expect(laneItems(items, 'Assigned')[0]?.task).toBe(assigned)
  expect(taskTotals(items)).toEqual({ open: 3, held: 1, reviews: 2, completed: 1 })
  expect(laneItems(items, 'Completed')[0]?.locked).toBe(true)
  const independent = filteredTasks(items, {
    ...emptyFilters,
    milestone: 'independent',
    employee: 'unassigned',
  })
  expect(independent).toHaveLength(1)
  expect(independent[0]?.locked).toBe(false)
  expect(taskTotals(independent)).toEqual({ open: 0, held: 0, reviews: 0, completed: 0 })
})

it('uses the full dependency graph when the predecessor is hidden by filters', () => {
  const items = taskItems(build, [
    task(1),
    { ...assigned, dependencies: ['task-1'] },
    task(3, { dependencies: ['task-2'] }),
  ])
  const filtered = filteredTasks(items, {
    ...emptyFilters,
    status: 'Unmet dependencies',
    search: 'T-003',
  })
  expect(filtered).toHaveLength(1)
  expect(filtered[0]?.unmet).toBe(2)
  expect(taskTotals([])).toEqual({ open: 0, held: 0, reviews: 0, completed: 0 })
})

it('resolves insertion anchors against the entire column, including hidden neighbours', () => {
  const items = taskItems(build, [task(1), assigned, task(3, { priority: 'High' }), task(4)])
  const visible = filteredTasks(items, { ...emptyFilters, priority: 'Medium' })
  const item = visible[0]!
  expect(afterItem(items, item)).toBe('task-3')
  expect(afterItem(items, visible[1]!)).toBeNull()
  expect(unchanged(items, { item, to: 'Backlog', beforeId: 'task-3' })).toBe(true)
  expect(unchanged(items, { item, to: 'Backlog', beforeId: 'task-1' })).toBe(true)
  expect(unchanged(items, { item, to: 'Backlog', beforeId: null })).toBe(false)
  expect(unchanged(items, { item, to: 'Planning', beforeId: null })).toBe(false)
})
