import { randomUUID } from 'node:crypto'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { expect, it, onTestFinished } from 'vitest'
import { ProjectDatabase } from '../src/main/projects/database'
import { readReview } from '../src/main/tasks/records'
import { parseTaskAction } from '../src/main/tasks/validation'
import type { ActivityEvent } from '../src/shared/activity'
import type { TaskChange, TaskFields } from '../src/shared/tasks'
import { fixture } from './team-fixture'

const fields: TaskFields = {
  title: 'Door interaction',
  description: 'Check the latch.',
  category: 'Gameplay',
  priority: 'Medium',
  effortMinutes: null,
  tokenEstimate: null,
  dueDate: null,
  subtasks: [],
  criteria: [],
}

function report(projectId: string, value: Partial<ActivityEvent> = {}): ActivityEvent {
  return {
    schemaVersion: 1,
    eventId: randomUUID(),
    source: 'codex',
    timestamp: new Date().toISOString(),
    type: 'delivery.reported',
    projectId,
    payload: { summary: 'Adjusted the latch.' },
    ...value,
  }
}

async function setup() {
  const folder = mkdtempSync(join(tmpdir(), 'studio-delivery-'))
  const f = fixture(join(folder, 'library.sqlite'))
  onTestFinished(async () => {
    await f.service.close()
    rmSync(folder, { recursive: true, force: true, maxRetries: 3 })
  })
  const game = await f.createGame('Forest')
  const team = f.write({ type: 'fillDepartments' })
  const owners = team.members.filter((m) => m.departmentId)
  const build = f.db.gameBuild(game, { type: 'read' })
  if (!build.ok) throw Error(build.error)
  const read = () => {
    const reply = f.db.tasks(game, { type: 'read' })
    if (!reply.ok) throw Error(reply.error)
    return reply.snapshot
  }
  const apply = async (change: TaskChange) => {
    const reply = await f.service.tasks(game, { ...change, version: read().version })
    if (!reply.ok) throw Error(reply.error)
    return reply.snapshot
  }
  const planned = await apply({
    type: 'plan',
    featureId: build.build.features[0]!.id,
    entries: [fields, { ...fields, title: 'Window interaction' }],
  })
  const id = planned.tasks[0]!.id
  async function assign(index: number) {
    const owner = owners[index]!
    await apply({
      type: 'assign',
      teamRevision: team.revision,
      skillRevision: f.db.skills(game, { type: 'read' }).revision,
      id,
      value: {
        ownerId: owner.employeeId,
        departmentId: owner.departmentId!,
        reviewerId: owners[2]!.employeeId,
        instructions: '',
        skillIds: [],
      },
      reason: 'Review the interaction.',
    })
    await apply({ type: 'transition', id, to: 'In progress', reason: '' })
  }
  await assign(0)
  function record(...reports: ActivityEvent[]) {
    return f.db.appendActivity(
      game,
      reports.map((input) => ({ origin: 'report', input })),
    )
  }
  const submit = {
    type: 'transition',
    id,
    to: 'Internal review',
    reason: 'Check the latch.',
  } as const
  return { ...f, game, id, folder, read, record, apply, owners, assign, submit }
}

it('links chosen reports to one submission and preserves attribution across reassignment and restore', async () => {
  const f = await setup()
  const { game, id, db } = f
  const before = f.read()
  const owner = before.tasks[0]!.assignment!
  const skill = db.skills(game, { type: 'read' }).skills.find((s) => !s.archived)!
  const evidence = report(game, {
    taskId: id,
    employeeId: owner.ownerId,
    payload: {
      summary: 'Door ready for review.',
      previews: ['Art/Door.glb', 'Audio/Latch.wav', 'Art/Handle.jpeg', 'Art/Icon.png'],
      skills: [{ id: skill.id, version: skill.versions[0]!.version }],
    },
  })
  const test = report(game, { taskId: id, type: 'test.passed' })
  expect(f.record(evidence, test, report(game, { taskId: id }))).toBe(3)
  expect(f.read()).toEqual(before)
  const reportIds = [test.eventId, evidence.eventId]
  const first = await f.apply({ ...f.submit, reportIds })
  expect(first.history[0]?.review).toMatchObject({ kind: 'Submitted', reportIds })
  expect(first.tasks[0]?.status).toBe('Internal review')
  await f.apply({ type: 'transition', id, to: 'In progress', reason: 'Move the hinge.' })
  await f.apply({ type: 'transition', id, to: 'Assigned', reason: 'Switch owners.' })
  await f.assign(1)
  const revision = report(game, { taskId: id, employeeId: f.owners[1]!.employeeId })
  expect(f.record(revision)).toBe(1)
  await f.apply({ ...f.submit, type: 'move', beforeId: null, reportIds: [revision.eventId] })
  const ready = await f.apply({
    type: 'transition',
    id,
    to: 'Awaiting approval',
    reason: 'Checked the revised latch.',
  })
  expect(ready.history[0]?.review).not.toHaveProperty('reportIds')
  const deliveries = ready.history.filter((event) => event.review?.kind === 'Submitted')
  expect(deliveries[0]?.review?.reportIds).toEqual([revision.eventId])
  expect(deliveries[0]?.review?.ownerName).not.toBe(owner.ownerName)
  expect(deliveries[1]).toEqual(first.history[0])
  await expect(
    f.apply({ type: 'transition', id, to: 'Completed', reason: 'Accept.' }),
  ).rejects.toThrow(/desktop confirmation/)
  expect(f.read()).toEqual(ready)
  const copy = join(f.folder, 'copy.sqlite')
  const restored = join(f.folder, 'restored.sqlite')
  db.backup(copy)
  ProjectDatabase.restoreBackup(copy, restored)
  const reopened = new ProjectDatabase(restored)
  try {
    expect(reopened.tasks(game, { type: 'read' })).toEqual({ ok: true, snapshot: ready })
    const saved = reopened
      .activityPage(game)
      .records.find((r) => r.event.eventId === evidence.eventId)
    expect(saved).toMatchObject({ event: evidence, employeeName: owner.ownerName })
  } finally {
    reopened.close()
  }
  const sql = new DatabaseSync(copy)
  try {
    sql.prepare('DELETE FROM activity_events WHERE event_id=?').run(evidence.eventId)
  } finally {
    sql.close()
  }
  expect(() => ProjectDatabase.restoreBackup(copy, join(f.folder, 'broken.sqlite'))).toThrow()
})

