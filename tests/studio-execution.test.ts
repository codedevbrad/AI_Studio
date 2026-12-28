import { randomUUID } from 'node:crypto'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { expect, it, onTestFinished, vi } from 'vitest'
import { ProjectDatabase } from '../src/main/projects/database'
import { ProjectService, type ProjectDialogs } from '../src/main/projects/service'
import { studioCommand } from '../src/main/studio/command'
import { setup } from './orchestration-fixture'

async function criticalTask(omit?: 'criteria' | 'subtasks') {
  const dir = mkdtempSync(join(tmpdir(), 'studio-execution-'))
  onTestFinished(() => rmSync(dir, { recursive: true, force: true, maxRetries: 3 }))
  const file = join(dir, 'studio.sqlite')
  const app = await setup(file)
  const client = new DatabaseSync(file)
  onTestFinished(() => client.close())
  const { tasks, game } = app
  const { id, featureId, title, description, category } = tasks().tasks[0]!
  const value = {
    title, description, category, priority: 'Critical' as const,
    dueDate: null, effortMinutes: 15, tokenEstimate: null,
    criteria: omit === 'criteria' ? [] : [{ text: 'Keep the route visible.', done: false }],
    subtasks: omit === 'subtasks' ? [] : [{ text: 'Verify the dusk view.', done: false }],
  }
  tasks({ type: 'save', id, featureId, value, version: tasks().version, reason: 'Critical visibility check.' })
  const ids = { projectId: game, taskId: id }
  const context = () => studioCommand(client, 'context', ids) as {
    revision: string; sessionId: string | null
  }
  function asEmployee(employeeId: string) {
    return (name: string, fields: object = {}) => {
      const { revision, sessionId } = context()
      return studioCommand(client, name, {
        ...ids, revision, employeeId, requestId: randomUUID(), summary: 'Fixture palette check.',
        ...(name === 'start' ? {} : { sessionId }), ...fields,
      }) as { sessionId: string; eventId: string; state: string; status: string }
    }
  }
  const session = (sessionId: string) => studioCommand(client, 'session', { projectId: game, sessionId })
  const page = () => app.db.activityPage(game).records
  const owner = asEmployee(app.owner)
  const reviewer = asEmployee(app.reviewer)
  const evidence = (name: string) => owner('evidence', { files: ['Documentation/' + name + '.md'] }).eventId
  const submit = (...reportIds: string[]) => owner('submit', { reportIds })
  return { app, id, file, tasks, value, featureId, session, owner, reviewer, page, evidence, submit }
}

it('refuses work on an unmet prerequisite and requires both a manual hold release and reconciliation', async () => {
  const { app, tasks, id, featureId, value, owner, page } = await criticalTask()
  const added = tasks({
    type: 'save', id: null, featureId, version: tasks().version, reason: '',
    value: { ...value, title: 'Approve the reference palette' },
  })
  const dependency = added.tasks.find(t => t.id !== id)!
  const set = (dependencies: string[]) => tasks({
    type: 'dependencies', id, dependencies, version: tasks().version, reason: 'Update prerequisites.',
  })
  set([dependency.id])
  expect(() => owner('start')).toThrow(/prerequisites/)
  expect(page()).toEqual([])
  set([])
  const started = owner('start')
  const blocked = owner('block', { summary: 'Waiting for a dusk reference.' })
  expect(tasks().tasks.find(t => t.id === id)?.hold?.kind).toBe('Blocked')
  const resume = () => owner('reconcile', { decision: 'resume', lastEventId: blocked.eventId })
  expect(resume).toThrow(/hold/)
  const release = await app.service.tasks(app.game, {
    type: 'hold', id, hold: null, version: tasks().version, reason: 'Reference supplied.',
  })
  expect(release.ok).toBe(true)
  expect(() => owner('progress')).toThrow(/reconcile/)
  expect(resume()).toMatchObject({ sessionId: started.sessionId, state: 'Working' })
  owner('checklist', { criteria: [1] })
  expect(page()[0]?.event.payload.progress).toBe(50)
  const partial = tasks()
  expect(() => owner('checklist', { criteria: [1] })).toThrow(/unchecked/)
  expect(() => owner('checklist', { subtasks: [] })).toThrow(/unchecked/)
  expect(tasks()).toEqual(partial)
  owner('checklist', { subtasks: [1] })
  expect(page()[0]?.event.payload.progress).toBe(100)
})

it.each([
  ['criteria', /acceptance criterion/],
  ['subtasks', /verification subtask/],
] as const)('enforces critical policy even with the remaining checklist complete but no %s', async (missing, error) => {
  const { owner, evidence, submit, tasks, page } = await criticalTask(missing)
  owner('start')
  owner('checklist', missing === 'criteria' ? { subtasks: [1] } : { criteria: [1] })
  const report = evidence('Comparison')
  const before = tasks()
  const events = page()
  expect(() => submit(report)).toThrow(error)
  expect(tasks()).toEqual(before)
  expect(page()).toEqual(events)
})

it('rejects imported delivery claims even when they name the same task, employee and session', async () => {
  const { app, id, owner, submit, session } = await criticalTask()
  const { sessionId } = owner('start')
  owner('checklist', { criteria: [1], subtasks: [1] })
  const original = session(sessionId)
  const eventId = randomUUID()
  const input = {
    schemaVersion: 1, eventId, projectId: app.game, taskId: id, employeeId: app.owner,
    type: 'delivery.reported', source: 'codex', timestamp: new Date().toISOString(), sessionId, runId: sessionId,
    payload: { summary: 'Imported report.', files: ['Documentation/Imported.md'] },
  }
  expect(app.db.appendActivity(app.game, [{ origin: 'report', input }])).toBe(1)
  expect(() => submit(eventId)).toThrow()
  expect(session(sessionId)).toEqual(original)
})

