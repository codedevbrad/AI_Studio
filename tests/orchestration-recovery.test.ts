import { randomUUID } from 'node:crypto'
import { reviewedScope } from '../src/main/orchestration/rehearsal'
import { schedule, studioLimit } from '../src/main/orchestration/schedule'
import { mkdtemp, realpath, mkdir, writeFile, readFile, rm } from 'node:fs/promises'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { DatabaseSync } from 'node:sqlite'
import { expect, it, onTestFinished } from 'vitest'
import { fixture } from './team-fixture'
import { setup } from './orchestration-fixture'
import { defaultRuntime } from '../src/shared/agent-runtime'
import { ProjectDatabase } from '../src/main/projects/database'
import { workspaceFolder } from '../src/main/orchestration/workspace'
import { operations } from '../src/main/orchestration/operations'

async function staged() {
  const dir = await realpath(await mkdtemp(join(tmpdir(), 'studio-recovery-')))
  const base = join(dir, 'Library'),
    root = join(dir, 'Forest'),
    file = join(base, 'studio.sqlite')
  const f = await setup(file)
  const { db, game, owner } = f
  const services = [f.service]
  onTestFinished(async () => {
    for (const service of services) await service.close()
    await rm(dir, { force: true, recursive: true, maxRetries: 3 })
  })
  await f.enable()
  await mkdir(join(root, '.ai-studio'), { recursive: true })
  await writeFile(
    join(root, '.ai-studio', 'project.json'),
    JSON.stringify({ schemaVersion: 1, id: game }),
  )
  db.update({ ...db.get(game), kind: 'workspace', root })
  db.employeeRuntime(game, {
    type: 'save',
    employeeId: owner,
    revision: 0,
    preferences: { ...defaultRuntime, scope: 'staged', tools: ['Blender'] },
  })
  const output = 'Palette.md'
  const scope = { ...f.scope, outputs: [output] }
  const reviewed = await f.send({ ...scope, type: 'preview' })
  if (!reviewed.ok) throw Error(reviewed.error)
  const propose = { ...scope, type: 'propose' as const, revision: reviewed.brief.revision }
  const id = (await operations(db, game, propose)).runs[0]!.id
  const first = (await operations(db, game, { type: 'approve', ids: [id] })).runs[0]!
  expect(first.state).toBe('running')
  const path = (runId: string) => join(workspaceFolder(base, runId), output)
  const reopen = () => {
    const current = fixture(file)
    services.push(current.service)
    return current
  }
  return { ...f, dir, file, root, propose, id, first, path, output, reopen }
}
it('reconciles only owned interrupted sessions, retains partial files and starts a distinct approved attempt', async () => {
  const f = await staged()
  const { game, id, first, output, path } = f
  const before = f.tasks()
  await writeFile(path(id), 'first draft')
  await f.service.close()
  const readOnly = new ProjectDatabase(f.file)
  expect(readOnly.runs.get(game, id)).toEqual(first)
  readOnly.close()
  const { db } = f.reopen()
  const interrupted = db.runs.get(game, id)
  expect(interrupted.state).toBe('interrupted')
  expect(db.runs.reservations(id)).toContain('tool:blender')
  expect((await operations(db, game, { type: 'advance' })).runs[0]).toEqual(interrupted)
  await expect(operations(db, game, { type: 'cancel', id })).rejects.toThrow()
  const attempted = await operations(db, game, f.propose)
  expect(attempted.runs).toEqual([interrupted])
  await expect(operations(db, game, { type: 'approve', ids: [id] })).rejects.toThrow()
  const reconcile = { type: 'reconcile', id } as const
  const old = (await operations(db, game, reconcile)).runs[0]!
  expect(old).toMatchObject({
    state: 'failed',
    delivery: { partial: true, artifacts: [output], conflicts: [] },
  })
  expect(db.runs.reservations(id)).toEqual([])
  await expect(operations(db, game, reconcile)).rejects.toThrow()
  const next = (await operations(db, game, f.propose)).runs[0]!
  expect(next).toMatchObject({
    previousId: id,
    state: 'proposed',
    approvedAt: null,
    sessionId: null,
  })
  expect(next.id).not.toBe(id)
  await operations(db, game, { type: 'approve', ids: [next.id] })
  await writeFile(path(next.id), 'revised draft')
  const done = (await operations(db, game, { type: 'advance' })).runs[0]!
  expect(done).toMatchObject({
    state: 'delivered',
    previousId: id,
    delivery: { partial: false, artifacts: [output], conflicts: [] },
  })
  expect(done.sessionId).not.toBe(first.sessionId)
  expect(done.delivery?.missing).toContain('Unreal playtest')
  expect(JSON.stringify(done)).not.toContain('revised draft')
  expect(db.runs.get(game, id)).toEqual(old)
  expect(await readFile(path(id), 'utf8')).toBe('first draft')
  await expect(readFile(join(f.root, output))).rejects.toThrow()
  expect(db.tasks(game, { type: 'read' })).toMatchObject({ ok: true, snapshot: before })
  const backup = join(f.dir, 'backup.sqlite'),
    restored = join(f.dir, 'restored.sqlite')
  db.backup(backup)
  ProjectDatabase.restoreBackup(backup, restored)
  const copy = new ProjectDatabase(restored)
  try {
    expect(copy.runs.get(game, next.id)).toEqual(done)
  } finally {
    copy.close()
  }
  const broken = new DatabaseSync(backup)
  try {
    expect(() => broken.exec("UPDATE run_deliveries SET evidence='{}'")).toThrow()
    broken.exec("DROP TRIGGER immutable_delivery; UPDATE run_deliveries SET evidence='{}'")
  } finally {
    broken.close()
  }
  expect(() => ProjectDatabase.restoreBackup(backup, join(f.dir, 'broken.sqlite'))).toThrow()
})
it.each(['mismatched session', 'lost tool reservation'])(
  'retains ownership on %s after restart',
  async (issue) => {
    const f = await staged()
    await f.service.close()
    const broken = new DatabaseSync(f.file)
    try {
      if (issue === 'mismatched session') {
        expect(() => broken.exec("UPDATE agent_runs SET session_id='unknown'")).toThrow()
        broken.exec("DROP TRIGGER fixed_session; UPDATE agent_runs SET session_id='unknown'")
      } else broken.exec("DELETE FROM run_reservations WHERE resource='tool:blender'")
    } finally {
      broken.close()
    }
    const { db } = f.reopen()
    await expect(operations(db, f.game, { type: 'reconcile', id: f.id })).rejects.toThrow(
      /reservations/,
    )
    expect(db.runs.active()).toHaveLength(1)
    expect(db.runs.get(f.game, f.id).state).toBe('interrupted')
    expect((await operations(db, f.game, f.propose)).runs).toHaveLength(1)
  },
)
it.each(['stop', 'timeout', 'missing', 'conflict'])(
  'records partial evidence for %s without applying any staged file',
  async (reason) => {
    const { db, game, id, path, output, file, root } = await staged()
    if (reason !== 'missing') await writeFile(path(id), 'draft')
    if (reason === 'stop') await operations(db, game, { type: 'cancel', id })
    if (reason === 'timeout') {
      const clock = new DatabaseSync(file)
      try {
        clock.exec("UPDATE agent_runs SET started='2000-01-01T00:00:00.000Z'")
      } finally {
        clock.close()
      }
    }
    if (reason === 'conflict') await writeFile(join(root, output), 'user version')
    const run = (await operations(db, game, { type: 'advance' })).runs[0]!
    expect(run.state).toBe(
      reason === 'stop' ? 'cancelled' : reason === 'timeout' ? 'timed-out' : 'failed',
    )
    expect(run.delivery).toMatchObject({
      partial: true,
      artifacts: reason === 'missing' ? [] : [output],
      conflicts: reason === 'conflict' ? [output] : [],
    })
    expect(db.runs.reservations(id)).toEqual([])
    if (reason === 'conflict')
      expect(await readFile(join(root, output), 'utf8')).toBe('user version')
    else await expect(readFile(join(root, output))).rejects.toThrow()
  },
)
it('keeps missing claims occupied across games during planning and reservation', async () => {
  const f = await staged()
  const initial = reviewedScope(f.db, f.game, f.propose)
  await f.service.close()
  const damaged = new DatabaseSync(f.file)
  try {
    damaged.exec("DELETE FROM run_reservations WHERE resource='tool:blender'")
  } finally {
    damaged.close()
  }
  const { db, createGame } = f.reopen()
  const projectId = await createGame('Other')
  const employeeId = randomUUID()
  const { id } = db.runs.propose({
    ...initial,
    projectId,
    employeeId,
    taskId: randomUUID(),
    outputs: [],
    scope: 'read-only',
  })
  db.runs.move(projectId, id, 'queued')
  const resources = ['tool:blender']
  expect(db.runs.reservations(f.id)).not.toContain('tool:blender')
  const waiting = schedule({
    paused: false,
    limit: studioLimit,
    active: db.runs.occupied(),
    queue: [{ id, employeeId, projectId, resources, blocker: null }],
  })
  expect(waiting).toEqual({ starts: [], waiting: { [id]: 'Shared resource is busy.' } })
  expect(() =>
    db.runs.reserve(
      projectId,
      id,
      { projectId, runId: id, rootId: null, stageId: null, files: [], scope: 'read-only' },
      resources,
      2,
    ),
  ).toThrow(/busy/)
  expect(db.runs.get(projectId, id).state).toBe('queued')
  expect(db.runs.active()).toHaveLength(1)
})
it('keeps games accessible while a slot is held, including after restart', async () => {
  const f = await staged()
  const blocked = async (service: typeof f.service) => {
    for (const type of ['archive', 'remove'] as const)
      expect(await service.request({ type, id: f.game })).toMatchObject({
        ok: false,
        error: expect.stringMatching(/reconcile/),
      })
  }
  await blocked(f.service)
  await f.service.close()
  const { db, service } = f.reopen()
  await blocked(service)
  expect(db.active()).toBe(f.game)
  await operations(db, f.game, { type: 'reconcile', id: f.id })
  expect((await service.request({ type: 'archive', id: f.game })).ok).toBe(true)
  expect((await service.request({ type: 'remove', id: f.game })).ok).toBe(true)
})
