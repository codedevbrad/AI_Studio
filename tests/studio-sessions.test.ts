import { randomUUID } from 'node:crypto'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { it, expect, onTestFinished, vi } from 'vitest'
import { setup } from './orchestration-fixture'
import { ProjectDatabase } from '../src/main/projects/database'
import { studioCommand } from '../src/main/studio/command'
import { signalTTL } from '../src/shared/activity-state'

async function example() {
  const folder = mkdtempSync(join(tmpdir(), 'studio-sessions-'))
  onTestFinished(() => rmSync(folder, { recursive: true, force: true }))
  const file = join(folder, 'studio.sqlite')
  const app = await setup(file)
  let db = new DatabaseSync(file)
  onTestFinished(() => db.close())
  const projectId = app.game
  const taskId = app.scope.taskId
  const context = (id: string) => studioCommand(db, 'context', { projectId, taskId: id }) as {
    revision: string; sessionId: string | null
  }
  const inspect = (sessionId: string) => studioCommand(db, 'session', { projectId, sessionId }) as {
    session: { state: string; stale: boolean; lastEventId: string }
    events: { command: string; eventId: string }[]
  }
  function client(id: string, employeeId: string) {
    return (name: string, options: object = {}) => {
      const current = context(id)
      return studioCommand(db, name, {
        taskId: id, projectId, employeeId, requestId: randomUUID(), revision: current.revision,
        ...(name === 'start' ? {} : { sessionId: current.sessionId }),
        summary: 'Palette work recorded.', ...options,
      }) as { eventId: string; sessionId: string; status: string; state: string }
    }
  }
  function addTask(index: number) {
    const team = app.db.team(projectId, { type: 'read' })
    if (!team.ok) throw Error(team.error)
    const employee = team.team.members[index]!
    const before = app.tasks()
    const { featureId, title, description, priority, category } = before.tasks[0]!
    const saved = app.tasks({
      type: 'save', id: null, featureId, version: before.version, reason: '',
      value: { title: title + ' variation', description, priority, category, dueDate: null,
        effortMinutes: null, tokenEstimate: null, criteria: [], subtasks: [] },
    })
    const other = saved.tasks.find(t => t.id !== taskId)!
    app.tasks({
      type: 'assign', version: saved.version, id: other.id, teamRevision: team.team.revision,
      skillRevision: app.db.skills(projectId, { type: 'read' }).revision,
      value: { ownerId: employee.employeeId, reviewerId: app.reviewer,
        departmentId: employee.departmentId!, skillIds: [], instructions: '' }, reason: '',
    })
    return client(other.id, employee.employeeId)
  }
  const restart = () => {
    db.close()
    const copy = join(folder, 'restored.sqlite')
    ProjectDatabase.restoreBackup(file, copy)
    db = new DatabaseSync(copy)
  }
  const locks = () => db.prepare('SELECT resource FROM studio_reservations').all()
  const release = (request: object) => studioCommand(db, 'reconcile', request)
  return { app, release, addTask, inspect, restart, locks, owner: client(taskId, app.owner), reviewer: client(taskId, app.reviewer) }
}

it('holds case-folded files, Unreal packages and exclusive tools across interruption', async () => {
  const f = await example()
  const other = f.addTask(2)
  const start = f.owner('start', {
    inputs: ['Art/Timber.blend'], outputs: ['Unreal/Content/Door.uasset'], tools: ['Blender'],
    execution: 'delegated', preparing: true,
  })
  expect(start.state).toBe('Preparing')
  expect(f.owner('progress', { mode: 'testing' }).state).toBe('Testing')
  expect(f.owner('progress', { mode: 'waiting' }).state).toBe('Waiting')
  const pause = f.owner('interrupt')
  expect(() => f.owner('start')).toThrow()
  for (const claim of [
    { inputs: ['../outside.blend'] }, { outputs: ['ART/timber.blend'] },
    { inputs: ['Unreal/Content/DOOR.uexp'] }, { tools: ['Blender'] }, { tools: ['Arbitrary'] },
  ]) expect(() => other('start', claim)).toThrow()
  expect(other('start', { inputs: ['Art/Separate.blend'] }).status).toBe('In progress')
  expect(other('finish').state).toBe('Finished')
  expect(f.locks()).toHaveLength(4)
  f.restart()
  expect(f.inspect(start.sessionId).session.state).toBe('Interrupted')
  expect(() => other('start', { tools: ['Blender'] })).toThrow()
  const resumed = f.owner('reconcile', { decision: 'resume', lastEventId: pause.eventId })
  expect(resumed.sessionId).toBe(start.sessionId)
  expect(f.owner('finish')).toMatchObject({ status: 'In progress', state: 'Finished' })
  expect(f.locks()).toHaveLength(0)
  expect(other('start', { tools: ['Blender'] }).state).toBe('Working')
  const history = f.inspect(start.sessionId)
  expect(history.events.map(e => e.command)).toEqual(['start','progress','progress','interrupt','reconcile','finish'])
})

