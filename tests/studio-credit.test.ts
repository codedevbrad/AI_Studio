import { spawnSync } from 'node:child_process'
import { randomUUID } from 'node:crypto'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { expect, it, onTestFinished } from 'vitest'
import { effectiveSkills } from '../src/shared/skills'
import { setup } from './orchestration-fixture'
import { result } from './team-fixture'

type Reply = Record<string, unknown>

async function library() {
  const root = mkdtempSync(join(tmpdir(), 'studio-credit-'))
  onTestFinished(() => rmSync(root, { recursive: true, force: true, maxRetries: 3 }))
  const app = await setup(join(root, 'AI Studio', 'studio.sqlite'))
  const ids = { projectId: app.game, taskId: app.scope.taskId }

  // Each CLI call sees only this test's profile. Read its writes back through the open app.
  function run(command: string, body: object, ok = true): Reply {
    const child = spawnSync(process.execPath, [resolve('scripts/studio.mjs'), command], {
      input: JSON.stringify(body), encoding: 'utf8', timeout: 10000, windowsHide: true,
      env: {
        SystemRoot: process.env.SystemRoot, APPDATA: root, LOCALAPPDATA: root, USERPROFILE: root,
        TEMP: root, TMP: root, HOME: root, XDG_CONFIG_HOME: root,
      },
    })
    if (child.error) throw child.error
    expect(child.status, child.stderr || child.stdout).toBe(ok ? 0 : 1)
    const reply: Reply = JSON.parse(child.stdout)
    expect(reply.ok).toBe(ok)
    if (!ok) expect(reply.error).toEqual(expect.stringMatching(/\S/))
    return reply
  }
  const context = () => run('context', ids)
  const session = (sessionId: unknown) => run('session', { projectId: app.game, sessionId })
  function request(before: Reply, fields: object = {}) {
    return {
      ...ids, employeeId: app.owner, requestId: randomUUID(), revision: before.revision,
      summary: 'Fixture palette comparison.', ...(before.sessionId ? { sessionId: before.sessionId } : {}),
      ...fields,
    }
  }
  return { ...app, ids, run, context, request, session }
}

it.each([
  ['coordinated', 'Codex', 'codex'],
  ['delegated', 'Delegated', 'codex'],
  ['manual', 'Manual', 'tool'],
  ['external', 'External', 'tool'],
])('keeps %s credit on the entire attempt, including later changes', async (execution, label, source) => {
  const { run, request, session, context, ids, db, game, tasks, owner } = await library()
  const before = context()
  const plan = tasks().tasks[0]!.assignment!
  const first = run('start', request(before, { execution }))
  expect(first.execution).toBe(execution)
  const actor = label + ' · ' + plan.ownerName
  expect(tasks().history[0]?.actor).toBe(actor)
  run('progress', request(first, { execution: 'coordinated' }), false)
  const checked = run('checklist', request(first, { criteria: [1] }))
  expect(tasks().history[0]?.actor).toBe(actor)
  expect(run('finish', request(checked)).execution).toBe(execution)
  const saved = session(first.sessionId)
  expect(saved.session).toMatchObject({
    ...ids, role: 'Owner', state: 'Finished', employeeId: owner,
    snapshot: { execution, employee: plan.ownerName, assignment: plan, handoff: before.handoff },
  })
  expect(saved.events).toHaveLength(3)
  expect(run('session', ids).sessions).toMatchObject([{ id: first.sessionId, execution }])
  const records = db.activityPage(game).records
  expect(records).toHaveLength(3)
  for (const { event } of records)
    expect(event).toMatchObject({ ...ids, employeeId: owner, sessionId: first.sessionId, source })
}, 30000)

