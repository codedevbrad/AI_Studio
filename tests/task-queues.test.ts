import { expect, it } from 'vitest'
import {
  indexQueues,
  ownerEffort,
  queueRows,
  queueSize,
} from '../src/renderer/src/features/team/task-queues'
import type { Task, TaskSnapshot } from '../src/shared/tasks'

function task(id: string, fields: Partial<Task> = {}): Task {
  return {
    id,
    number: 1,
    position: 0,
    locked: false,
    title: id,
    description: 'Plan the sound effects',
    featureId: 'feature',
    category: 'Audio',
    priority: 'Medium',
    status: 'Assigned',
    dueDate: null,
    effortMinutes: null,
    tokenEstimate: null,
    subtasks: [],
    criteria: [],
    hold: null,
    dependencies: [],
    createdAt: '',
    updatedAt: '',
    assignment: {
      ownerId: 'a',
      reviewerId: 'b',
      departmentId: 'audio',
      ownerName: 'Owner',
      reviewerName: 'Reviewer',
      departmentName: 'Audio',
      skillIds: [],
      skills: [],
      instructions: '',
    },
    ...fields,
  }
}

function snapshot(...tasks: Task[]): TaskSnapshot {
  return { projectId: 'game', version: 1, tasks, history: [] }
}

it('keeps only open plans, independent of seating and manual status', () => {
  const first = task('first', { status: 'In progress' })
  const second = task('second', { status: 'Awaiting approval' })
  const review = task('review', {
    assignment: { ...first.assignment!, ownerId: 'b', reviewerId: 'a' },
    status: 'Internal review',
  })
  const data = snapshot(
    first,
    task('backlog', { status: 'Backlog', assignment: null }),
    task('complete', { status: 'Completed' }),
    task('cancelled', { status: 'Cancelled' }),
    review,
    second,
  )
  const { byEmployee } = indexQueues('game', data)
  expect(byEmployee.get('a')).toEqual({ owner: [first, second], reviewer: [review] })
  expect(byEmployee.get('b')).toEqual({ owner: [review], reviewer: [first, second] })
  expect(queueSize(byEmployee.get('a'))).toBe(3)
  expect(queueSize(byEmployee.get('unassigned'))).toBe(0)
})

it('never treats a missing estimate as measured work or charges the owner estimate to reviewers', () => {
  const unknown = task('unknown')
  const held = task('held', {
    hold: { kind: 'Waiting', reason: 'Waiting for source audio' },
    effortMinutes: 45,
  })
  const data = snapshot(unknown, held, task('edit', { effortMinutes: 5 }))
  const { byEmployee } = indexQueues('game', data)
  expect(ownerEffort(byEmployee.get('a')!)).toEqual({ minutes: 50, unknown: 1 })
  expect(ownerEffort(byEmployee.get('b')!)).toEqual({ minutes: null, unknown: 0 })
  expect(ownerEffort({ owner: [unknown], reviewer: [] })).toEqual({ minutes: null, unknown: 1 })
})

it('distinguishes future review, actionable review, manual start and outstanding prerequisites', () => {
  const tasks = [
    task('start'),
    task('locked', { locked: true }),
    task('locked review', { locked: true, status: 'Internal review' }),
    task('blocked', { hold: { kind: 'Blocked', reason: 'Awaiting a replacement' } }),
    task('chain', { dependencies: ['blocked'] }),
    task('dependent', { dependencies: ['chain'] }),
    task('review', { status: 'Internal review' }),
    task('approval', { status: 'Awaiting approval' }),
    task('later', { status: 'Internal review', hold: { kind: 'Waiting', reason: 'Pause' } }),
  ]
  const rows = queueRows(tasks, tasks, 'owner')
  expect(rows.filter((row) => row.canStart).map((row) => row.task.id)).toEqual(['start'])
  expect(rows.filter((row) => row.canReview).map((row) => row.task.id)).toEqual(['review'])
  expect(rows.find((row) => row.task.id === 'dependent')?.unmet).toBe(2)
})

it('prioritises each role’s active stage and preserves board order within it', () => {
  const tasks = [
    task('plan'),
    task('later', { status: 'In progress', position: 1 }),
    task('approval', { status: 'Awaiting approval' }),
    task('review', { status: 'Internal review' }),
    task('first', { status: 'In progress', position: 0 }),
  ]
  const order = (role: 'owner' | 'reviewer') =>
    queueRows(tasks, tasks, role).map(({ task }) => task.id)
  expect(order('owner')).toEqual(['first', 'later', 'plan', 'review', 'approval'])
  expect(order('reviewer')).toEqual(['review', 'first', 'later', 'plan', 'approval'])
  expect(tasks[0]?.id).toBe('plan')
})

it('rejects a different game even if it uses the same employee IDs', () => {
  expect(() => indexQueues('other', snapshot(task('private')))).toThrow('active game')
  expect(indexQueues('other', { ...snapshot(), projectId: 'other' }).byEmployee.size).toBe(0)
})
