import { randomUUID } from 'node:crypto'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { expect, it, onTestFinished } from 'vitest'
import { libraryVersion } from '../src/main/projects/database'
import { studioCommand } from '../src/main/studio/command'
import { defaults } from '../src/shared/integration'
import type { SkillMutation } from '../src/shared/skills'
import { taskProgress } from '../src/shared/task-progress'
import { reviewedScope } from './legacy/rehearsal'
import { setup } from './orchestration-fixture'
import { fixture, result } from './team-fixture'

const read = { type: 'read' } as const
const output = ['Documentation/Daylight.md', 'Documentation/Dusk.md']

async function designLibrary() {
  const folder = mkdtempSync(join(tmpdir(), 'studio-handoff-'))
  onTestFinished(() => rmSync(folder, { recursive: true, force: true, maxRetries: 3 }))
  const file = join(folder, 'studio.sqlite')
  const seed = await setup()
  const { game, owner, reviewer, db, tasks } = seed
  const { id: taskId, featureId, category, priority, assignment } = tasks().tasks[0]!
  const skill = (action: SkillMutation) =>
    db.skills(game, { ...action, revision: db.skills(game, read).revision })
  const draft = {
    name: 'route-contrast', description: 'Check route visibility.', discipline: 'Art',
    instructions: 'Compare the gate silhouette at noon and dusk.', files: [], tools: [],
  }
  const created = skill({ type: 'save', draft, skillId: null })
  const skillId = created.skills.find(s => s.versions[0]!.name === draft.name)!.id
  skill({ type: 'assign', skillId, employeeId: owner, assigned: true })
  function assign(id: string) {
    tasks({
      type: 'assign', id, version: tasks().version, reason: 'Use the approved design guidance.',
      teamRevision: result(db.team(game, read)).revision, skillRevision: db.skills(game, read).revision,
      value: { ownerId: owner, reviewerId: reviewer, departmentId: assignment!.departmentId,
        skillIds: [skillId], instructions: 'Document the two lighting conditions.' },
    })
  }
  assign(taskId)
  const added = tasks({
    type: 'save', id: null, featureId, version: tasks().version, reason: '',
    value: { title: 'Apply the approved palette', description: 'Update materials after sign-off.',
      category, priority, dueDate: null, effortMinutes: 30, tokenEstimate: null, criteria: [], subtasks: [] },
  })
  const dependent = added.tasks.find(t => t.id !== taskId)!.id
  assign(dependent)
  tasks({ type: 'dependencies', id: dependent, dependencies: [taskId],
    version: tasks().version, reason: 'Wait for design approval.' })
  // Version two exists in the library, but the design was assigned with version one.
  const newer = { ...draft, instructions: 'Compare a night-time snowstorm instead.' }
  skill({ type: 'save', skillId, draft: newer })
  const pinned = [{ id: skillId, version: 1, name: draft.name }]

  // Record failures through the legacy stores only. No provider or tool is started.
  await seed.enable()
  const scope = reviewedScope(db, game, {
    ...seed.scope, type: 'propose', revision: (await seed.preview()).revision,
  })
  const run = db.runs.propose(scope)
  db.runs.move(game, run.id, 'queued')
  db.runs.move(game, run.id, 'running')
  db.runs.move(game, run.id, 'failed')
  const liveId = db.live.begin(scope, {
    owner: scope.owner, reviewer: scope.reviewer, model: 'gpt-5.4', effort: 'medium', minutes: 5,
  })
  db.live.finish(liveId, 'failed', 'Fixture review could not connect.')
  await seed.service.provider({ type: 'set', mode: 'disabled' })
  db.setSetting('runs:pause:' + game, '1')
  const history = { runs: db.runs.list(game), live: db.live.list(game) }
  const other = await seed.createGame('Separate game')
  db.select(game)
  db.backup(file)
  const old = new DatabaseSync(file)
  try {
    old.exec(`DROP TABLE studio_reservations; DROP TABLE studio_events;
      DROP TABLE studio_sessions; DROP TABLE studio_receipts; PRAGMA user_version=23;`)
  } finally {
    old.close()
  }

  function open() {
    const app = fixture(file)
    const client = new DatabaseSync(file)
    async function close() {
      if (!client.isOpen) return
      client.close()
      await app.service.close()
    }
    onTestFinished(close)
    expect(client.prepare('PRAGMA user_version').get()?.user_version).toBe(libraryVersion)
    const context = (id = taskId) => studioCommand(client, 'context', {
      projectId: game, taskId: id,
    }) as { revision: string; sessionId: string | null }
    function request(name: string, summary: string, extra: object = {}, employeeId = owner, id = taskId) {
      const { revision, sessionId } = context(id)
      return { name, body: {
        projectId: game, taskId: id, employeeId, revision, requestId: randomUUID(), summary,
        ...(name === 'start' ? {} : { sessionId }), ...extra,
      } }
    }
    const send = ({ name, body }: ReturnType<typeof request>) => studioCommand(client, name, body) as {
      sessionId: string; eventId: string; status: string
    }
    const detail = (sessionId: string) => app.service.workSessions(game, { type: 'detail', sessionId })
    const page = () => app.db.activityPage(game).records
    const board = () => {
      const reply = app.db.tasks(game, read)
      if (!reply.ok) throw Error(reply.error)
      return reply.snapshot
    }
    return { ...app, close, context, request, send, detail, page, board }
  }
  return { game, taskId, featureId, dependent, owner, reviewer, pinned, draft, newer, history, other, open }
}

