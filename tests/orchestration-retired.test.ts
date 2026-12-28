import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { it, expect, onTestFinished } from 'vitest'
import { ProjectService } from '../src/main/projects/service'
import { ProjectDatabase } from '../src/main/projects/database'
import { setup } from './orchestration-fixture'

const cancel = async () => null

it('reopens Phase 9 assignments, ignores retired settings and only reads attempts', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'studio-retired-'))
  onTestFinished(() => rmSync(dir, { recursive: true, force: true }))
  const legacy = await setup(join(dir, 'original.sqlite'))
  const { game, scope, owner, reviewer } = legacy
  await legacy.enable()
  scope.outputs = []
  const { revision } = await legacy.preview()
  const run = await legacy.service.runs(game, { type: 'propose', ...scope, revision })
  if (!run.ok) throw Error(run.error)
  const saved = run.snapshot.runs[0]!
  legacy.db.setSetting('orchestration:mode', 'disabled')
  const file = join(dir, 'copy.sqlite')
  legacy.db.backup(file)
  const db = new ProjectDatabase(file)
  const service = new ProjectService(db, {
    folder: cancel, descriptor: cancel, artwork: cancel, backup: cancel,
  }, () => {})
  onTestFinished(() => service.close())
  expect('provider' in service || 'employeeRuntime' in service).toBe(false)
  const list = () => service.runs(game, { type: 'read', focusId: saved.id })
  expect(await list()).toMatchObject({ ok: true, snapshot: { runs: [saved] } })
  for (const type of ['advance', 'propose', 'approve', 'cancel', 'reconcile', 'pause']) {
    expect((await service.runs(game, { type })).ok).toBe(false)
  }
  for (const type of ['start', 'prepare', 'resolve', 'stop']) {
    expect((await service.liveReview(game, { type })).ok).toBe(false)
  }
  expect((await service.runs(game, { type: 'read', advance: true })).ok).toBe(false)
  expect((await service.runs('other', { type: 'read' })).ok).toBe(false)
  const preview = await service.executionBrief(game, { type: 'preview', ...scope }, cancel)
  if (!preview.ok) throw Error(preview.error)
  expect(preview.brief.blockers).toEqual([])
  expect(preview.brief.text).not.toContain('Requested model')
  expect(await list()).toMatchObject({ ok: true, snapshot: { runs: [saved] } })
  expect(await service.tasks(game, { type: 'read' })).toMatchObject({
    snapshot: { tasks: [{ status: 'Assigned', assignment: { ownerId: owner, reviewerId: reviewer } }] },
  })
})
