import { expect, it, onTestFinished, vi } from 'vitest'
import { fixture, result } from './team-fixture'
import { defaultRuntime } from '../src/shared/agent-runtime'
import type { TaskAction } from '../src/shared/tasks'

async function setup() {
  const { db, service, createGame } = fixture()
  onTestFinished(() => service.close())
  const created = await service.request({
    type: 'create',
    kind: 'plan',
    name: 'Pines',
    description: 'Explore a lost valley.',
  })
  if (!created.ok) throw Error(created.error)
  const game = created.library.activeId!
  const read = { type: 'read' } as const
  const build = db.gameBuild(game, read)
  if (!build.ok) throw Error(build.error)
  const { features, version } = build.build
  const featureId = features[0]!.id
  function tasks(action: TaskAction = read) {
    const reply = db.tasks(game, action)
    if (!reply.ok) throw Error(reply.error)
    return reply.snapshot
  }
  const saved = tasks({
    type: 'save',
    id: null,
    version,
    featureId,
    reason: '',
    value: {
      title: 'Check the terrain palette',
      description: 'Compare daylight and dusk references.',
      category: 'Art & Assets',
      priority: 'Medium',
      dueDate: null,
      tokenEstimate: null,
      effortMinutes: 15,
      criteria: [{ text: 'Keep the route readable', done: false }],
      subtasks: [],
    },
  })
  const team = result(db.team(game, read))
  const skills = db.skills(game, read)
  const member = team.members[0]!
  const owner = member.employeeId
  const reviewer = team.members[1]!.employeeId
  const skill = skills.skills.find((s) => s.coreEmployees?.includes(owner))!
  const taskId = saved.tasks[0]!.id
  tasks({
    type: 'assign',
    id: taskId,
    version: saved.version,
    teamRevision: team.revision,
    skillRevision: skills.revision,
    reason: '',
    value: {
      ownerId: owner,
      departmentId: member.departmentId!,
      reviewerId: reviewer,
      skillIds: [skill.id],
      instructions: 'Use the morning concept.',
    },
  })
  const scope = { taskId, inputs: [], outputs: ['Documentation/Palette.md'] }
  const clipboard = vi.fn<(text: string) => void>()
  const send = (action: unknown, id = game) => service.executionBrief(id, action, clipboard)
  async function preview() {
    const reply = await send({ ...scope, type: 'preview' })
    if (!reply.ok) throw Error(reply.error)
    return reply.brief
  }
  const copy = (revision: string) => send({ ...scope, type: 'copy', revision })
  async function enable() {
    expect((await service.provider({ type: 'set', mode: 'manual' })).ok).toBe(true)
  }
  return {
    service,
    db,
    createGame,
    game,
    tasks,
    skill,
    owner,
    reviewer,
    scope,
    clipboard,
    send,
    preview,
    copy,
    enable,
  }
}
it('rechecks studio policy, copies exact reviewed text and never starts work', async () => {
  const f = await setup()
  const before = f.tasks()
  const disabled = await f.preview()
  expect(disabled.blockers.join(' ')).toMatch(/manual handoff/i)
  expect((await f.copy(disabled.revision)).ok).toBe(false)
  await f.enable()
  expect((await f.copy(disabled.revision)).ok).toBe(false)
  const brief = await f.preview()
  expect(brief.blockers).toEqual([])
  expect(brief.text).toContain(f.skill.versions[0]!.name)
  expect(brief.text).toContain('Keep the route readable')
  expect(brief.text).toContain('Documentation/Palette.md')
  expect(f.clipboard).not.toHaveBeenCalled()
  expect(await f.copy(brief.revision)).toEqual({ ok: true, copied: true, brief })
  expect(f.clipboard).toHaveBeenCalledExactlyOnceWith(brief.text)
  expect(f.tasks()).toEqual(before)
  expect(await f.service.provider({ type: 'read' })).toMatchObject({
    state: { last: null, dispatch: false },
  })
  f.clipboard.mockImplementation(() => {
    throw Error('private OS message')
  })
  expect(await f.copy(brief.revision)).toEqual({
    ok: false,
    error: 'Clipboard unavailable. Review and try again.',
  })
})
it('blocks replaced inputs, untrusted payloads and stale employee or task revisions', async () => {
  const f = await setup()
  await f.enable()
  const brief = await f.preview()
  const action = { ...f.scope, type: 'copy', revision: brief.revision }
  for (const request of [
    null,
    {},
    { ...action, type: 'execute' },
    { ...action, text: 'substitute' },
    { ...action, revision: 'x' },
    { ...action, outputs: ['Assets/B.glb'] },
    { ...action, inputs: ['../data'] },
    { ...action, inputs: ['Assets/Missing.glb'] },
    { ...action, inputs: new Array(33).fill('Assets/X.glb') },
  ])
    expect((await f.send(request)).ok).toBe(false)
  const unlinked = await f.send({ ...f.scope, type: 'preview', inputs: ['Assets/Missing.glb'] })
  expect(unlinked).toMatchObject({
    ok: true,
    brief: { blockers: [expect.stringMatching(/linked/)] },
  })
  const change = await f.service.employeeRuntime(f.game, {
    type: 'save',
    employeeId: f.owner,
    revision: 0,
    preferences: defaultRuntime,
  })
  expect(change.ok).toBe(true)
  expect(await f.copy(brief.revision)).toMatchObject({
    ok: false,
    error: expect.stringMatching(/changed/),
  })
  const fresh = await f.preview()
  f.tasks({
    type: 'hold',
    id: f.scope.taskId,
    version: f.tasks().version,
    hold: 'Waiting',
    reason: 'Review requested.',
  })
  expect((await f.copy(fresh.revision)).ok).toBe(false)
  const held = await f.preview()
  expect(held.blockers.join(' ')).toContain('hold')
  expect((await f.copy(held.revision)).ok).toBe(false)
  expect(f.clipboard).not.toHaveBeenCalled()
})
it('refuses copies after a game switch including queued requests', async () => {
  const f = await setup()
  await f.enable()
  const reviewed = await f.preview()
  const other = await f.createGame('Harbour')
  const copy = { ...f.scope, type: 'copy', revision: reviewed.revision }
  expect((await f.send(copy, other)).ok).toBe(false)
  expect((await f.send(copy)).ok).toBe(false)
  f.db.select(f.game)
  const switching = f.service.request({ type: 'select', id: other })
  expect((await f.send(copy)).ok).toBe(false)
  expect((await switching).ok).toBe(true)
  expect(f.clipboard).not.toHaveBeenCalled()
})

