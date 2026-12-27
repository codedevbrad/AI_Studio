import { expect, it, vi } from 'vitest'
import type { ActivityEvent, ActivityRecord, ActivityReply } from '../src/shared/activity'
import {
  followFeed,
  groupFeed,
  initials,
  unreadLabel,
} from '../src/renderer/src/features/activity/feed'

function record(sequence: number, fields: Partial<ActivityEvent> = {}): ActivityRecord {
  const receivedAt = new Date(sequence * 1_000).toISOString()
  return {
    sequence,
    receivedAt,
    employeeName: null,
    taskTitle: null,
    featureId: null,
    milestoneId: null,
    event: {
      projectId: 'a',
      schemaVersion: 1,
      eventId: String(sequence),
      source: 'filesystem',
      type: 'file.modified',
      timestamp: receivedAt,
      payload: { summary: 'File modified', files: ['Art/Moon.png'] },
      ...fields,
    },
  }
}

it('groups only adjacent repeated saves within one minute of the most recent receipt', () => {
  const rows = [
    record(91),
    record(60),
    record(31),
    record(30),
    record(29, { type: 'file.created' }),
    record(28),
    record(27, { payload: { summary: 'Other file', files: ['Art/Tree.png'] } }),
    record(26),
  ]
  const groups = groupFeed(rows)
  expect(groups.map((g) => g.length)).toEqual([3, 1, 1, 1, 1, 1])
  expect(groups.flat()).toEqual(rows)
  expect(groups[0]![0]).toBe(rows[0])
  expect(groupFeed([])).toEqual([])
})

it('keeps reports separate across sources, tasks, employees, sessions, runs and games', () => {
  const first = record(50, { source: 'codex', type: 'files.changed' })
  const second = record(49, {
    source: 'codex',
    type: 'files.changed',
    timestamp: new Date(0).toISOString(),
  })
  expect(groupFeed([first, second])).toHaveLength(1)
  for (const different of [
    { source: 'tool' as const },
    { projectId: 'b' },
    { taskId: 'other' },
    { employeeId: 'other' },
    { sessionId: 'other' },
    { runId: 'other' },
  ]) {
    const next = { ...second, event: { ...second.event, ...different } }
    expect(groupFeed([first, next])).toHaveLength(2)
  }
  const failure = { source: 'codex', type: 'test.failed' } as const
  expect(groupFeed([record(3, failure), record(2, failure)])).toHaveLength(2)
})

it('counts actual unread events across gaps and groups and formats historical initials', () => {
  const records = [record(120), record(104), record(97)]
  expect(groupFeed(records)).toHaveLength(1)
  expect(unreadLabel(records, 97)).toBe('2 unread')
  expect(unreadLabel(records, 120)).toBe('0 unread')
  expect(
    unreadLabel(
      Array.from({ length: 100 }, (_, i) => record(100 - i)),
      0,
    ),
  ).toBe('100+ unread')
  expect(initials('  Talia   Mei López ')).toBe('TL')
  expect(initials('Marcel')).toBe('M')
})

function stream() {
  let notify: (id: string) => void = () => {}
  const unsubscribe = vi.fn()
  const ready = vi.fn()
  const failed = vi.fn()
  const requests: ((reply: ActivityReply) => void)[] = []
  const bridge = {
    activity: vi.fn(() => new Promise<ActivityReply>((resolve) => requests.push(resolve))),
    activityRead: vi.fn(async () => 4),
    onActivityChanged: (callback: (id: string) => void) => {
      notify = callback
      return unsubscribe
    },
  }
  const start = () => followFeed('a', bridge, ready, failed)
  return { requests, ready, failed, bridge, start, emit: (id: string) => notify(id), unsubscribe }
}

function page(...records: ActivityRecord[]): ActivityReply {
  return { ok: true, page: { records, diagnostics: [] } }
}

it('coalesces a burst, catches up once on resume and never advances read state by refreshing', async () => {
  const f = stream()
  const pause = f.start()
  f.emit('b')
  for (let i = 0; i < 50; i++) f.emit('a')
  expect(f.requests).toHaveLength(1)
  f.requests[0]!(page(record(9)))
  await vi.waitFor(() => expect(f.requests).toHaveLength(2))
  f.requests[1]!(page(record(10), record(9)))
  await vi.waitFor(() => expect(f.ready).toHaveBeenCalledTimes(2))
  f.emit('b')
  expect(f.requests).toHaveLength(2)
  pause()
  f.emit('a')
  expect(f.unsubscribe).toHaveBeenCalledOnce()
  expect(f.requests).toHaveLength(2)
  const stop = f.start()
  f.requests[2]!(page(record(20)))
  await vi.waitFor(() => expect(f.ready).toHaveBeenCalledTimes(3))
  expect(f.bridge.activityRead.mock.calls).toEqual([['a'], ['a'], ['a']])
  expect(f.ready).toHaveBeenLastCalledWith({ records: [record(20)], diagnostics: [] }, 4)
  stop()
})

it('drops late responses after disposal, rejects foreign records and recovers on a fresh change', async () => {
  const f = stream()
  const stop = f.start()
  stop()
  const leave = f.start()
  f.requests[0]!(page(record(5)))
  f.requests[1]!(page(record(6, { projectId: 'b' })))
  await vi.waitFor(() => expect(f.failed).toHaveBeenCalledOnce())
  expect(f.ready).not.toHaveBeenCalled()
  f.emit('a')
  f.requests[2]!({ ok: false, error: 'Unavailable' })
  await vi.waitFor(() => expect(f.failed).toHaveBeenCalledTimes(2))
  f.emit('a')
  f.requests[3]!(page(record(8)))
  await vi.waitFor(() => expect(f.ready).toHaveBeenCalledOnce())
  leave()
})
