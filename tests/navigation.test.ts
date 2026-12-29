import { expect, test } from 'vitest'
import { move, start, visit } from '../src/renderer/src/app/history'
import { breadcrumbs } from '../src/renderer/src/app/crumbs'

const activity = { url: '/projects/moon/activity' }
const task = { url: '/projects/moon/tasks?task=42' }
const list = { url: '/projects/moon/tasks?tab=list' }

test('history follows visits while the task parent opens the list', () => {
  const detail = visit(start(activity), task)
  const back = move(detail, -1)
  expect(back.current).toEqual(activity)
  expect(move(back, 1)).toEqual(detail)
  expect(breadcrumbs('/projects/moon/tasks', '?task=42', 'Moon', 'Lighting')).toEqual([
    { label: 'Projects', to: '/projects' },
    { label: 'Moon', to: '/projects/moon' },
    { label: 'Tasks', to: list.url },
    { label: 'Lighting' },
  ])
  expect(move(visit(detail, list), -1).current).toEqual(task)
})

test('duplicates preserve forward history and divergent visits clear it', () => {
  const back = move(visit(start(activity), task), -1)
  expect(visit(back, activity)).toEqual(back)
  expect(move(back, -1)).toEqual(back)
  expect(visit(back, list).future).toEqual([])
})

test('replacing a missing task with its list removes duplicate neighbours', () => {
  const detail = visit(start(list), task)
  expect(visit(detail, list, true)).toEqual(start(list))
  const previous = move(visit(start(task), list), -1)
  expect(visit(previous, list, true)).toEqual(start(list))
})
