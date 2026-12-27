import { expect, it } from 'vitest'
import { reconcileEmployee, signalTTL, type Signal } from '../src/shared/activity-state'
import { manualStatuses } from '../src/shared/team'

const now = Date.UTC(2026, 2, 6, 9)
const iso = (offset: number) => new Date(now + offset).toISOString()
function report(sequence: number, fields: Partial<Signal> = {}): Signal {
  return {
    employeeId: 'maya',
    eventId: 'event-' + sequence,
    sequence,
    source: 'codex',
    type: 'work.started',
    timestamp: iso(0),
    receivedAt: iso(0),
    ...fields,
  }
}
const read = (signals: Signal[], offset = 0) =>
  reconcileEmployee('maya', null, true, signals, now + offset)
const idle = { origin: 'idle', mode: null, label: 'Idle', sessions: 0 }

it('keeps demo and manual poses independent of reports and connectivity', () => {
  const signals = [report(1, { type: 'test.failed' })]
  for (const status of manualStatuses) {
    for (const online of [true, false]) {
      const state = reconcileEmployee('maya', status, online, signals, now)
      expect(state).toMatchObject({ origin: 'manual', mode: null, sessions: 0 })
      expect(state.label.toLowerCase()).toContain(status)
      expect(state).not.toHaveProperty('eventId')
    }
  }
  expect(reconcileEmployee('maya', 'offline', false, signals, now, true).origin).toBe('demo')
  expect(reconcileEmployee('maya', null, false, signals, now).origin).toBe('unavailable')
  expect(read([])).toEqual(idle)
})

it('uses only driving reports for the selected employee, never file observations', () => {
  const unrelated = [
    report(2, { employeeId: 'other' }),
    report(3, { type: 'preview.added' }),
    report(4, { type: 'files.changed' }),
    report(5, { type: 'file.modified' }),
    { ...report(6), source: 'filesystem' } as unknown as Signal,
  ]
  expect(read(unrelated)).toEqual(idle)
  expect(read([report(1), ...unrelated])).toMatchObject({
    origin: 'report',
    mode: 'typing',
    eventId: 'event-1',
    sessions: 1,
  })
  expect(read([report(1, { type: 'work.progress', mode: 'modelling' })]).mode).toBe('modelling')
  for (const type of ['work.blocked', 'work.failed', 'test.failed'] as const)
    expect(read([report(1, { type })]).mode).toBe('attention')
})

it('orders each session by claimed time then sequence and honours a later terminal event', () => {
  const started = report(1, { mode: 'testing' })
  const delayed = report(5, { timestamp: iso(-100), type: 'work.failed' })
  expect(read([delayed, started]).mode).toBe('testing')
  for (const type of ['work.completed', 'test.passed'] as const) {
    const end = report(2, { type })
    expect(read([end, delayed, started])).toEqual(idle)
    expect(read([started, end, delayed])).toEqual(idle)
    expect(read([started, end, report(3)]).eventId).toBe('event-3')
  }
})

it('isolates sources, sessions, runs and fallback tasks without combining unrelated work', () => {
  const signals = [
    report(1, { sessionId: 's', runId: 'r', taskId: 'a' }),
    report(2, { sessionId: 's', runId: 'r', taskId: 'b', type: 'work.completed' }),
    report(3, { sessionId: 's', runId: 'other' }),
    report(4, { sessionId: 'other', runId: 'r' }),
    report(5, { source: 'tool', sessionId: 's', runId: 'r' }),
    report(6, { taskId: 'r' }),
    report(7, { runId: 'r' }),
    report(8),
    report(9, { taskId: 'a' }),
    report(10, { taskId: 'a', type: 'test.passed' }),
  ]
  expect(read(signals)).toMatchObject({ sessions: 6, eventId: 'event-8' })
})

it('prioritises attention then waiting, refreshing even when a lower-priority session expires', () => {
  const signals = [
    report(1, { sessionId: 'one', timestamp: iso(-3000) }),
    report(2, { sessionId: 'two', timestamp: iso(-2000), type: 'work.blocked' }),
    report(3, { sessionId: 'three', timestamp: iso(-1000), type: 'delivery.reported' }),
    report(4, { sessionId: 'four', mode: 'modelling' }),
  ]
  expect(read(signals)).toMatchObject({
    sessions: 4,
    eventId: 'event-2',
    mode: 'attention',
    expiresAt: now + signalTTL - 3000,
  })
  expect(read(signals, signalTTL - 3000)).toMatchObject({ sessions: 3, mode: 'attention' })
  expect(read(signals, signalTTL - 2000)).toMatchObject({ sessions: 2, mode: 'waiting' })
  expect(read(signals, signalTTL - 1000)).toMatchObject({ sessions: 1, mode: 'modelling' })
  expect(read(signals, signalTTL)).toEqual(idle)
})

it('expires at exactly five minutes and never activates a report dated after receipt', () => {
  expect(signalTTL).toBe(300_000)
  expect(read([report(1, { timestamp: iso(-signalTTL + 1) })]).expiresAt).toBe(now + 1)
  expect(read([report(1, { timestamp: iso(-signalTTL) })])).toEqual(idle)
  const ahead = report(1, { timestamp: iso(1000), receivedAt: iso(0) })
  expect(read([ahead])).toEqual(idle)
  expect(read([ahead], 2000)).toEqual(idle)
  expect(read([report(2, { receivedAt: iso(1) })])).toEqual(idle)
  expect(read([report(3, { receivedAt: 'invalid' }), report(4, { timestamp: 'bad' })])).toEqual(
    idle,
  )
})
