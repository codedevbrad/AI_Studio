import { expect, it } from 'vitest'
import { sessionResult } from '../src/renderer/src/features/tasks/session-result'

it('shows full session completion for submitted or finished owners, preserving the reported estimate', () => {
  const session = { role: 'Owner', state: 'Finished', command: 'submit', progress: 92 } as const
  expect(sessionResult(session)).toBe(100)
  expect(session.progress).toBe(92)
  expect(sessionResult({ ...session, command: 'finish', progress: null })).toBe(100)
})

it('shows the recorded decision for each finished review, even after another round', () => {
  const session = { role: 'Reviewer', state: 'Finished', taskStatus: 'Completed', progress: 70 } as const
  expect(sessionResult({ ...session, command: 'changes-requested' })).toBe('Changes requested')
  expect(sessionResult({ ...session, command: 'review-passed', progress: null })).toBe('Passed')
  expect(sessionResult({ ...session, command: 'finish' })).toBe('No decision')
  expect(sessionResult({ ...session, command: 'review' })).toBe('No decision')
})

it.each([
  ['Testing', 'progress', 92],
  ['Reviewing', 'start', null],
  ['Blocked', 'block', 0],
  ['Interrupted', 'interrupt', 37],
  ['Cancelled', 'cancel', null],
  ['Cancelled', 'acknowledge-stop', 58],
  ['Cancelled', 'release', 31],
] as const)('keeps the last measurement for %s after %s', (state, command, progress) => {
  for (const role of ['Owner', 'Reviewer'] as const)
    expect(sessionResult({ role, state, command, progress })).toBe(progress)
})
