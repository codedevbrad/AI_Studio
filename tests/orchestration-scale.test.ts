import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { performance } from 'node:perf_hooks'
import { DatabaseSync } from 'node:sqlite'
import { expect, it, onTestFinished } from 'vitest'
import { ProjectDatabase } from '../src/main/projects/database'
import { prepareHandoff } from '../src/main/orchestration/brief'
import { operations } from '../src/main/orchestration/operations'
import { reviewedScope, simulationStep } from '../src/main/orchestration/rehearsal'
import {
  candidate,
  schedule,
  simulationLimit,
  studioLimit,
} from '../src/main/orchestration/schedule'
import { resources, stageWorkspace } from '../src/main/orchestration/workspace'
import type { BuildAction } from '../src/shared/game-build'
import type { TaskAction, TaskChange } from '../src/shared/tasks'
import { fixture, result } from './team-fixture'

const read = { type: 'read' } as const
const note = 'Compare against the private dusk reference.'

function tasks(db: ProjectDatabase, game: string, action: TaskAction = read) {
  const reply = db.tasks(game, action)
  if (!reply.ok) throw Error(reply.error)
  return reply.snapshot
}

function populate(db: ProjectDatabase, game: string) {
  function build(action: BuildAction) {
    const reply = db.gameBuild(game, action)
    if (!reply.ok) throw Error(reply.error)
    return reply.build
  }
  let plan = build(read)
  for (const milestone of plan.milestones.slice(1)) {
    plan = build({
      type: 'suggest',
      id: milestone.id,
      key: milestone.templateKey === 'release' ? 'publish' : null,
      version: plan.version,
    })
  }
  expect(plan.features.length).toBeGreaterThanOrEqual(50)
  const team = result(db.team(game, read))
  const skillRevision = db.skills(game, read).revision
  let version = plan.version
  function change(action: TaskChange) {
    const snapshot = tasks(db, game, { ...action, version })
    version = snapshot.version
    return snapshot
  }
  for (const feature of plan.features) {
    const created = change({
      type: 'plan',
      featureId: feature.id,
      entries: Array.from({ length: 4 }, (_, i) => ({
        title: 'Check ' + (i + 1) + ' for ' + feature.title,
        description: 'Compare daylight and dusk references.',
        category: feature.category,
        priority: 'Medium',
        dueDate: null,
        tokenEstimate: null,
        effortMinutes: 15,
        criteria: [{ text: 'Route remains visible', done: false }],
        subtasks: [],
      })),
    })
    for (const task of created.tasks.slice(-4)) {
      const owner = team.members[(task.number - 1) % team.members.length]!
      change({
        type: 'assign',
        id: task.id,
        reason: '',
        teamRevision: team.revision,
        skillRevision,
        value: {
          ownerId: owner.employeeId,
          departmentId: owner.departmentId!,
          reviewerId: team.members[task.number % team.members.length]!.employeeId,
          skillIds: [],
          instructions: note,
        },
      })
    }
  }
  const snapshot = tasks(db, game)
  expect(snapshot.tasks.length).toBeGreaterThanOrEqual(200)
  expect(snapshot.tasks.every((task) => task.status === 'Assigned')).toBe(true)
  expect(new Set(snapshot.tasks.map((task) => task.assignment!.ownerId)).size).toBe(16)
  expect(new Set(snapshot.tasks.map((task) => task.assignment!.departmentId)).size).toBe(8)
  return snapshot
}

function preview(db: ProjectDatabase, game: string, taskId: string) {
  const scope = { taskId, inputs: [], outputs: [] }
  const reply = prepareHandoff(db, game, { type: 'preview', ...scope }, () => {
    throw Error('Scale test must never copy a brief.')
  })
  if (!reply.ok) throw Error(reply.error)
  expect(reply.brief.blockers).toEqual([])
  return { type: 'propose' as const, ...scope, revision: reply.brief.revision }
}

