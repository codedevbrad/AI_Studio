import { randomUUID } from 'node:crypto'
import { DatabaseSync } from 'node:sqlite'
import { expect, it, onTestFinished, vi } from 'vitest'
import { ProjectDatabase } from '../src/main/projects/database'
import type { ProjectDialogs } from '../src/main/projects/service'
import { LegacyService as ProjectService } from './legacy/service'
import { checkRehearsal, readReview } from '../src/main/tasks/records'
import { parseTaskAction } from '../src/main/tasks/validation'
import type { RunAction } from '../src/shared/runs'
import type { Task, TaskChange, TaskFields } from '../src/shared/tasks'

it('keeps rehearsal context on one submission through changes, review and explicit approval', async () => {
  const db = new ProjectDatabase(':memory:')
  const cancel = async () => null
  const confirmTask = vi
    .fn<NonNullable<ProjectDialogs['confirmTask']>>()
    .mockResolvedValueOnce(false)
    .mockResolvedValue(true)
  const service = new ProjectService(
    db,
    {
      folder: cancel,
      descriptor: cancel,
      artwork: cancel,
      backup: cancel,
      confirmTask,
    },
    () => {},
  )
  onTestFinished(() => service.close())
  const create = await service.request({
    type: 'create',
    name: 'Meadow',
    kind: 'plan',
    description: '',
  })
  if (!create.ok) throw Error(create.error)
  const game = create.library.activeId!
  const read = { type: 'read' } as const
  const inspect = () => {
    const reply = db.tasks(game, read)
    if (!reply.ok) throw Error(reply.error)
    return reply.snapshot
  }
  const apply = async (change: TaskChange) => {
    const reply = await service.tasks(game, { ...change, version: inspect().version })
    if (!reply.ok) throw Error(reply.error)
    return reply.snapshot
  }
  const run = async (action: RunAction) => {
    const reply = await service.runs(game, action)
    if (!reply.ok) throw Error(reply.error)
    return reply.snapshot.runs[0]!
  }
  const build = db.gameBuild(game, read)
  const team = db.team(game, read)
  if (!build.ok || !team.ok) throw Error('Missing game fixture')
  const owner = team.team.members[0]!
  const reviewer = team.team.members[1]!
  const featureId = build.build.features[0]!.id
  const value: TaskFields = {
    title: 'Compare skies',
    description: 'Review two palette studies.',
    category: 'Art & Assets',
    priority: 'Medium',
    effortMinutes: null,
    dueDate: null,
    tokenEstimate: null,
    criteria: [{ text: 'Both versions checked', done: false }],
    subtasks: [],
  }
  const saved = await apply({ type: 'save', featureId, id: null, reason: '', value })
  const id = saved.tasks[0]!.id
  await apply({
    type: 'assign',
    id,
    reason: '',
    teamRevision: team.team.revision,
    skillRevision: db.skills(game, read).revision,
    value: {
      ownerId: owner.employeeId,
      departmentId: owner.departmentId!,
      reviewerId: reviewer.employeeId,
      instructions: '',
      skillIds: [],
    },
  })
  const transition = { type: 'transition', id } as const
  const before = await apply({ ...transition, to: 'In progress', reason: '' })
  await service.provider({ type: 'set', mode: 'manual' })
  const scope = { taskId: id, inputs: [], outputs: [] }
  const brief = await service.executionBrief(game, { type: 'preview', ...scope }, () => {})
  if (!brief.ok) throw Error(brief.error)
  const proposal = await run({ type: 'propose', ...scope, revision: brief.brief.revision })
  const rehearsalRunId = proposal.id
  await run({ type: 'approve', ids: [rehearsalRunId] })
  expect((await run({ type: 'advance' })).state).toBe('delivered')
  expect(inspect()).toEqual(before)

  const submit = { ...transition, to: 'Internal review', reason: 'Checked both studies.' } as const
  await expect(apply({ ...submit, rehearsalRunId })).rejects.toThrow(/criteria/)
  expect(inspect()).toEqual(before)
  await apply({
    type: 'save',
    featureId,
    id,
    reason: 'Manual comparison.',
    value: { ...value, criteria: [{ text: 'Both versions checked', done: true }] },
  })
  await expect(apply({ ...submit, rehearsalRunId, reason: '' })).rejects.toThrow(/evidence/)
  await expect(apply({ ...submit, rehearsalRunId: randomUUID() })).rejects.toThrow(/rehearsal/)
  const original = await apply({ ...submit, type: 'move', beforeId: null })
  await apply({ ...transition, to: 'In progress', reason: 'Check contrast again.' })
  const linked = await apply({ ...submit, rehearsalRunId })
  expect(linked.history[0]?.review).toMatchObject({ kind: 'Submitted', rehearsalRunId })
  expect(linked.history[2]).toEqual(original.history[0])
  expect(original.history[0]?.review).not.toHaveProperty('rehearsalRunId')
  await expect(apply({ ...transition, to: 'Completed', reason: 'Shortcut' })).rejects.toThrow()
  const reviewed = await apply({
    ...transition,
    to: 'Awaiting approval',
    reason: 'Contrast checked.',
  })
  const accept = { ...transition, to: 'Completed', reason: 'Manual approval.' } as const
  await expect(apply(accept)).rejects.toThrow(/cancelled/)
  expect(inspect()).toEqual(reviewed)
  const completed = await apply(accept)
  expect(confirmTask.mock.calls[1]?.[2]).toEqual(linked.history[0])
  expect(completed.history[0]?.review?.kind).toBe('Approved')
  expect(completed.history.filter((event) => event.review?.rehearsalRunId)).toEqual([
    linked.history[0],
  ])
  expect(db.gameBuild(game, read)).toMatchObject({ build: { features: build.build.features } })
})

