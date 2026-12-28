import { randomUUID } from 'node:crypto'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { expect, it, onTestFinished } from 'vitest'
import { studioCommand } from '../src/main/studio/command'
import { setup } from './orchestration-fixture'

async function example() {
  const folder = mkdtempSync(join(tmpdir(), 'studio-write-'))
  onTestFinished(() => rmSync(folder, { recursive: true, force: true }))
  const file = join(folder, 'studio.sqlite')
  const app = await setup(file)
  const db = new DatabaseSync(file)
  onTestFinished(() => db.close())
  const ids = { projectId: app.game, taskId: app.scope.taskId }
  const context = () => studioCommand(db, 'context', ids) as { revision: string }
  const request = () => ({
    ...ids, requestId: randomUUID(), employeeId: app.owner, summary: 'Working on the palette.',
    revision: context().revision,
  })
  const run = (name: string, fields: object) => studioCommand(db, name, fields)
  return { ...app, sql: db, request, run, context }
}

it('rolls back task status, history and activity when recording a receipt fails', async () => {
  const f = await example()
  const before = f.tasks()
  const change = f.request()
  f.sql.exec("CREATE TEMP TRIGGER abort_receipt BEFORE INSERT ON studio_receipts BEGIN SELECT RAISE(ABORT,'test'); END")
  expect(() => f.run('start', change)).toThrow('test')
  expect(f.tasks()).toEqual(before)
  expect(f.db.activityPage(f.game).records).toHaveLength(0)
  f.sql.exec('DROP TRIGGER abort_receipt')
  const result = f.run('start', change)
  expect(f.run('start', change)).toEqual(result)
  expect(f.db.activityPage(f.game).records).toHaveLength(1)
})

it('refuses stale assignment details, unverified stages and malformed evidence', async () => {
  const f = await example()
  const stale = f.request()
  f.db.select(null)
  expect(() => f.run('start', stale)).toThrow()
  f.db.select(f.game)
  const started = f.run('start', f.request())
  const current = { ...f.request(), ...('sessionId' in started ? { sessionId: started.sessionId } : {}) }
  const records = f.tasks()
  for (const [name, fields] of [
    ['checklist', { criteria: [2] }], ['checklist', { criteria: [1,1] }],
    ['evidence', { files: ['../private.txt'] }], ['review', { decision: 'pass' }],
    ['submit', { reportIds: [randomUUID()] }], ['progress', { progress: 150 }],
    ['start', { status: 'Completed' }], ['approve', {}],
  ] as const) expect(() => f.run(name, { ...current, ...fields })).toThrow()
  expect(f.tasks()).toEqual(records)
  expect(f.db.activityPage(f.game).records).toHaveLength(1)
  expect(f.run('block', current)).toMatchObject({ status: 'In progress' })
  expect(f.tasks().tasks[0]?.hold?.kind).toBe('Blocked')
})