it('rejects mixed, foreign, missing, unsafe and unlinked evidence without changing task history', async () => {
  const f = await setup()
  const { db, game, id } = f
  const before = f.read()
  const valid = report(game, { taskId: id })
  const wrong = report(game, { taskId: before.tasks[1]!.id })
  const unlinked = report(game)
  const unsafe = report(game, {
    taskId: id,
    payload: { summary: 'Unsafe', previews: ['../escape.png'] },
  })
  expect(f.record(valid, wrong, unlinked, unsafe)).toBe(3)
  const observed = report(game, {
    type: 'file.created',
    source: 'filesystem',
    payload: { summary: 'Created', files: ['Source/Game.h'] },
  })
  expect(db.appendActivity(game, [{ origin: 'observation', input: observed }])).toBe(1)
  const other = await f.createGame('Other')
  const foreign = report(other)
  expect(db.appendActivity(other, [{ origin: 'report', input: foreign }])).toBe(1)
  db.select(game)
  const request = { ...f.submit, version: before.version }
  for (const rejected of [
    wrong.eventId,
    unlinked.eventId,
    unsafe.eventId,
    observed.eventId,
    foreign.eventId,
    randomUUID(),
  ]) {
    const reply = await f.service.tasks(game, { ...request, reportIds: [valid.eventId, rejected] })
    expect(reply.ok).toBe(false)
    expect(f.read()).toEqual(before)
  }
  const reportIds = [valid.eventId]
  expect(db.tasks(game, { ...request, reportIds, reason: '' }).ok).toBe(false)
  expect(db.tasks(game, { ...request, reportIds, version: before.version - 1 }).ok).toBe(false)
  expect(f.read()).toEqual(before)
  const plain = await f.apply(f.submit)
  expect(plain.history[0]?.review).not.toHaveProperty('reportIds')
  expect(
    db.tasks(game, { ...request, type: 'move', beforeId: null, version: plain.version, reportIds }),
  ).toMatchObject({ ok: false, error: expect.stringMatching(/new submission/) })
  expect(f.read()).toEqual(plain)
})

it('allows only distinct, bounded report IDs on submissions and keeps older reviews readable', () => {
  const request = {
    type: 'transition',
    id: randomUUID(),
    to: 'Internal review',
    reason: 'Check.',
    version: 1,
  }
  const reportIds = Array.from({ length: 8 }, () => randomUUID())
  expect(parseTaskAction({ ...request, reportIds })).toEqual({ ...request, reportIds })
  for (const invalid of [
    undefined,
    [],
    [reportIds[0], reportIds[0]],
    [...reportIds, randomUUID()],
    ['file.png'],
    [{}],
  ])
    expect(() => parseTaskAction({ ...request, reportIds: invalid })).toThrow()
  expect(() => parseTaskAction({ ...request, to: 'Completed', reportIds })).toThrow()
  expect(() => parseTaskAction({ ...request, reportIds, previews: ['Art/Tree.png'] })).toThrow()
  const old = {
    kind: 'Submitted',
    policy: 'Routine',
    ownerName: '"'.repeat(80),
    reviewerName: 'A'.repeat(80),
  }
  expect(readReview(JSON.stringify(old))).toEqual(old)
  expect(readReview(JSON.stringify({ ...old, reportIds }))).toEqual({ ...old, reportIds })
  expect(() => readReview(JSON.stringify({ ...old, kind: 'Approved', reportIds }))).toThrow()
})
