import { randomUUID } from 'node:crypto'
import { linkSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { expect, it, onTestFinished } from 'vitest'
import { setup } from './orchestration-fixture'

const model = 'Assets/Frame.blend'
const mesh = 'Unreal/Content/Frame.uasset'
const render = 'Assets/Frame.png'

async function deliveryFixture() {
  const root = mkdtempSync(join(tmpdir(), 'task-delivery-'))
  onTestFinished(() => rmSync(root, { recursive: true, force: true, maxRetries: 3 }))
  const app = await setup()
  const { db, game, tasks, service, owner } = app
  const { id, featureId } = tasks().tasks[0]!
  for (const dir of ['.ai-studio', 'Assets', 'Unreal/Content'])
    mkdirSync(join(root, dir), { recursive: true })
  const manifest = join(root, '.ai-studio', 'project.json')
  writeFileSync(manifest, JSON.stringify({ id: game }))
  for (const path of [model, mesh, render, 'Assets/Other.md', 'Assets/omitted.md', 'Assets/ignored.exe'])
    writeFileSync(join(root, path), 'test')
  linkSync(join(root, 'Assets/Other.md'), join(root, 'Assets/alias.md'))
  db.update({ ...db.get(game), kind: 'workspace', root })
  const next = (to: 'In progress' | 'Internal review' | 'Awaiting approval' | 'Completed') =>
    ({ type: 'transition' as const, id, to, version: tasks().version, reason: 'Review the mesh.' })
  const inProgress = tasks(next('In progress'))
  const { title, description, category, priority, dueDate, effortMinutes, tokenEstimate, criteria, subtasks } = inProgress.tasks[0]!
  tasks({
    type: 'save', id, featureId, reason: 'Checked the palette.', version: inProgress.version,
    value: { title, description, category, priority, dueDate, effortMinutes, tokenEstimate, subtasks,
      criteria: criteria.map(c => ({ ...c, done: true })) },
  })
  function report(files: string[], previews?: string[]) {
    const eventId = randomUUID()
    const input = {
      schemaVersion: 1, projectId: game, taskId: id, employeeId: owner, eventId,
      timestamp: new Date().toISOString(), source: 'tool', type: 'delivery.reported',
      payload: { summary: 'Ready to review.', files, ...(previews && { previews }) },
    }
    expect(db.appendActivity(game, [{ origin: 'report', input }])).toBe(1)
    return eventId
  }
  function build() {
    const result = db.gameBuild(game, { type: 'read' })
    if (!result.ok) throw new Error(result.error)
    return result.build
  }
  const submit = (...reportIds: string[]) =>
    service.tasks(game, { ...next('Internal review'), reportIds })
  return { ...app, id, featureId, manifest, next, report, submit, build }
}

it('links only verified outputs and previews from selected reports in the submission transaction', async () => {
  const { build, report, submit, featureId, service, game } = await deliveryFixture()
  const first = report([mesh, model, 'Assets/ignored.exe', 'Assets/missing.fbx', 'Assets/alias.md'], [render])
  const second = report([mesh, render])
  report(['Assets/omitted.md'])
  expect(build().links).toEqual([])
  const link = { featureId, path: model }
  expect((await service.gameBuild(game, { type: 'link', ...link, version: build().version })).ok).toBe(true)
  const before = build()
  expect((await submit(first, randomUUID())).ok).toBe(false)
  expect(build()).toEqual(before)
  expect((await submit(first, second)).ok).toBe(true)
  expect(build()).toMatchObject({ version: before.version + 1, revisions: [], links: [
    link, { featureId, path: mesh }, { featureId, path: render },
  ] })
})

it('does not attach files from a replacement workspace or stop review while offline', async () => {
  const { build, report, submit, manifest } = await deliveryFixture()
  writeFileSync(manifest, JSON.stringify({ id: randomUUID() }))
  expect((await submit(report([model]))).ok).toBe(true)
  expect(build().links).toEqual([])
})

it('records the approved round once, with original credit, verified links and review notes', async () => {
  const { tasks, build, report, submit, next, owner, game, db, featureId } = await deliveryFixture()
  const assigned = tasks().tasks[0]!.assignment!
  expect((await submit(report([model]))).ok).toBe(true)
  tasks({ ...next('In progress'), reason: 'Revise frame.' })
  expect(build().revisions).toEqual([])
  expect((await submit(report([mesh, render], [render]))).ok).toBe(true)
  tasks({ ...next('Awaiting approval'), reason: 'Verified clearance in Blender.' })
  expect(build().revisions).toEqual([])
  const before = build()
  const remove = { type: 'unlink', version: before.version, featureId, path: render }
  expect(db.gameBuild(game, remove).ok).toBe(true)
  const approve = { ...next('Completed'), type: 'move' as const, beforeId: null, reason: 'Accepted geometry.' }
  const done = tasks(approve)
  expect(build().revisions).toHaveLength(1)
  const revision = build().revisions[0]!
  expect(revision).toMatchObject({
    createdAt: done.history[0]!.at, title: 'T-001 · Check the terrain palette',
    employeeId: owner, employeeName: assigned.ownerName, featureId,
    paths: [mesh], reason: 'Review the mesh.', commit: null,
  })
  expect(revision.verification).toContain('Verified clearance in Blender.')
  expect(revision.verification).toContain('Accepted geometry.')
  expect(revision.verification).toContain('unlinked')
  expect(() => tasks(approve)).toThrow()
  expect(db.gameBuild(game, { ...remove, version: done.version, path: mesh }).ok).toBe(true)
  expect(build().revisions).toEqual([revision])
})

it('keeps approvals without file reports out of the file revision history', async () => {
  const { tasks, build, next } = await deliveryFixture()
  tasks(next('Internal review'))
  tasks(next('Awaiting approval'))
  tasks(next('Completed'))
  expect(build().revisions).toEqual([])
})