async function seedRuns(db: ProjectDatabase, game: string) {
  const original = populate(db, game)
  const employeeId = original.tasks[15]!.assignment!.ownerId
  const profile = db.employeeRuntime(game, { ...read, employeeId })
  db.employeeRuntime(game, {
    type: 'save',
    employeeId,
    revision: profile.revision,
    preferences: { ...profile.preferences, tools: ['Image tools'] },
  })
  // Rehearse unchanged briefs repeatedly. The project has no linked files.
  const scopes = original.tasks
    .slice(0, 16)
    .map(({ id }) => reviewedScope(db, game, preview(db, game, id)))
  expect(scopes[0]!.brief).toContain(note)
  const ledger = db.runs
  ledger.atomic(() => {
    for (let i = 0; i < 1000; i++) {
      const { id, scope, tools } = ledger.propose(scopes[i % scopes.length]!)
      ledger.move(game, id, 'queued')
      const manifest = { projectId: game, runId: id, scope, rootId: null, stageId: null, files: [] }
      ledger.reserve(game, id, manifest, resources(game, [], [], tools), studioLimit)
      ledger.move(game, id, simulationStep(ledger.get(game, id)))
    }
  })
  await operations(db, game, { type: 'pause', paused: true })
  const ids = scopes.map((scope) => ledger.propose(scope).id)
  expect(ledger.propose(scopes[0]!).id).toBe(ids[0])
  const approve = { type: 'approve', ids }
  const queued = await operations(db, game, approve)
  expect(queued.runs.filter((run) => run.state === 'queued')).toHaveLength(16)
  await expect(operations(db, game, approve)).rejects.toThrow()
  expect(ledger.active()).toHaveLength(0)
  return original
}

async function startSimulations(db: ProjectDatabase, game: string, root: string) {
  const normal = await operations(db, game, { type: 'pause', paused: false })
  expect(normal.limit).toBe(2)
  expect(db.runs.active()).toHaveLength(2)
  expect(Object.keys(normal.waiting)).toHaveLength(14)
  const team = result(db.team(game, read))
  const current = tasks(db, game)
  const queue = normal.runs
    .filter((run) => run.state === 'queued')
    .reverse()
    .map((run) => ({
      ...candidate(run, team, current, preview(db, game, run.taskId).revision),
      resources: resources(game, run.inputs, run.outputs, run.tools),
    }))
  function active() {
    return db.runs.active().map((slot) => ({ ...slot, resources: db.runs.reservations(slot.id) }))
  }
  // Only the synthetic scheduler pass gets the higher cap.
  const simulation = { paused: false, limit: simulationLimit, queue }
  const { starts } = schedule({ ...simulation, active: active() })
  expect(starts).toHaveLength(14)
  const project = db.get(game)
  for (const id of starts) {
    const { inputs, outputs, tools, scope } = db.runs.get(game, id)
    const manifest = await stageWorkspace(root, project, id, inputs, outputs, scope)
    const keys = resources(game, inputs, outputs, tools)
    if (id === starts[0]) {
      expect(() => db.runs.reserve(game, id, manifest, keys, studioLimit)).toThrow(/capacity/)
    }
    db.runs.reserve(game, id, manifest, keys, simulationLimit)
  }
  const running = active()
  expect(new Set(running.map((slot) => slot.employeeId)).size).toBe(16)
  expect(running.flatMap((slot) => slot.resources)).toEqual(
    resources(game, [], [], ['Image tools']),
  )
  expect(schedule({ ...simulation, active: running }).starts).toEqual([])
  const attempts = running.map(({ id }) => db.runs.get(game, id))
  expect(new Set(attempts.map((run) => run.sessionId)).size).toBe(16)
  expect(new Set(attempts.map((run) => run.turnId)).size).toBe(16)
  return attempts
}