it('refuses evidence from a prior owner attempt alone or alongside a fresh report', async () => {
  const { owner, evidence, submit, tasks, session } = await criticalTask()
  owner('start')
  owner('checklist', { criteria: [1], subtasks: [1] })
  const old = evidence('Original')
  owner('finish')
  const { sessionId } = owner('start')
  const fresh = evidence('Replacement')
  const original = session(sessionId)
  const before = tasks()
  expect(() => submit(old)).toThrow(/current session/)
  expect(() => submit(fresh, old)).toThrow(/current session/)
  expect(() => submit(fresh, fresh)).toThrow(/distinct/)
  expect(() => submit(...Array.from({ length: 9 }, () => randomUUID()))).toThrow(/eight/)
  expect(session(sessionId)).toEqual(original)
  expect(tasks()).toEqual(before)
  expect(submit(fresh).status).toBe('Internal review')
})

it('separates review rounds, links only current evidence and waits for explicit desktop approval', async () => {
  const { app, file, id, tasks, session, owner, reviewer, evidence, submit } = await criticalTask()
  const first = owner('start')
  const original = evidence('Morning')
  expect(() => submit(original)).toThrow(/subtasks and acceptance criteria/)
  const check = owner('checklist', { criteria: [1], subtasks: [1] })
  expect(() => submit(check.eventId)).toThrow()
  expect(submit(original).status).toBe('Internal review')
  const initial = session(first.sessionId)
  const review = reviewer('start')
  expect(() => reviewer('review', { decision: 'pass', reportIds: [randomUUID()] })).toThrow()
  expect(() => reviewer('review', { decision: 'approve' })).toThrow()
  const finding = 'The reference covers daylight only. Add a dusk comparison.'
  expect(reviewer('review', { decision: 'changes', summary: finding }).status).toBe('In progress')

  const revision = owner('start')
  const dusk = evidence('Dusk')
  const comparison = evidence('RevisedPalette')
  expect(submit(dusk, comparison).status).toBe('Internal review')
  const independent = reviewer('start')
  expect(new Set([first, review, revision, independent].map(r => r.sessionId)).size).toBe(4)
  expect(() => owner('review', { decision: 'pass' })).toThrow()
  const verified = 'Verified both references against the route visibility criterion.'
  expect(reviewer('review', { decision: 'pass', summary: verified }).status).toBe('Awaiting approval')
  expect(session(first.sessionId)).toEqual(initial)
  const pending = tasks()
  const decisions = pending.history.filter(e => e.review)
  expect(decisions.map(e => e.review?.kind)).toEqual([
    'Review passed', 'Submitted', 'Changes requested', 'Submitted',
  ])
  expect(decisions.every(e => e.review?.policy === 'Critical')).toBe(true)
  expect(decisions[0]?.reason).toBe(verified)
  expect(decisions[1]?.review?.reportIds).toEqual([dusk, comparison])
  expect(decisions[2]?.reason).toBe(finding)
  expect(decisions[3]?.review?.reportIds).toEqual([original])
  expect(() => reviewer('approve')).toThrow(/Unknown Studio command/)
  const action = {
    type: 'transition', id, to: 'Completed', version: pending.version, reason: 'Accept the revised palette.',
  }
  expect(await app.service.tasks(app.game, action)).toMatchObject({
    ok: false, error: expect.stringMatching(/desktop confirmation/),
  })
  const confirmTask = vi.fn<NonNullable<ProjectDialogs['confirmTask']>>()
    .mockResolvedValueOnce(false).mockResolvedValueOnce(true)
  const cancel = async () => null
  const desktop = new ProjectService(new ProjectDatabase(file), {
    folder: cancel, artwork: cancel, descriptor: cancel, backup: cancel, confirmTask,
  }, () => {})
  onTestFinished(() => desktop.close())
  expect(await desktop.tasks(app.game, action)).toMatchObject({
    ok: false, error: expect.stringMatching(/cancelled/),
  })
  expect(tasks()).toEqual(pending)
  expect((await desktop.tasks(app.game, action)).ok).toBe(true)
  expect(confirmTask).toHaveBeenLastCalledWith(
    app.db.get(app.game).name, pending.tasks[0], decisions[1], decisions[0], action.reason,
  )
  expect(tasks().tasks[0]?.status).toBe('Completed')
  expect(tasks().history[0]).toMatchObject({ actor: 'Local user', review: { kind: 'Approved' } })

  // A later approval must not overwrite either reviewer's original findings.
  const summary = await desktop.workSessions(app.game, { type: 'list', taskId: id })
  expect(summary).toMatchObject({
    ok: true,
    sessions: expect.arrayContaining([
      expect.objectContaining({ id: first.sessionId, featureId: pending.tasks[0]!.featureId, progress: 100 }),
      expect.objectContaining({ id: review.sessionId, command: 'changes-requested', summary: finding }),
      expect.objectContaining({ id: independent.sessionId, command: 'review-passed', summary: verified }),
    ]),
  })
  const detail = await desktop.workSessions(app.game, { type: 'detail', sessionId: revision.sessionId })
  expect(detail).toMatchObject({
    ok: true,
    session: { taskId: id, taskStatus: 'Completed', role: 'Owner' },
    events: [
      { command: 'start' },
      { command: 'evidence', eventId: dusk, files: ['Documentation/Dusk.md'] },
      { command: 'evidence', eventId: comparison, files: ['Documentation/RevisedPalette.md'] },
      { command: 'submit' },
    ],
  })
})