it('accepts only a matching, delivered rehearsal with complete, conflict-free evidence', () => {
  const db = new DatabaseSync(':memory:')
  onTestFinished(() => db.close())
  db.exec(`CREATE TABLE agent_runs(id, project_id, task_id, state, employee_id, snapshot);
    CREATE TABLE run_deliveries(run_id, evidence);
    INSERT INTO agent_runs VALUES ('r','g','t','delivered','a','{"reviewerId":"b"}')`)
  const assignment: NonNullable<Task['assignment']> = {
    ownerId: 'a',
    reviewerId: 'b',
    ownerName: 'Owner',
    reviewerName: 'Reviewer',
    departmentId: 'd',
    departmentName: 'Design',
    instructions: '',
    skillIds: [],
    skills: [],
  }
  const check = () => checkRehearsal(db, 'g', 't', 'r', assignment)
  expect(check).toThrow()
  db.exec(`INSERT INTO run_deliveries VALUES ('r','{"partial":false,"conflicts":[]}')`)
  expect(check).not.toThrow()
  expect(() => checkRehearsal(db, 'other', 't', 'r', assignment)).toThrow()
  expect(() => checkRehearsal(db, 'g', 'other', 'r', assignment)).toThrow()
  for (const mismatch of [{ ownerId: 'other' }, { reviewerId: 'other' }])
    expect(() => checkRehearsal(db, 'g', 't', 'r', { ...assignment, ...mismatch })).toThrow()
  db.exec("UPDATE agent_runs SET state='interrupted'")
  expect(check).toThrow()
  db.exec("UPDATE agent_runs SET state='delivered'")
  for (const invalid of [
    { partial: true, conflicts: [] },
    { partial: false, conflicts: ['file'] },
    {},
  ]) {
    db.prepare('UPDATE run_deliveries SET evidence=?').run(JSON.stringify(invalid))
    expect(check).toThrow()
  }
})

it('allows reports and rehearsal context together and rejects malformed or misplaced references', () => {
  const links = { rehearsalRunId: randomUUID(), reportIds: [randomUUID()] }
  const request = {
    type: 'move',
    id: randomUUID(),
    version: 3,
    beforeId: null,
    to: 'Internal review',
    reason: 'Comparison complete',
    ...links,
  }
  expect(parseTaskAction(request)).toEqual(request)
  const review = {
    kind: 'Submitted',
    ownerName: 'A',
    reviewerName: 'B',
    policy: 'Routine',
    ...links,
  }
  expect(readReview(JSON.stringify(review))).toEqual(review)
  expect(() => readReview(JSON.stringify({ ...review, kind: 'Review passed' }))).toThrow()
  expect(() => parseTaskAction({ ...request, to: 'Completed' })).toThrow()
  for (const rehearsalRunId of [null, 'test', [randomUUID()]]) {
    expect(() => parseTaskAction({ ...request, rehearsalRunId })).toThrow()
    expect(() => readReview(JSON.stringify({ ...review, rehearsalRunId }))).toThrow()
  }
})