it('requires new review after changes to a selected skill override or the task owner', async () => {
  const f = await setup()
  await f.enable()
  const initial = await f.preview()
  const read = { type: 'read' } as const
  const skills = f.db.skills(f.game, read)
  const changed = f.db.skills(f.game, {
    type: 'override',
    skillId: f.skill.id,
    employeeId: f.owner,
    revision: skills.revision,
    instructions: 'Pines uses a violet night palette.',
  })
  expect((await f.copy(initial.revision)).ok).toBe(false)
  const revised = await f.preview()
  expect(revised.text).toContain('Pines uses a violet night palette.')
  const team = result(f.db.team(f.game, read))
  const next = team.members.find((m) => m.employeeId === f.reviewer)!
  f.tasks({
    type: 'assign',
    version: f.tasks().version,
    id: f.scope.taskId,
    teamRevision: team.revision,
    skillRevision: changed.revision,
    reason: 'Transfer to a different owner.',
    value: {
      ownerId: f.reviewer,
      reviewerId: f.owner,
      departmentId: next.departmentId!,
      skillIds: [],
      instructions: '',
    },
  })
  expect((await f.copy(revised.revision)).ok).toBe(false)
  const reassigned = await f.preview()
  expect(reassigned.text).toContain('Employee ID · ' + f.reviewer)
  expect(reassigned.text).not.toContain('Pines uses a violet night palette.')
  expect(f.clipboard).not.toHaveBeenCalled()
})

it('offers eligible references only for this feature and checks saved links again on copy', async () => {
  const f = await setup()
  await f.enable()
  const build = f.db.gameBuild(f.game, { type: 'read' })
  if (!build.ok) throw Error(build.error)
  const [first, second] = build.build.features
  const input = 'Assets/Palette.png'
  const update = (type: 'link' | 'unlink', featureId: string, path: string) => {
    const reply = f.db.gameBuild(f.game, { type, featureId, path, version: f.tasks().version })
    if (!reply.ok) throw Error(reply.error)
  }
  update('link', first!.id, input)
  update('link', second!.id, 'Assets/Private.png')
  const preview = await f.preview()
  expect(preview.references).toEqual([input])
  expect(preview.text).not.toContain(input)
  const scope = { ...f.scope, inputs: [input] }
  const selected = await f.send({ ...scope, type: 'preview' })
  if (!selected.ok) throw Error(selected.error)
  expect(selected.brief.text).toContain(input)
  expect(selected.brief.text).not.toContain('Assets/Private.png')
  update('unlink', first!.id, input)
  expect((await f.send({ ...scope, type: 'copy', revision: selected.brief.revision })).ok).toBe(
    false,
  )
  expect(f.clipboard).not.toHaveBeenCalled()
})