it('recovers an upgraded design attempt and preserves both evidence records through independent review', async () => {
  const { game, taskId, featureId, dependent, owner, reviewer, pinned, draft, newer, history, other, open } =
    await designLibrary()
  const first = open()
  const preferences = { ...defaults, motion: true, operationsFilter: 'attention' }
  expect(await first.service.integration({ type: 'preferences' })).toMatchObject({ preferences: defaults })
  expect((await first.service.integration({ type: 'save', preferences })).ok).toBe(true)
  expect(await first.service.integration({ type: 'status', projectId: game })).toMatchObject({
    status: { open: 0, blocked: 0, lastReportAt: null },
  })
  const plan = first.context()
  expect(plan).toMatchObject({
    sessionId: null, task: { status: 'Assigned' },
    handoff: { activeRole: 'Owner', owner: { employeeId: owner, skills: pinned } },
    brief: { text: expect.stringContaining(draft.instructions) },
  })
  expect(JSON.stringify(plan)).not.toContain(newer.instructions)
  const start = first.send(first.request('start', 'Compare the route silhouettes.', {
    execution: 'delegated', outputs: output,
  }))
  const daylight = first.request('evidence', 'The gate is readable in daylight.', { files: [output[0]] })
  const before = first.send(daylight)
  const interruption = first.send(first.request('interrupt', 'Dusk comparison is pending.'))
  const atPause = first.page()
  const snapshot = await first.detail(start.sessionId)
  expect(snapshot).toMatchObject({
    ok: true, session: { state: 'Interrupted', execution: 'delegated', lastEventId: interruption.eventId },
    outputs: output, skills: pinned,
  })
  await first.close()

  const next = open()
  const { send, request } = next
  next.db.select(other)
  expect(() => send(daylight)).toThrow(/Select this game/)
  expect((await next.detail(start.sessionId)).ok).toBe(false)
  expect(await next.service.workSessions(other, { type: 'list' })).toMatchObject({ sessions: [] })
  expect(next.db.activityPage(other).records).toEqual([])
  next.db.select(game)
  expect(await next.detail(start.sessionId)).toEqual(snapshot)
  expect(send(daylight)).toEqual(before)
  expect(() => send({ ...daylight, body: { ...daylight.body, summary: 'Different conclusion.' } })).toThrow()
  expect(() => send(request('progress', 'Continuing without recovery.'))).toThrow(/reconcile/)
  expect(() => send(request('reconcile', 'Resume old report.', {
    lastEventId: before.eventId, decision: 'resume',
  }))).toThrow()
  expect(next.page()).toEqual(atPause)
  const resumed = send(request('reconcile', 'Resume the dusk comparison.', {
    lastEventId: interruption.eventId, decision: 'resume',
  }))
  expect(resumed.sessionId).toBe(start.sessionId)
  send(request('checklist', 'Both lighting conditions are readable.', { criteria: [1] }))
  const after = send(request('evidence', 'The gate remains visible at dusk.', { files: [output[1]] }))
  for (const legacy of [history.runs[0]!, history.live[0]!])
    expect(() => send(request('submit', 'Unrelated history.', { reportIds: [legacy.id] }))).toThrow()
  const reportIds = [before.eventId, after.eventId]
  const reports = reportIds.map((eventId, i) => ({ eventId, files: [output[i]] }))
  expect(send(request('submit', 'Review both conditions.', { reportIds })).status).toBe('Internal review')
  expect(next.context()).toMatchObject({
    handoff: { activeRole: 'Reviewer', reviewer: { employeeId: reviewer } }, submission: { reports },
  })
  expect(() => send(request('start', 'Review own delivery.'))).toThrow()
  const review = send(request('start', 'Check both evidence records.', {}, reviewer))
  const decision = request('review', 'Contrast holds in both lighting conditions.', { decision: 'pass' }, reviewer)
  const pass = send(decision)
  expect(pass.status).toBe('Awaiting approval')
  const pending = next.board()
  const recorded = next.page()
  await next.close()

  const final = open()
  const { service } = final
  expect(final.send(decision)).toEqual(pass)
  expect(final.send(daylight)).toEqual(before)
  expect(final.context()).toMatchObject({ sessionId: null, submission: { reports }, handoff: { activeRole: null } })
  expect(await service.workSessions(game, { type: 'list' })).toMatchObject({
    counts: { all: 2, open: 0, closed: 2 },
    sessions: [
      { id: review.sessionId, role: 'Reviewer', employeeId: reviewer, taskStatus: 'Awaiting approval' },
      { id: start.sessionId, role: 'Owner', employeeId: owner, taskStatus: 'Awaiting approval' },
    ],
  })
  const ownerDetail = await final.detail(start.sessionId)
  if (!ownerDetail.ok || ownerDetail.type !== 'detail') throw Error('Missing design history.')
  expect(ownerDetail.skills).toEqual(pinned)
  expect(ownerDetail.events.filter(e => e.command === 'evidence').map(({ eventId, files }) =>
    ({ eventId, files }))).toEqual(reports)
  expect(recorded.map(r => r.event.eventId).reverse()).toEqual([
    ...ownerDetail.events.map(e => e.eventId), review.eventId, pass.eventId,
  ])
  expect(await service.activitySignals(game)).toEqual({ ok: true, signals: [] })
  expect(pending.history.find(e => e.review?.kind === 'Submitted')?.review?.reportIds).toEqual(reportIds)
  expect(pending.tasks.find(t => t.id === taskId)).toMatchObject({ status: 'Awaiting approval' })
  expect(pending.tasks.find(t => t.id === dependent)).toMatchObject({ status: 'Assigned', dependencies: [taskId] })
  expect(taskProgress(pending.tasks, [featureId])).toMatchObject({ total: 2, completed: 0, ready: false })
  expect(() => final.send(final.request('start', 'Apply the palette.', {}, owner, dependent))).toThrow(/prerequisites/)
  expect(await service.tasks(game, {
    type: 'transition', id: taskId, to: 'Completed', version: pending.version, reason: 'Check approval gate.',
  })).toMatchObject({ ok: false, error: expect.stringMatching(/desktop confirmation/) })
  expect(final.board()).toEqual(pending)
  expect(final.page()).toEqual(recorded)
  expect(await service.integration({ type: 'preferences' })).toMatchObject({ preferences })
  expect(await service.runs(game, read)).toMatchObject({ snapshot: { runs: history.runs } })
  expect(await service.liveReview(game, read)).toMatchObject({ runs: history.live })
  expect(final.db.getSetting('orchestration:mode')).toBe('disabled')
  expect(final.db.getSetting('runs:pause:' + game)).toBe('1')
})
