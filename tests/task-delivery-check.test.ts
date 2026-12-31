import { expect, it, vi } from 'vitest'
import { checkDeliveryLinks } from '../src/renderer/src/features/tasks/delivery-check'
import type { ActivityRecord, ActivityEvent } from '../src/shared/activity'
import type { ActivitySearchQuery, ActivitySearchReply } from '../src/shared/activity-search'
import type { TaskEvent, TaskReview } from '../src/shared/tasks'

const date = (day: number) => new Date(Date.UTC(2026, 0, day)).toISOString()
const task = { id: 'task', featureId: 'door', createdAt: date(1) }
const build = {
  projectId: 'game',
  links: [
    { featureId: 'door', path: 'Assets/Door.fbx' },
    { featureId: 'wall', path: 'Assets/Atlas.png' },
  ],
}

function review(kind: TaskReview['kind'], day: number, reportIds?: string[]): TaskEvent {
  return {
    review: { kind, ownerName: 'Art', reviewerName: 'Lead', policy: 'Routine',
      ...(reportIds ? { reportIds } : {}) },
    taskId: task.id, at: date(day), actor: 'User', message: '', reason: '',
    featureTitle: 'Door', milestoneTitle: null,
  }
}

function record(id: string, type: ActivityEvent['type'], path: string, day = 4): ActivityRecord {
  return {
    sequence: day, receivedAt: date(day), employeeName: null, taskTitle: 'Door',
    featureId: task.featureId, milestoneId: null,
    event: {
      eventId: id, projectId: build.projectId, taskId: task.id, type, source: 'codex',
      schemaVersion: 1, timestamp: date(day),
      payload: { summary: 'Output', [type === 'preview.added' ? 'previews' : 'files']: [path] },
    },
  }
}

function page(records: ActivityRecord[], hasMore = false): ActivitySearchReply {
  return { ok: true, result: {
    records, hasMore, asOf: 1, latest: 1,
    options: { departments: [], employees: [], milestones: [], features: [], tasks: [] },
    counts: { all: 0, attention: 0, tests: 0, blockers: 0, failures: 0, deliveries: 0, files: 0 },
  } }
}

const approved = [review('Review passed', 6), review('Submitted', 5)]
it('compares every output against the actual feature and deduplicates previews by path', async () => {
  const delivery = record('model', 'delivery.reported', 'Assets/DOOR.FBX')
  delivery.event.payload.previews = ['Assets/Door.png']
  const activitySearch = vi.fn(async (_id: string, query: ActivitySearchQuery) =>
    query.group === 'deliveries' ? page([delivery, record('other', 'delivery.reported', 'Assets/Atlas.png')]) :
      page([record('preview', 'preview.added', 'Assets/Door.png'), record('observer', 'files.changed', 'Other.md')]))
  expect(await checkDeliveryLinks({ activitySearch }, build, task,
    [review('Review passed', 6), review('Submitted', 5, ['model'])])).toEqual({
    unlinked: ['Assets/Door.png', 'Assets/Atlas.png'], partial: false,
  })
  expect(activitySearch).toHaveBeenCalledTimes(2)
})

it('excludes the previous review round, other tasks and games, and filesystem observations', async () => {
  const prior = record('old', 'delivery.reported', 'Old.md', 2)
  const current = record('new', 'delivery.reported', 'Other.md')
  const activitySearch = vi.fn(async () => page([
    prior, { ...current, featureId: 'wall' },
    { ...current, event: { ...current.event, projectId: 'another' } },
    { ...current, event: { ...current.event, taskId: 'another' } },
    { ...current, event: { ...current.event, source: 'filesystem' } },
  ]))
  const history = [...approved, review('Changes requested', 3), review('Submitted', 2, ['old'])]
  expect(await checkDeliveryLinks({ activitySearch }, build, task, history)).toEqual({
    unlinked: [], partial: false,
  })
  expect(activitySearch).toHaveBeenCalledWith('game', {
    taskId: 'task', featureId: 'door', group: 'deliveries', from: date(3),
  })
})

it('resolves explicit attachments by ID beyond the recent page and notes incomplete checks', async () => {
  const activitySearch = vi.fn(async (_id: string, query: ActivitySearchQuery) =>
    query.eventId === 'evidence'
      ? page([record('evidence', 'test.passed', 'Evidence.md', 2)])
      : page([], true))
  const history = [review('Review passed', 6), review('Submitted', 5, ['evidence']), review('Rejected', 3)]
  expect(await checkDeliveryLinks({ activitySearch }, build, task, history)).toEqual({
    unlinked: ['Evidence.md'], partial: true,
  })
  expect(activitySearch).toHaveBeenCalledTimes(3)
})

it('distinguishes no file outputs and fully linked outputs from unavailable evidence', async () => {
  const activitySearch = vi.fn(async () => page([]))
  expect(await checkDeliveryLinks({ activitySearch }, build, task, approved)).toEqual({
    unlinked: [], partial: false,
  })
  activitySearch.mockResolvedValue(page([record('model', 'delivery.reported', 'Assets/Door.fbx')]))
  expect(await checkDeliveryLinks({ activitySearch }, build, task, approved)).toEqual({
    unlinked: [], partial: false,
  })
  activitySearch.mockResolvedValue({ ok: false, error: 'Disconnected' })
  expect(await checkDeliveryLinks({ activitySearch }, build, task, approved)).toEqual({
    unlinked: [], partial: true,
  })
})
