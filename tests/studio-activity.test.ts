import { randomUUID } from 'node:crypto'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { expect, it, onTestFinished } from 'vitest'
import { studioCommand } from '../src/main/studio/command'
import { activityScope, selectedRoot } from '../src/renderer/src/features/activity/preview-reference'
import { deskActivity } from '../src/renderer/src/features/studio/loft/motion'
import { indexQueues, queueRows } from '../src/renderer/src/features/team/task-queues'
import { reconcileEmployee, signalTTL } from '../src/shared/activity-state'
import { setup } from './orchestration-fixture'
import { fixture } from './team-fixture'

it('allows desk checks on the selected plan without enabling file previews or disconnected games', async () => {
  const { game, service } = await setup()
  const reply = await service.request({ type: 'refresh' })
  if (!reply.ok) throw Error(reply.error)
  const { library } = reply
  const plan = library.projects.find(p => p.id === game)!
  expect(activityScope(library, game)).toBeNull()
  expect(selectedRoot(library, game)).toBeNull()
  expect(activityScope({ ...library, activeId: null }, game)).toBeUndefined()
  expect(activityScope({ ...library, projects: [{ ...plan, archived: true }] }, game)).toBeUndefined()

  const connected = { ...plan, kind: 'workspace' as const, root: 'local', status: 'Connected' as const }
  const current = { activeId: game, projects: [connected] }
  expect(activityScope(current, game)).toBe(connected.root)
  expect(selectedRoot(current, game)).toBe(connected.root)
  const offline = { activeId: game, projects: [{ ...connected, status: 'Disconnected' as const }] }
  expect(activityScope(offline, game)).toBeUndefined()
  expect(selectedRoot(offline, game)).toBeNull()
})

it('follows real owner and reviewer activity on a plan, preserving manual poses and expiring stale work', async () => {
  const root = mkdtempSync(join(tmpdir(), 'studio-activity-'))
  onTestFinished(() => rmSync(root, { recursive: true, force: true, maxRetries: 3 }))
  const file = join(root, 'studio.sqlite')
  const { game, owner, reviewer, scope, tasks } = await setup(file)
  const { service } = fixture(file)
  onTestFinished(() => service.close())
  const client = new DatabaseSync(file)
  onTestFinished(() => client.close())

  const ids = { projectId: game, taskId: scope.taskId }
  function send(name: string, fields: object = {}, employeeId = owner) {
    const { revision, sessionId } = studioCommand(client, 'context', ids) as {
      revision: string; sessionId: string | null
    }
    return studioCommand(client, name, {
      ...ids, revision, employeeId, requestId: randomUUID(), summary: 'Compare daylight and dusk.',
      ...(name === 'start' ? {} : { sessionId }), ...fields,
    }) as { eventId: string }
  }
  const queues = () => indexQueues(game, tasks())
  expect(queues().byEmployee.get(owner)?.owner[0]?.status).toBe('Assigned')
  expect((await service.activitySignals(game)).ok).toBe(false)
  const started = send('start', { mode: 'modelling' })
  expect(queues().byEmployee.get(owner)?.owner[0]?.status).toBe('In progress')
  const first = await service.activitySignals(game)
  if (!first.ok) throw Error(first.error)
  const now = Date.now()
  const active = reconcileEmployee(owner, null, true, first.signals, now)
  expect(active).toMatchObject({ origin: 'report', eventId: started.eventId })
  expect(deskActivity(0, 0, false, null, active)).toBe('modelling')
  const manual = reconcileEmployee(owner, 'offline', true, first.signals, now)
  expect(deskActivity(0, 0, false, 'offline', manual)).toBe('rest')
  const expired = reconcileEmployee(owner, null, true, first.signals, now + signalTTL)
  expect(deskActivity(0, 0, false, null, expired)).toBe('idle')

  send('checklist', { criteria: [1] })
  const delivery = send('evidence', { files: ['Documentation/Palette.md'] })
  send('submit', { reportIds: [delivery.eventId] })
  const board = queues()
  const review = board.byEmployee.get(reviewer)!.reviewer
  expect(queueRows(review, board.tasks, 'reviewer')[0]?.canReview).toBe(true)
  const checking = send('start', {}, reviewer)
  const second = await service.activitySignals(game)
  if (!second.ok) throw Error(second.error)
  expect(reconcileEmployee(owner, null, true, second.signals, Date.now()).origin).toBe('idle')
  const testing = reconcileEmployee(reviewer, null, true, second.signals, Date.now())
  expect(testing.eventId).toBe(checking.eventId)
  expect(deskActivity(1, 0, false, null, testing)).toBe('testing')
  const linked = await service.activitySearch(game, { employeeId: reviewer })
  if (!linked.ok) throw Error(linked.error)
  expect(linked.result.records.map(r => r.event.eventId)).toEqual([checking.eventId])
})
