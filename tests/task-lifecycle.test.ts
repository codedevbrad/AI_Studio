import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { expect, it, onTestFinished, vi } from 'vitest'
import { ProjectDatabase } from '../src/main/projects/database'
import { ProjectService, type ProjectDialogs } from '../src/main/projects/service'
import type { ProjectAction } from '../src/shared/projects'
import type { TaskAction, TaskChange, TaskFields, TaskStatus } from '../src/shared/tasks'
import { result } from './team-fixture'

const read = { type: 'read' } as const

function entry(title: string): TaskFields {
  return {
    title,
    description: 'Compare the colours in the daylight and dusk references.',
    category: 'Art & Assets',
    priority: 'Medium',
    dueDate: null,
    effortMinutes: 45,
    tokenEstimate: null,
    subtasks: [],
    criteria: [],
  }
}

it('keeps revision credits, approved evidence and board order through restart and backup recovery', async () => {
  const root = mkdtempSync(join(tmpdir(), 'studio-task-lifecycle-'))
  const file = join(root, 'studio.sqlite')
  const backup = join(root, 'backup.sqlite')
  const restored = join(root, 'restored.sqlite')
  const confirmTask = vi
    .fn<NonNullable<ProjectDialogs['confirmTask']>>()
    .mockResolvedValueOnce(false)
    .mockResolvedValue(true)
  const cancel = async () => null
  const open = (path: string) =>
    new ProjectService(
      new ProjectDatabase(path),
      {
        folder: cancel,
        descriptor: cancel,
        artwork: cancel,
        backup: async () => backup,
        confirmTask,
      },
      () => {},
    )
  let service = open(file)
  onTestFinished(async () => {
    await service.close()
    rmSync(root, { recursive: true, force: true, maxRetries: 5 })
  })

  async function project(action: ProjectAction) {
    const reply = await service.request(action)
    if (!reply.ok) throw new Error(reply.error)
    return reply.library.activeId!
  }
  async function tasks(game: string, action: TaskAction = read) {
    const reply = await service.tasks(game, action)
    if (!reply.ok) throw new Error(reply.error)
    return reply.snapshot
  }
  async function create(name: string, entries: TaskFields[]) {
    const game = await project({ type: 'create', kind: 'plan', name, description: '' })
    const reply = await service.gameBuild(game, read)
    if (!reply.ok) throw new Error(reply.error)
    const { features, version } = reply.build
    const featureId = features.find((f) => f.foundation === 'art')!.id
    const plan = await tasks(game, { type: 'plan', entries, featureId, version })
    expect(plan.version).toBe(version + 1)
    expect(plan.tasks.map((task) => task.title)).toEqual(entries.map((item) => item.title))
    return game
  }
  const other = await create('Harbour', [entry('Harbour beacon')])
  const separate = await tasks(other)
  const title = 'Choose a shelter palette'
  const game = await create('Forest', [entry(title), entry('Fog colours'), entry('Sky colours')])
  let board = await tasks(game)
  const id = board.tasks.find((task) => task.title === title)!.id
  const team = result(await service.team(game, read))
  const library = await service.skills(game, read)
  if (!library.ok) throw new Error(library.error)
  const skillRevision = library.snapshot.revision
  const member = (role: string) => team.members.find((m) => m.role === role)!
  const employee = (id: string) => team.employees.find((person) => person.id === id)!
  async function change(action: TaskChange) {
    board = await tasks(game, { ...action, version: board.version })
  }
  const step = (to: TaskStatus, reason: string) => change({ type: 'transition', id, to, reason })
  async function assign(owner: string, reviewer: string, reason: string) {
    const { employeeId, departmentId } = member(owner)
    const reviewerId = member(reviewer).employeeId
    await change({
      type: 'assign',
      id,
      teamRevision: team.revision,
      skillRevision,
      reason,
      value: {
        ownerId: employeeId,
        departmentId: departmentId!,
        reviewerId,
        skillIds: [],
        instructions: '',
      },
    })
    const ownerName = employee(employeeId).name
    const reviewerName = employee(reviewerId).name
    expect(board.tasks.find((task) => task.id === id)?.assignment).toMatchObject({
      ownerId: employeeId,
      reviewerId,
      ownerName,
      reviewerName,
    })
    return { ownerName, reviewerName, policy: 'Routine' }
  }

  const firstNote = 'Daylight comparison in shelter-v1.png.'
  const feedback = 'Include the dusk example and improve contrast.'
  const revision = 'Daylight and dusk comparisons in shelter-v2.png.'
  const findings = 'Both examples meet the contrast target.'
  const approval = 'Accept the revised palette for concept art.'
  const initial = await assign('Environment Artist', 'QA Engineer', 'Compare the references.')
  await step('In progress', 'Start the first pass.')
  await step('Internal review', firstNote)
  await step('In progress', feedback)
  await step('Assigned', 'Hand off the revision.')
  const updated = await assign('Technical Artist', 'Playtester', 'Review contrast at dusk.')
  await step('In progress', 'Start the second pass.')
  await step('Internal review', revision)
  await step('Awaiting approval', findings)

  // A dismissed prompt cannot alter the board, consume a version or record consent.
  const decision = { type: 'transition', id, to: 'Completed', reason: approval } as const
  expect((await service.tasks(game, { ...decision, version: board.version })).ok).toBe(false)
  expect(await tasks(game)).toEqual(board)
  await change(decision)
  expect(confirmTask).toHaveBeenCalledTimes(2)
  expect(confirmTask).toHaveBeenLastCalledWith(
    'Forest',
    expect.objectContaining({ id, status: 'Awaiting approval' }),
    expect.objectContaining({ reason: revision, review: { ...updated, kind: 'Submitted' } }),
    expect.objectContaining({ reason: findings, review: { ...updated, kind: 'Review passed' } }),
    approval,
  )
  expect(board.tasks[0]).toMatchObject({ id, number: 1, assignment: null, status: 'Completed' })
  const reviews = board.history.filter((e) => e.taskId === id && e.review).toReversed()
  expect(reviews.map(({ review, reason }) => ({ review, reason }))).toEqual([
    { review: { ...initial, kind: 'Submitted' }, reason: firstNote },
    { review: { ...initial, kind: 'Changes requested' }, reason: feedback },
    { review: { ...updated, kind: 'Submitted' }, reason: revision },
    { review: { ...updated, kind: 'Review passed' }, reason: findings },
    { review: { ...updated, kind: 'Approved' }, reason: approval },
  ])

  // Removing the live assignment or changing the shared directory must never
  // rewrite who delivered either round of work.
  const { id: employeeId, archived, ...profile } = employee(member('Technical Artist').employeeId)
  expect(archived).toBe(false)
  const edited = result(
    await service.team(game, {
      type: 'edit',
      employeeId,
      revision: team.revision,
      profile: { ...profile, name: 'New name' },
    }),
  )
  expect(edited.employees.find((e) => e.id === employeeId)?.name).toBe('New name')
  expect(await tasks(game)).toEqual(board)
  await change({
    type: 'move',
    id: board.tasks[2]!.id,
    beforeId: board.tasks[1]!.id,
    to: 'Planning',
    reason: '',
  })
  expect(board.tasks.slice(1).map((item) => item.position)).toEqual([1, 0])
  expect(await project({ type: 'backup' })).toBe(game)
  await service.close()
  ProjectDatabase.restoreBackup(backup, restored)
  for (const path of [file, restored]) {
    service = open(path)
    expect(await project({ type: 'refresh' })).toBe(game)
    expect(await tasks(game)).toEqual(board)
    expect((await service.tasks(other, read)).ok).toBe(false)
    await project({ type: 'select', id: other })
    expect(await tasks(other)).toEqual(separate)
    expect((await service.tasks(game, read)).ok).toBe(false)
    await service.close()
  }
})
