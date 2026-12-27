import { it, expect } from 'vitest'
import { taskProgress } from '../src/shared/task-progress'
import type { Task, TaskStatus } from '../src/shared/tasks'

function item(
  id: string,
  featureId: string,
  status: TaskStatus,
  dependencies: string[] = [],
): Task {
  return {
    id,
    featureId,
    status,
    dependencies,
    title: id,
    number: 1,
    description: '',
    priority: 'Medium',
    category: 'Gameplay',
    dueDate: null,
    effortMinutes: null,
    tokenEstimate: null,
    criteria: [],
    subtasks: [],
    locked: false,
    hold: null,
    assignment: null,
    position: 0,
    createdAt: '',
    updatedAt: '',
  }
}
it('keeps feature decisions manual when no work is required', () => {
  expect(taskProgress([], ['a'])).toEqual({
    total: 0,
    completed: 0,
    cancelled: 0,
    atRisk: 0,
    ready: true,
  })
  expect(
    taskProgress([item('1', 'a', 'Cancelled', ['2']), item('2', 'b', 'Assigned')], ['a']),
  ).toEqual({ total: 0, completed: 0, cancelled: 1, atRisk: 0, ready: true })
})
it('counts each required task once, including held and review work, in the current scope', () => {
  const tasks = [
    item('1', 'a', 'Completed'),
    item('2', 'a', 'Cancelled'),
    item('3', 'b', 'Awaiting approval'),
    item('4', 'independent', 'Planning'),
    item('5', 'b', 'Assigned'),
  ]
  tasks[4]!.hold = { kind: 'Waiting', reason: 'Art' }
  expect(taskProgress(tasks, ['a', 'b', 'a'])).toEqual({
    total: 3,
    completed: 1,
    cancelled: 1,
    atRisk: 0,
    ready: false,
  })
  expect(taskProgress(tasks, ['a']).ready).toBe(true)
  expect(taskProgress(tasks, ['independent']).total).toBe(1)
})
it('retains completed counts but requires outstanding prerequisites across features to be resolved', () => {
  const tasks = [item('1', 'a', 'Completed', ['2']), item('2', 'b', 'Completed', ['3'])]
  const scope = new Set(['a'])
  for (const status of ['Cancelled', 'Planning', 'Completed'] as const) {
    const state = taskProgress([...tasks, item('3', 'c', status)], scope)
    expect(state).toEqual({
      total: 1,
      completed: 1,
      cancelled: 0,
      atRisk: status === 'Completed' ? 0 : 1,
      ready: status === 'Completed',
    })
  }
  expect(taskProgress(tasks, scope).ready).toBe(false)
})
