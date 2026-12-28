import { expect, onTestFinished, vi } from 'vitest'
import { fixture, result, type ReviewFixture } from './legacy/fixture'
import type { TaskAction } from '../src/shared/tasks'

export async function setup(file = ':memory:', live?: ReviewFixture) {
  const { db, service, createGame } = fixture(file, live)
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
