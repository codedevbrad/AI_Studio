import { expect, it, vi } from 'vitest'
import { signalTTL } from '../src/shared/activity-state'
import type { WorkReply, WorkSummary } from '../src/shared/work-sessions'
import { attentionReason, readWorkers, workerSummary } from '../src/renderer/src/features/studio/active-workers'

const now = Date.parse('2026-01-02T12:00:00Z')
const start = new Date(now).toISOString()
function row(id: string, patch: Partial<WorkSummary> = {}): WorkSummary {
  return {
    id, projectId: 'A', taskId: 'task-' + id, number: 1, title: 'Create mesh', taskStatus: 'In progress',
    featureId: 'kit', feature: 'Cabin kit', employeeId: id, employee: 'Employee ' + id,
    department: 'Art', role: 'Owner', execution: 'delegated', state: 'Working', started: start,
    updated: start, ended: null, stopRequestedAt: null, stale: false, lastEventId: 'event',
    command: 'progress', summary: 'Shaping the frame', progress: null, ...patch,
  }
}

function page(sessions: WorkSummary[], more = false, open = sessions.length): WorkReply {
  return { ok: true, type: 'list', projectId: 'A', sessions, more, counts: { all: open, open, closed: 0, attention: 0 } }
}

it('counts live work and keeps interrupted, blocked and stop-pending sessions separate', () => {
  const rows = [
    row('a', { state: 'Blocked' }), row('b', { progress: 0 }), row('c', { state: 'Interrupted' }),
    row('d', { stopRequestedAt: start, stale: true }), row('e', { state: 'Reviewing', role: 'Reviewer' }),
    row('f', { state: 'Finished', ended: start }), row('g', { state: 'Cancelled', ended: start }),
  ]
  const result = workerSummary(rows, now)
  expect(result.active).toBe(2)
  expect(result.sessions.map(s => s.id)).toEqual(['b','e','a','c','d'])
  expect(result.sessions.map(attentionReason)).toEqual([null, null, 'Blocked', 'Interrupted', 'Stop pending'])
  expect(result.sessions[0]?.progress).toBe(0)
})

it('expires stale sessions at precisely five minutes and resumes on a fresh update', () => {
  const first = row('a')
  const later = row('b', { updated: new Date(now + 1000).toISOString() })
  expect(workerSummary([first, later], now + signalTTL - 1)).toMatchObject({ active: 2, expires: now + signalTTL })
  const result = workerSummary([first, later], now + signalTTL)
  expect(result.active).toBe(1)
  expect(result.expires).toBe(now + signalTTL + 1000)
  expect(result.sessions.map(attentionReason)).toEqual([null, 'Stale'])
  expect(first.stale).toBe(false)
  expect(workerSummary([{ ...first, updated: later.updated }], now + signalTTL).active).toBe(1)
})

it('requests only open sessions across every page, stopping after a project switch', async () => {
  const first = Array.from({ length: 25 }, (_, i) => row(String(i)))
  const read = vi.fn().mockResolvedValueOnce(page(first, true, 26)).mockResolvedValueOnce(page([row('25')], false, 26))
  expect(await readWorkers('A', read, () => false)).toHaveLength(26)
  expect(read.mock.calls).toEqual([0, 25].map(offset => ['A', { type: 'list', filter: 'open', offset }]))
  const changed = vi.fn().mockResolvedValue(page(first, true, 26))
  expect(await readWorkers('A', changed, () => changed.mock.calls.length > 0)).toEqual([])
  expect(changed).toHaveBeenCalledTimes(1)
})

it('rejects foreign, failed and incomplete reads instead of showing a misleading count', async () => {
  for (const reply of [
    page([row('a', { projectId: 'B' })]), page([row('a'), row('a')]), page([], true, 1), page([], false, 1),
    { ok: false, error: 'Offline' } as const,
  ]) await expect(readWorkers('A', async () => reply, () => false)).rejects.toThrow()
})
