import { it, expect } from 'vitest'
import { parseTaskAction } from '../src/main/tasks/validation'
import {
  dependencyError,
  holdError,
  transitionError,
  unmetDependencies,
  transitions,
} from '../src/shared/task-workflow'
import type { Task, TaskStatus } from '../src/shared/tasks'
import { randomUUID } from 'node:crypto'

function item(id: string, status: TaskStatus, dependencies: string[] = []): Task {
  return {
    id,
    featureId: 'f',
    number: 1,
    title: 'Test',
    position: 0,
    locked: false,
    description: 'Test room',
    category: 'Gameplay',
    priority: 'Medium',
    dueDate: null,
    effortMinutes: null,
    tokenEstimate: null,
    subtasks: [],
    criteria: [],
    status,
    dependencies,
    hold: null,
    createdAt: '',
    updatedAt: '',
    assignment: {
      ownerId: 'a',
      reviewerId: 'b',
      departmentId: 'c',
      ownerName: 'A',
      reviewerName: 'B',
      departmentName: 'C',
      skillIds: [],
      skills: [],
      instructions: '',
    },
  }
}

it('deduplicates unmet dependencies across a diamond and does not block unrelated tasks', () => {
  const a = item('a', 'Planning'),
    b = item('b', 'Completed', ['a']),
    c = item('c', 'Completed', ['a']),
    d = item('d', 'Assigned', ['b', 'c'])
  const tasks = [d, c, b, a]
  expect(unmetDependencies(d, tasks)).toEqual([a])
  expect(transitionError(d, tasks, 'In progress', '')).toMatch(/prerequisites/)
  expect(transitionError(item('e', 'Assigned'), tasks, 'In progress', '')).toBeNull()
  expect(dependencyError(a, tasks, ['d'])).toMatch(/cycle/)
  expect(dependencyError(a, tasks, ['x'])).toMatch(/game/)
  expect(dependencyError(a, tasks, ['a'])).toMatch(/itself/)
})

it('respects manual holds, review checklists and explicit decisions', () => {
  const held = { ...item('a', 'In progress'), hold: { kind: 'Waiting' as const, reason: 'Input' } }
  expect(holdError(held, 'Blocked', '  ')).toBeTruthy()
  expect(transitionError(held, [held], 'Internal review', '')).toMatch(/hold/)
  expect(transitionError(held, [held], 'Assigned', 'Scope')).toBeNull()
  expect(
    transitionError(
      { ...held, hold: null, criteria: [{ text: 'Gate', done: false }] },
      [],
      'Internal review',
      '',
    ),
  ).toMatch(/criteria/)
  for (const stage of ['Internal review', 'Awaiting approval'] as const)
    expect(transitionError(item('a', stage), [], 'In progress', '')).toMatch(/reason/)
  expect(transitions({ ...item('a', 'Cancelled'), description: '' })).toEqual(['Backlog'])
  expect(transitionError(item('a', 'Planning'), [], 'Completed', 'Skip')).toBeTruthy()
  expect(transitionError(item('a', 'Assigned'), [], 'Cancelled', '')).toMatch(/reason/)
})

it('accepts only bounded, typed workflow requests without desktop-owned fields', () => {
  const base = { version: 0, id: randomUUID(), reason: '' }
  const transition = { ...base, type: 'transition', to: 'In progress' }
  expect(parseTaskAction(transition)).toEqual(transition)
  for (const bad of [
    { ...transition, actor: 'system' },
    { ...transition, to: 'Done' },
    { ...transition, reason: 'x'.repeat(501) },
    { ...base, type: 'hold', hold: 'Active' },
    { ...base, type: 'dependencies', dependencies: new Array(1) },
    { ...base, type: 'dependencies', dependencies: Array(101).fill(randomUUID()) },
  ])
    expect(() => parseTaskAction(bad)).toThrow()
})
