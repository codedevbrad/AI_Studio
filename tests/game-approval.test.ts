import { expect, it, onTestFinished, vi } from 'vitest'
import { ProjectService, type ProjectDialogs } from '../src/main/projects/service'
import { categories, workTypes, type BuildReply } from '../src/shared/game-build'
import { availableCards, milestonePlan, readyForApproval } from '../src/shared/milestone-plan'
import { fixture } from './team-fixture'

function checked(reply: BuildReply) {
  if (!reply.ok) throw new Error(reply.error)
  return reply.build
}

async function reviewFixture() {
  const { db, createGame, service: original } = fixture()
  const confirm = vi.fn<NonNullable<ProjectDialogs['confirmMilestone']>>().mockResolvedValue(false)
  const cancel = async () => null
  const service = new ProjectService(
    db,
    {
      folder: cancel,
      descriptor: cancel,
      artwork: cancel,
      backup: cancel,
      confirmMilestone: confirm,
    },
    () => {},
  )
  onTestFinished(() => service.close())
  const game = await createGame('North')
  const read = () => checked(db.gameBuild(game, { type: 'read' }))
  const stage = read().milestones[1]!
  const request = (type: 'approve' | 'reopen', version = read().version) => ({
    type,
    id: stage.id,
    version,
  })
  const ready = () =>
    checked(
      db.gameBuild(game, {
        type: 'feature',
        version: read().version,
        id: null,
        value: {
          title: 'First session',
          description: '',
          category: 'Gameplay',
          kind: 'Major feature',
          status: 'Done',
          milestoneId: stage.id,
        },
      }),
    )
  return { db, game, stage, service, original, read, request, ready, confirm }
}

it('checks required work before prompting, ignoring open plans in other milestones', async () => {
  const { game, service, stage, ready, read, request, confirm } = await reviewFixture()
  const { features } = ready()
  const featureIds = [features.find((f) => f.milestoneId === stage.id)!.id, features[0]!.id]
  for (const featureId of featureIds) {
    const result = await service.tasks(game, {
      type: 'save',
      id: null,
      version: read().version,
      featureId,
      reason: '',
      value: {
        title: 'Playtest checklist',
        description: '',
        category: 'Gameplay',
        priority: 'Medium',
        effortMinutes: null,
        tokenEstimate: null,
        dueDate: null,
        subtasks: [],
        criteria: [],
      },
    })
    expect(result.ok).toBe(true)
  }
  const before = read()
  expect(await service.gameBuild(game, request('approve'))).toMatchObject({
    ok: false,
    error: expect.stringMatching(/required tasks/),
  })
  expect(confirm).not.toHaveBeenCalled()
  expect(read()).toEqual(before)
  const snapshot = await service.tasks(game, { type: 'read' })
  if (!snapshot.ok) throw new Error(snapshot.error)
  const cancel = await service.tasks(game, {
    type: 'transition',
    id: snapshot.snapshot.tasks[0]!.id,
    to: 'Cancelled',
    reason: 'Removed from scope',
    version: before.version,
  })
  expect(cancel.ok).toBe(true)
  await service.gameBuild(game, request('approve'))
  expect(confirm).toHaveBeenCalledWith('North', stage.title, 'approve', 1, 0)
})

it('offers 48 optional cards with stable unique keys, valid categories and useful briefs', async () => {
  const { read } = await reviewFixture()
  const { milestones, features } = read()
  const keys = milestonePlan.flatMap((m) => m.cards.map((c) => c.key))
  expect(new Set(keys).size).toBe(55)
  expect(new Set(milestonePlan.map((m) => m.key)).size).toBe(8)
  expect(milestones.map((m) => availableCards(m, features).length)).toEqual([
    0, 7, 7, 8, 6, 7, 7, 6,
  ])
  for (const stage of milestonePlan) {
    expect(stage.criteria.trim()).not.toBe('')
    for (const card of stage.cards) {
      expect(card.key).toMatch(/^[a-z][a-z0-9-]{0,63}$/)
      expect(categories).toContain(card.category)
      expect(workTypes).toContain(card.kind)
      expect(card.description.trim()).not.toBe('')
    }
  }
})