it('distinguishes stale work from interruption and requires a decision after silence', async () => {
  const f = await example()
  vi.useFakeTimers({ toFake: ['Date'] })
  onTestFinished(() => { vi.useRealTimers() })
  const start = f.owner('start', { outputs: ['Docs/Guide.md'] })
  expect(f.inspect(start.sessionId).session.stale).toBe(false)
  vi.setSystemTime(Date.now() + signalTTL + 1)
  expect(f.inspect(start.sessionId).session).toMatchObject({ stale: true, state: 'Working' })
  expect(() => f.owner('progress')).toThrow()
  expect(f.locks()).toHaveLength(1)
  f.owner('reconcile', { decision: 'resume', lastEventId: start.eventId })
  expect(f.inspect(start.sessionId).session.stale).toBe(false)
  expect(f.owner('cancel').state).toBe('Cancelled')
  expect(f.locks()).toHaveLength(0)
  expect(f.owner('start').sessionId).not.toBe(start.sessionId)
})

it('rejects simultaneous assignments to the same employee and keeps previous evidence', async () => {
  const f = await example()
  const other = f.addTask(0)
  const first = f.owner('start')
  expect(() => other('start')).toThrow()
  f.owner('checklist', { criteria: [1] })
  const evidence = f.owner('evidence', { files: ['Documentation/Palette.md'] })
  f.owner('submit', { reportIds: [evidence.eventId] })
  expect(f.reviewer('start').state).toBe('Reviewing')
  expect(f.reviewer('review', { decision: 'changes' }).status).toBe('In progress')
  const revised = f.owner('start')
  expect(revised.sessionId).not.toBe(first.sessionId)
  expect(f.inspect(first.sessionId).events.map(e => e.eventId)).toContain(evidence.eventId)
  expect(f.inspect(first.sessionId).session.state).toBe('Finished')
})

it('can release a previous owner after unassignment and departure without changing the new plan', async () => {
  const f = await example()
  const { tasks, db, game, scope, owner } = f.app
  const started = f.owner('start', { tools: ['Blender'] })
  const id = scope.taskId
  const reason = 'Re-plan before transferring ownership.'
  const current = tasks({ type: 'transition', to: 'Assigned', id, reason, version: tasks().version })
  const team = db.team(game, { type: 'read' })
  if (!team.ok) throw Error(team.error)
  tasks({ type: 'assign', id, reason, version: current.version, value: null,
    teamRevision: team.team.revision, skillRevision: db.skills(game, { type: 'read' }).revision })
  const removed = db.team(game, { type: 'remove', employeeId: owner, revision: team.team.revision })
  if (!removed.ok) throw Error(removed.error)
  const request = {
    projectId: game, taskId: id, employeeId: owner, revision: null, requestId: randomUUID(),
    sessionId: started.sessionId, lastEventId: started.eventId, decision: 'release',
    summary: 'Confirmed the former owner stopped.',
  }
  expect(f.release(request)).toMatchObject({ state: 'Cancelled', status: 'Planning', revision: null })
  expect(f.locks()).toHaveLength(0)
  f.restart()
  expect(f.inspect(started.sessionId).session.state).toBe('Cancelled')
})
