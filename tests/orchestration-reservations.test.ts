import { mkdtemp, realpath, writeFile, readFile, mkdir, rm } from 'node:fs/promises'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { randomUUID } from 'node:crypto'
import { expect, it, onTestFinished } from 'vitest'
import { setup } from './orchestration-fixture'
import { defaultRuntime } from '../src/shared/agent-runtime'
import { workspaceFolder } from '../src/main/orchestration/workspace'
import { operations } from '../src/main/orchestration/operations'
import { reviewedScope } from '../src/main/orchestration/rehearsal'

it('stages a linked file after approval, reserves the tool and detects external edits before completing', async () => {
  const dir = await realpath(await mkdtemp(join(tmpdir(), 'studio-run-check-')))
  const base = join(dir, 'Library'),
    root = join(dir, 'Game')
  const f = await setup(join(base, 'studio.sqlite'))
  onTestFinished(async () => {
    await f.service.close()
    await rm(dir, { force: true, recursive: true, maxRetries: 3 })
  })
  const { db, game, owner } = f
  await f.enable()
  await mkdir(join(root, '.ai-studio'), { recursive: true })
  await writeFile(
    join(root, '.ai-studio', 'project.json'),
    JSON.stringify({ schemaVersion: 1, id: game }),
  )
  const input = 'Plan.md'
  await writeFile(join(root, input), 'current design')
  db.update({ ...db.get(game), kind: 'workspace', root })
  const board = f.tasks()
  const link = db.gameBuild(game, {
    type: 'link',
    featureId: board.tasks[0]!.featureId,
    version: board.version,
    path: input,
  })
  expect(link.ok).toBe(true)
  db.employeeRuntime(game, {
    type: 'save',
    employeeId: owner,
    revision: 0,
    preferences: { ...defaultRuntime, tools: ['Blender'], scope: 'staged' },
  })
  const scope = { taskId: f.scope.taskId, inputs: [input], outputs: ['Props/Door.uasset'] }
  const preview = await f.send({ ...scope, type: 'preview' })
  if (!preview.ok) throw Error(preview.error)
  const proposed = await operations(db, game, {
    ...scope,
    type: 'propose',
    revision: preview.brief.revision,
  })
  const id = proposed.runs[0]!.id
  const copy = join(workspaceFolder(base, id), input)
  await expect(readFile(copy)).rejects.toThrow()
  const started = await operations(db, game, { type: 'approve', ids: [id] })
  expect(started.runs[0]?.state).toBe('running')
  expect(db.runs.reservations(id)).toEqual([
    'file:' + game + ':plan.md',
    'file:' + game + ':props/door.uasset',
    'package:' + game + ':props/door',
    'tool:blender',
  ])
  expect(await readFile(copy, 'utf8')).toBe('current design')
  await writeFile(join(root, input), 'edited by user')
  const ended = await operations(db, game, { type: 'advance' })
  expect(ended.runs[0]).toMatchObject({ state: 'failed', reason: expect.stringMatching(/changed/) })
  expect(db.runs.reservations(id)).toEqual([])
  expect(await readFile(join(root, input), 'utf8')).toBe('edited by user')
  expect(await readFile(copy, 'utf8')).toBe('current design')
})

it('serialises exclusive reservations across attempts, rolls back collisions and retains uncertain ownership', async () => {
  const f = await setup()
  await f.enable()
  const { db, game } = f
  const reviewed = reviewedScope(db, game, {
    type: 'propose',
    ...f.scope,
    revision: (await f.preview()).revision,
  })
  const reserve = (id: string) =>
    db.runs.reserve(
      game,
      id,
      { runId: id, projectId: game, scope: 'read-only', files: [], rootId: null, stageId: null },
      ['tool:blender'],
      2,
    )
  const newSlot = () => {
    const proposal = db.runs.propose({
      ...reviewed,
      outputs: [],
      taskId: randomUUID(),
      employeeId: randomUUID(),
      tools: ['Blender'],
    })
    return db.runs.move(game, proposal.id, 'queued').id
  }
  const a = newSlot(),
    b = newSlot()
  reserve(a)
  db.runs.move(game, a, 'interrupted')
  expect(() => reserve(b)).toThrow()
  expect(db.runs.get(game, b).state).toBe('queued')
  expect(db.runs.reservations(a)).toEqual(['tool:blender'])
  expect(() => db.runs.workspace(game, b)).toThrow()
  db.runs.move(game, a, 'failed')
  reserve(b)
  expect(db.runs.reservations(b)).toEqual(['tool:blender'])
  db.runs.move(game, b, 'stopping')
  expect(db.runs.reservations(b)).toEqual(['tool:blender'])
  db.runs.move(game, b, 'cancelled')
  expect(db.runs.reservations(b)).toEqual([])
})

it('never expands read only scope or trusts renderer tool grants', async () => {
  const f = await setup()
  await f.enable()
  const action = { ...f.scope, type: 'propose', revision: (await f.preview()).revision }
  await expect(operations(f.db, f.game, action)).rejects.toThrow(/isolated staging/)
  for (const extra of [
    { command: 'git push' },
    { tools: ['Blender'] },
    { scope: 'staged' },
    { provider: 'codex' },
    { launchUnreal: true },
  ])
    expect((await f.service.runs(f.game, { ...action, ...extra })).ok).toBe(false)
  expect(f.db.runs.list(f.game)).toHaveLength(0)
})