it('refuses fabricated decisions, invalid suggestions and premature reviews before any prompt', async () => {
  const { game, stage, service, read, request, confirm } = await reviewFixture()
  const before = read()
  const approve = request('approve')
  const suggest = { ...approve, type: 'suggest' }
  for (const invalid of [
    approve,
    request('reopen'),
    { ...approve, approvedAt: new Date().toISOString() },
    { ...approve, id: 'unknown' },
    { ...approve, version: -1 },
    suggest,
    { ...suggest, key: '' },
    { ...suggest, key: 'art' },
    { ...suggest, key: ['setup'] },
    { ...suggest, key: 'setup', status: 'Done' },
    { ...suggest, key: 'release' },
  ])
    expect((await service.gameBuild(game, invalid)).ok).toBe(false)
  expect(readyForApproval(stage, before.features)).toBe(false)
  expect(confirm).not.toHaveBeenCalled()
  expect(read()).toEqual(before)
})

it('requires a native decision for approval and reopening and keeps cancellation read-only', async () => {
  const { game, stage, service, original, read, request, ready, confirm } = await reviewFixture()
  const before = ready()
  expect(readyForApproval(stage, before.features)).toBe(true)
  expect((await original.gameBuild(game, request('approve'))).ok).toBe(false)
  expect((await service.gameBuild(game, request('approve', before.version - 1))).ok).toBe(false)
  expect(confirm).not.toHaveBeenCalled()
  expect(checked(await service.gameBuild(game, request('approve')))).toEqual(before)
  expect(confirm).toHaveBeenCalledWith('North', 'Playable Prototype', 'approve', 1, 0)
  expect(read()).toEqual(before)
  confirm.mockResolvedValueOnce(true)
  const approved = checked(await service.gameBuild(game, request('approve')))
  expect(approved.milestones[1]?.approvedAt).toBeTruthy()
  expect(checked(await service.gameBuild(game, request('reopen')))).toEqual(approved)
  expect(confirm).toHaveBeenLastCalledWith('North', 'Playable Prototype', 'reopen', 1, 0)
  confirm.mockResolvedValueOnce(true)
  expect(
    checked(await service.gameBuild(game, request('reopen'))).milestones[1]?.approvedAt,
  ).toBeNull()
})

it('rejects an approval if a newer version was saved during the desktop confirmation', async () => {
  const { db, game, stage, service, read, request, ready, confirm } = await reviewFixture()
  const before = ready()
  confirm.mockImplementationOnce(async () => {
    checked(
      db.gameBuild(game, { type: 'suggest', id: stage.id, key: 'setup', version: before.version }),
    )
    return true
  })
  expect((await service.gameBuild(game, request('approve'))).ok).toBe(false)
  expect(confirm).toHaveBeenCalledOnce()
  expect(read().milestones[1]?.approvedAt).toBeNull()
  expect(read().features).toHaveLength(before.features.length + 1)
})

it('adds every later stage on request without creating duplicate cards or approvals', async () => {
  const { game, service, read } = await reviewFixture()
  const first = read()
  for (const milestone of first.milestones.slice(1)) {
    const expected = availableCards(milestone, read().features)
    const add = { type: 'suggest', key: null, id: milestone.id }
    const version = read().version
    const build = checked(await service.gameBuild(game, { ...add, version }))
    expect(build.version).toBe(version + 1)
    const added = build.features.filter((f) => f.milestoneId === milestone.id)
    expect(added.map((f) => f.title)).toEqual(expected.map((c) => c.title))
    expect(added.every((f) => f.status === 'Planned')).toBe(true)
    expect(availableCards(milestone, build.features)).toEqual([])
    expect((await service.gameBuild(game, { ...add, version: build.version })).ok).toBe(false)
    expect(read()).toEqual(build)
  }
  const last = read()
  expect(last.milestones).toEqual(first.milestones)
  expect(last.features).toHaveLength(55)
  expect(last.features.slice(0, 7)).toEqual(first.features)
  expect(last.revisions).toEqual([])
})
