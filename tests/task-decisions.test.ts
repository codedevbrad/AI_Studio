import { afterEach, expect, it, vi } from 'vitest'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { ProjectService, type ProjectDialogs } from '../src/main/projects/service'
import { fixture } from './team-fixture'
import type { TaskFields, TaskChange, TaskSnapshot } from '../src/shared/tasks'
import { parseTaskAction } from '../src/main/tasks/validation'

const close: Array<() => Promise<void>> = []
afterEach(async () => {
  while (close.length) await close.pop()!()
})
const field: TaskFields = {
  title: 'Step one',
  description: 'Create the prototype',
  category: 'Gameplay',
  priority: 'Medium',
  subtasks: [],
  criteria: [],
  effortMinutes: null,
  tokenEstimate: null,
  dueDate: null,
}
const rows = [field, { ...field, title: 'Step two', description: '' }]

async function setup() {
  const dir = mkdtempSync(join(tmpdir(), 'studio-signoff-'))
  const file = join(dir, 'fixture.sqlite')
  const f = fixture(file)
  const confirm = vi.fn<NonNullable<ProjectDialogs['confirmTask']>>().mockResolvedValue(false)
  const cancel = async () => null
  const service = new ProjectService(
    f.db,
    { confirmTask: confirm, folder: cancel, descriptor: cancel, backup: cancel, artwork: cancel },
    () => {},
  )
  close.push(async () => {
    await service.close()
    rmSync(dir, { recursive: true, force: true, maxRetries: 4 })
  })
  const game = await f.createGame('Test scope')
  const build = f.db.gameBuild(game, { type: 'read' })
  if (!build.ok) throw new Error(build.error)
  const featureId = build.build.features[0]!.id
  const snapshot = (): TaskSnapshot => {
    const result = f.db.tasks(game, { type: 'read' })
    if (!result.ok) throw new Error(result.error)
    return result.snapshot
  }
  const write = async (change: TaskChange) => {
    const result = await service.tasks(game, { ...change, version: snapshot().version })
    if (!result.ok) throw new Error(result.error)
    return result.snapshot
  }
  return {
    ...f,
    writeTeam: () => f.write({ type: 'fillDepartments' }),
    game,
    service,
    confirm,
    file,
    featureId,
    snapshot,
    write,
  }
}
it('commits exactly the selected entries once and rejects stale, fabricated or unsafe plan data', async () => {
  const f = await setup()
  const before = f.snapshot()
  const plan = { type: 'plan', featureId: f.featureId, entries: rows, version: before.version }
  for (const entries of [
    [],
    Array(26).fill(field),
    [field, { ...field, title: ' step    ONE ' }],
    [field, { ...field, criteria: [{ text: 'Passed', done: true }] }],
    [field, { ...field, ownerId: 'invalid' }],
    [field, { ...field, status: 'Completed' }],
    [field, { ...field, dueDate: '2028-02-30' }],
  ]) {
    expect(() => parseTaskAction({ ...plan, entries })).toThrow()
    expect((await f.service.tasks(f.game, { ...plan, entries })).ok).toBe(false)
  }
  expect(f.snapshot()).toEqual(before)
  const reply = await f.service.tasks(f.game, plan)
  expect(reply.ok).toBe(true)
  const saved = f.snapshot()
  expect(saved.version).toBe(before.version + 1)
  expect(saved.tasks.map((t) => [t.number, t.status, t.assignment])).toEqual([
    [1, 'Planning', null],
    [2, 'Backlog', null],
  ])
  expect(saved.history).toHaveLength(2)
  expect(saved.history.every((e) => e.actor === 'Local user' && e.reason.includes('Codex'))).toBe(
    true,
  )
  expect((await f.service.tasks(f.game, plan)).ok).toBe(false)
  expect(f.snapshot()).toEqual(saved)
  const other = await f.createGame('Other')
  expect((await f.service.tasks(other, plan)).ok).toBe(false)
  expect((await f.service.tasks(f.game, plan)).ok).toBe(false)
})
it('rolls back the first task, numbering, history and game version if the second insert fails', async () => {
  const f = await setup()
  const db = new DatabaseSync(f.file)
  try {
    db.exec(
      "CREATE TRIGGER fail_second BEFORE INSERT ON tasks WHEN NEW.number=2 BEGIN SELECT RAISE(ABORT,'test fault'); END",
    )
  } finally {
    db.close()
  }
  const before = f.snapshot()
  await expect(f.write({ type: 'plan', featureId: f.featureId, entries: rows })).rejects.toThrow()
  expect(f.snapshot()).toEqual(before)
  expect(
    (await f.write({ type: 'plan', featureId: f.featureId, entries: [field] })).tasks[0]?.number,
  ).toBe(1)
})
it('protects approved scope from proposed plans', async () => {
  const f = await setup()
  const build = f.db.gameBuild(f.game, { type: 'read' })
  if (!build.ok) throw new Error(build.error)
  const milestoneId = build.build.milestones[1]!.id
  const result = f.db.gameBuild(f.game, {
    type: 'feature',
    id: null,
    version: build.build.version,
    value: {
      title: 'Small test',
      description: '',
      kind: 'Fix',
      status: 'Done',
      category: 'Gameplay',
      milestoneId,
    },
  })
  if (!result.ok) throw new Error(result.error)
  const featureId = result.build.features.find((c) => c.milestoneId === milestoneId)!.id
  expect(
    f.db.gameBuild(f.game, { type: 'approve', id: milestoneId, version: result.build.version }).ok,
  ).toBe(true)
  const before = f.snapshot()
  await expect(f.write({ type: 'plan', featureId, entries: rows })).rejects.toThrow(/Reopen/)
  expect(f.snapshot()).toEqual(before)
})
async function review() {
  const f = await setup()
  const team = f.writeTeam()
  const owner = team.members.find((m) => m.departmentId)!
  const reviewer = team.members.find((m) => m.employeeId !== owner.employeeId)!
  const saved = await f.write({ type: 'plan', featureId: f.featureId, entries: rows })
  const id = saved.tasks[0]!.id
  await f.write({
    type: 'assign',
    id,
    reason: 'Staffing',
    teamRevision: team.revision,
    skillRevision: f.db.skills(f.game, { type: 'read' }).revision,
    value: {
      ownerId: owner.employeeId,
      reviewerId: reviewer.employeeId,
      departmentId: owner.departmentId!,
      skillIds: [],
      instructions: '',
    },
  })
  await f.write({ type: 'transition', id, to: 'In progress', reason: '' })
  const submit = {
    type: 'transition',
    id,
    to: 'Internal review',
    reason: 'Changed the test room. Three checks passed.',
  } as const
  await f.write(submit)
  await f.write({
    type: 'transition',
    id,
    to: 'Awaiting approval',
    reason: 'Reviewed all three checks.',
  })
  return { ...f, id }
}
it.each(['transition', 'move'])(
  'requires technical sign-off through %s and preserves the evidence on cancellation',
  async (type) => {
    const f = await review()
    const before = f.snapshot()
    const change = {
      type,
      id: f.id,
      to: 'Completed',
      version: before.version,
      reason: 'Scope accepted',
      ...(type === 'move' ? { beforeId: null } : {}),
    }
    for (const invalid of [
      { ...change, approved: true },
      { ...change, reason: '' },
      { ...change, version: before.version - 1 },
    ])
      expect((await f.service.tasks(f.game, invalid)).ok).toBe(false)
    expect(f.confirm).not.toHaveBeenCalled()
    expect(await f.service.tasks(f.game, change)).toMatchObject({
      ok: false,
      error: expect.stringMatching(/cancelled/),
    })
    expect(f.confirm).toHaveBeenCalledWith(
      'Test scope',
      expect.objectContaining({ id: f.id }),
      expect.objectContaining({ reason: 'Changed the test room. Three checks passed.' }),
      expect.objectContaining({ reason: 'Reviewed all three checks.' }),
      'Scope accepted',
    )
    expect(f.snapshot()).toEqual(before)
    f.confirm.mockResolvedValueOnce(true)
    expect((await f.service.tasks(f.game, change)).ok).toBe(true)
    const saved = f.snapshot()
    expect(saved.tasks[0]?.status).toBe('Completed')
    expect(saved.history[0]?.review?.kind).toBe('Approved')
    expect(f.confirm).toHaveBeenCalledTimes(2)
  },
)
it('checks the version again after the desktop prompt', async () => {
  const f = await review()
  const version = f.snapshot().version
  f.confirm.mockImplementationOnce(async () => {
    expect(
      f.db.tasks(f.game, { type: 'plan', featureId: f.featureId, entries: [field], version }).ok,
    ).toBe(true)
    return true
  })
  expect(
    (
      await f.service.tasks(f.game, {
        type: 'transition',
        id: f.id,
        to: 'Completed',
        reason: 'Confirmed',
        version,
      })
    ).ok,
  ).toBe(false)
  expect(f.snapshot().tasks[0]?.status).toBe('Awaiting approval')
  expect(f.snapshot().history.some((e) => e.review?.kind === 'Approved')).toBe(false)
})