it('resolves pinned skills and project guidance without treating an assignment as work', async () => {
  const { db, game, tasks, owner, reviewer, skill, ids, run, request, context, session } = await library()
  const prior = context()
  const plan = tasks().tasks[0]!.assignment!
  function guide(instructions: string) {
    return db.skills(game, {
      type: 'override', employeeId: owner, skillId: skill.id, instructions,
      revision: db.skills(game, { type: 'read' }).revision,
    })
  }
  const instructions = 'Keep the winter trail visible.'
  const skills = guide(instructions)
  const reviewerSkills = effectiveSkills(skills, reviewer).map(({ skill, version }) => ({
    id: skill.id, name: version.name, version: version.version,
  }))
  const current = context()
  expect(current).toMatchObject({
    sessionId: null,
    task: { status: 'Assigned', assignment: plan },
    handoff: {
      activeRole: 'Owner',
      owner: {
        employeeId: owner, name: plan.ownerName, departmentId: plan.departmentId,
        department: plan.departmentName, skills: plan.skills,
        agentId: skills.identities.find(i => i.employeeId === owner)!.agentId,
      },
      reviewer: { employeeId: reviewer, name: plan.reviewerName, skills: reviewerSkills },
    },
    brief: { text: expect.stringContaining(instructions) },
  })
  expect(current.brief).toMatchObject({ text: expect.stringContaining(plan.instructions) })
  run('start', request(prior), false)
  run('start', request(current, { execution: 'unknown' }), false)
  expect(run('session', ids).sessions).toEqual([])
  expect(db.activityPage(game).records).toEqual([])
  const started = run('start', request(current, { execution: 'delegated' }))
  guide('Switch to dusk lighting.')
  const updated = context()
  expect(updated.revision).not.toBe(started.revision)
  run('progress', request(started), false)
  run('progress', request(updated), false)
  expect(session(started.sessionId).events).toHaveLength(1)
  const closed = run('reconcile', request(updated, { decision: 'release', lastEventId: started.eventId }))
  expect(closed.state).toBe('Cancelled')
  expect(run('start', request(context())).sessionId).not.toEqual(started.sessionId)
}, 30000)

it('invalidates an ownership change at the same stage and preserves the earlier credit', async () => {
  const { db, game, ids, tasks, owner, reviewer, request, context, session, run } = await library()
  const first = run('start', request(context(), { execution: 'delegated' }))
  run('finish', request(first))
  const prior = session(first.sessionId)
  const reason = 'Transfer the next comparison to a different specialist.'
  const id = ids.taskId
  const returned = tasks({ type: 'transition', id, version: tasks().version, to: 'Assigned', reason })
  const before = context()
  const team = result(db.team(game, { type: 'read' }))
  const next = team.members.find(m => m.employeeId !== owner && m.employeeId !== reviewer && m.departmentId)!
  const employeeId = next.employeeId
  const reassigned = tasks({
    type: 'assign', id, version: returned.version, reason, teamRevision: team.revision,
    skillRevision: db.skills(game, { type: 'read' }).revision,
    value: {
      ownerId: employeeId, reviewerId: reviewer, departmentId: next.departmentId!,
      skillIds: [], instructions: 'Use the evening concept.',
    },
  })
  expect(reassigned.tasks[0]?.status).toBe('Assigned')
  const after = context()
  expect(after.handoff).toMatchObject({ owner: { employeeId } })
  run('start', request(before, { employeeId }), false)
  run('start', request(after, { employeeId: owner }), false)
  run('start', request(after, { employeeId: reviewer }), false)
  expect(tasks()).toEqual(reassigned)
  const second = run('start', request(after, { employeeId, execution: 'manual' }))
  expect(session(second.sessionId).session).toMatchObject({
    employeeId, snapshot: { execution: 'manual', handoff: after.handoff },
  })
  expect(session(first.sessionId)).toEqual(prior)
  expect(prior.session).toMatchObject({ employeeId: owner, snapshot: { execution: 'delegated' } })
  expect(db.activityPage(game).records.map(r => r.event.employeeId)).toEqual([employeeId, owner, owner])
}, 30000)

it('isolates attempts by project and gives review work only to the assigned reviewer', async () => {
  const { db, game, ids, createGame, reviewer, run, context, request, session } = await library()
  const started = run('start', request(context()))
  const other = await createGame('Other fixture')
  run('session', { projectId: other, sessionId: started.sessionId }, false)
  run('context', { ...ids, projectId: other }, false)
  run('progress', request(started), false)
  expect(db.activityPage(other).records).toEqual([])
  db.select(game)
  const checked = run('checklist', request(context(), { criteria: [1] }))
  const evidence = run('evidence', request(checked, { files: ['Docs/Palette.md'] }))
  run('submit', request(evidence, { reportIds: [evidence.eventId] }))
  const reviewing = context()
  expect(reviewing.handoff).toMatchObject({ activeRole: 'Reviewer', reviewer: { employeeId: reviewer } })
  run('start', request(reviewing, { execution: 'manual' }), false)
  const review = run('start', request(reviewing, { execution: 'external', employeeId: reviewer }))
  run('review', request(review, { decision: 'pass' }), false)
  const passed = run('review', request(review, { employeeId: reviewer, decision: 'pass' }))
  expect(passed.status).toBe('Awaiting approval')
  expect(session(review.sessionId).session).toMatchObject({
    role: 'Reviewer', employeeId: reviewer, snapshot: { execution: 'external', handoff: reviewing.handoff },
  })
}, 30000)