it('reopens 1,000 rehearsals and reserves 16 simulated workers without leaking between games', async () => {
  const root = mkdtempSync(join(tmpdir(), 'studio-run-scale-'))
  const file = join(root, 'library.sqlite')
  const { service, db } = fixture(file)
  let library = db
  onTestFinished(async () => {
    if (library === db) await service.close()
    else library.close()
    rmSync(root, { recursive: true, force: true, maxRetries: 5 })
  })
  // Two other games share the roster and serve as isolation controls.
  async function create(name: string) {
    const reply = await service.request({ type: 'create', kind: 'plan', name, description: '' })
    if (!reply.ok) throw Error(reply.error)
    return reply.library.activeId!
  }
  const others = [await create('Valley'), await create('Ridge')]
  const game = await create('Harbour')
  expect((await service.provider({ type: 'set', mode: 'manual' })).ok).toBe(true)
  const original = await seedRuns(db, game)
  await service.close()

  const start = performance.now()
  library = new ProjectDatabase(file)
  const loaded = performance.now()
  const runs = library.runs.list(game)
  const listed = performance.now()
  const view = await operations(library, game, read)
  const checked = performance.now()
  console.log('Orchestration scale timings', {
    sqliteReopenMs: Math.round(loaded - start),
    queueReadMs: Math.round(listed - loaded),
    operationsReadMs: Math.round(checked - listed),
  })
  const summaries = library.runs.timeline(game)
  expect(summaries).toHaveLength(116)
  expect(JSON.stringify(summaries)).not.toContain(note)
  const audit = new DatabaseSync(file, { readOnly: true })
  try {
    const count = audit
      .prepare("SELECT count(*) AS n FROM agent_runs WHERE project_id = ? AND state = 'delivered'")
      .get(game)
    expect(count?.n).toBe(1000)
    const oldest = String(
      audit.prepare('SELECT id FROM agent_runs WHERE project_id=? ORDER BY rowid LIMIT 1').get(game)
        ?.id,
    )
    expect(view.runs.some((r) => r.id === oldest)).toBe(false)
    const linked = await operations(library, game, { type: 'read', focusId: oldest })
    expect(linked.runs).toHaveLength(117)
    expect(linked.runs.at(-1)?.id).toBe(oldest)
  } finally {
    audit.close()
  }
  expect(runs.filter((run) => run.state === 'delivered')).toHaveLength(100)
  expect(view.paused).toBe(true)
  expect(view.runs).toHaveLength(116)
  const queued = runs.filter((run) => run.state === 'queued')
  expect(queued).toHaveLength(16)
  for (const run of queued) {
    expect(run.approvedAt).toBeTruthy()
    expect(run.events.filter((event) => event.state === 'queued')).toHaveLength(1)
  }
  expect(JSON.stringify(view)).not.toContain(note)
  const running = await startSimulations(library, game, root)
  expect(library.activitySignals(game).filter((s) => s.source === 'simulation')).toHaveLength(16)
  for (const other of others) {
    library.select(other)
    const otherView = await operations(library, other, read)
    expect(otherView).toMatchObject({ projectId: other, runs: [], waiting: {}, otherActive: 16 })
    expect(JSON.stringify(otherView)).not.toContain(game)
    expect(library.runs.timeline(other)).toEqual([])
    await expect(
      operations(library, other, { type: 'read', focusId: running[0]!.id }),
    ).rejects.toThrow()
    expect(() => library.runs.get(other, running[0]!.id)).toThrow()
    expect(() => library.runs.list(game)).toThrow()
  }
  library.select(game)
  await operations(library, game, { type: 'advance' })
  expect(library.runs.active()).toEqual([])
  for (const { id } of running) {
    expect(library.runs.get(game, id)).toMatchObject({
      state: 'delivered',
      delivery: { partial: false },
    })
    expect(library.runs.reservations(id)).toEqual([])
  }
  expect(tasks(library, game)).toEqual(original)
}, 90_000)
