import { randomUUID } from 'node:crypto'
import { mkdtempSync, readdirSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { it, expect, onTestFinished } from 'vitest'
import { ProjectDatabase } from '../src/main/projects/database'
import { studioCommand } from '../src/main/studio/command'
import { setup } from './orchestration-fixture'

async function fixture() {
  const root = mkdtempSync(join(tmpdir(), 'work-view-'))
  onTestFinished(() => rmSync(root, { recursive: true, force: true, maxRetries: 3 }))
  const file = join(root, 'studio.sqlite')
  const app = await setup(file)
  const client = new DatabaseSync(file)
  onTestFinished(() => client.close())
  const taskId = app.scope.taskId
  const game = app.game
  const scope = { projectId: game, taskId }
  const context = () => studioCommand(client, 'context', scope)
  let receipt = context() as { revision: string; sessionId: string; eventId: string }
  const send = (name: string, fields: object = {}) => {
    receipt = studioCommand(client, name, {
      ...scope, employeeId: app.owner, requestId: randomUUID(), revision: receipt.revision,
      ...(name === 'start' ? {} : { sessionId: receipt.sessionId }),
      summary: 'Checked the palette.', ...fields,
    }) as typeof receipt
    return receipt
  }
  const view = (query: unknown) => app.service.workSessions(game, query)
  return { app, context, view, send, taskId, root }
}

it('paginates session reports and exposes only submitted file references to the reviewer', async () => {
  const { send, view, context, taskId } = await fixture()
  const { sessionId } = send('start', { inputs: ['Art/Palette.png'], tools: ['Image tools'] })
  for (let progress = 0; progress < 40; progress++) send('progress', { progress })
  send('checklist', { criteria: [1] })
  send('evidence', { files: ['Art/Draft.png'] })
  const { eventId } = send('evidence', { files: ['Art/Final.png'] })
  send('submit', { reportIds: [eventId] })
  expect(context()).toMatchObject({ submission: { reports: [{ eventId, files: ['Art/Final.png'] }] } })
  const list = await view({ type: 'list', taskId })
  expect(list).toMatchObject({ more: false, sessions: [{
    id: sessionId, taskId, progress: 100, taskStatus: 'Internal review', command: 'submit',
  }] })
  const query = { type: 'detail', sessionId }
  const detail = await view(query)
  if (!detail.ok || detail.type !== 'detail') throw Error('Expected session detail')
  expect(detail.events).toHaveLength(40)
  expect(detail.older).toBe(true)
  expect(detail.tools).toEqual(['Image tools'])
  expect(JSON.stringify(detail)).not.toContain('Use the morning concept.')
  const previous = await view({ ...query, before: detail.events[0]!.sequence })
  if (!previous.ok || previous.type !== 'detail') throw Error('Expected older events')
  expect(previous.older).toBe(false)
  const all = [...previous.events, ...detail.events]
  expect(all).toHaveLength(45)
  expect(new Set(all.map(e => e.eventId)).size).toBe(45)
  expect(all[0]?.command).toBe('start')
})

it('rejects mixed and foreign work queries and rechecks selection for an existing session', async () => {
  const { view, send, app } = await fixture()
  const { sessionId } = send('start')
  const detail = { type: 'detail', sessionId }
  for (const query of [null, { ...detail, before: 0 }, { ...detail, before: 1.5 },
    { type: 'list', sessionId }, { type: 'list', offset: null }, { type: 'detail', sessionId: randomUUID() },
    { type: 'list', taskId: randomUUID() }, { type: 'approve' }]) {
    expect(await view(query)).toMatchObject({ ok: false })
  }
  const other = await app.createGame('Second game')
  expect(await app.service.workSessions(other, detail)).toMatchObject({ ok: false })
  expect(await view(detail)).toMatchObject({ ok: false })
})

it('counts and searches across pages before filtering the selected game', async () => {
  const { app, send, view } = await fixture()
  for (let i = 0; i < 26; i++) {
    send('start')
    send('finish')
  }
  const { sessionId, eventId } = send('start', { execution: 'manual' })
  const list = { type: 'list' }
  const pending = { type: 'request-stop', sessionId, lastEventId: eventId }
  expect(await app.service.controlSession(app.game, pending)).toMatchObject({ ok: true })
  const counts = { all: 27, open: 1, closed: 26, attention: 1 }
  const query = { ...list, search: 'TeRRain', filter: 'closed' }
  const first = await view(query)
  const second = await view({ ...query, offset: 25 })
  if (!first.ok || first.type !== 'list' || !second.ok || second.type !== 'list') throw Error('Expected pages')
  expect(first.counts).toEqual(counts)
  expect(first.sessions).toHaveLength(25)
  expect(first.more).toBe(true)
  expect(second.more).toBe(false)
  expect(second.sessions).toHaveLength(1)
  expect(new Set([...first.sessions, ...second.sessions].map(s => s.id)).size).toBe(26)
  for (const filter of ['attention','open']) {
    expect(await view({ ...list, filter, search: 'T-001' })).toMatchObject({
      counts, sessions: [{ id: sessionId, stopRequestedAt: expect.any(String), command: 'request-stop' }],
    })
  }
  expect(await view({ ...list, search: '%' })).toMatchObject({ sessions: [] })
  for (const invalid of [{ filter: 'run' }, { search: 'a'.repeat(121) }, { search: null }])
    expect(await view({ ...list, ...invalid })).toMatchObject({ ok: false })
}, 20000)

it('backs up a v25 library and preserves an interrupted session and its locks on upgrade', async () => {
  const { app, root, send } = await fixture()
  const { sessionId } = send('start', { tools: ['Blender'] })
  send('interrupt')
  const legacy = join(root, 'upgrade.sqlite')
  app.db.backup(legacy)
  const old = new DatabaseSync(legacy)
  try {
    old.exec('DROP INDEX studio_task_history; ALTER TABLE studio_sessions DROP COLUMN stop_requested_at; PRAGMA user_version=25;')
  } finally { old.close() }
  const upgraded = new ProjectDatabase(legacy)
  try {
    expect(upgraded.workSessions(app.game, { type: 'detail', sessionId })).toMatchObject({
      ok: true, session: { state: 'Interrupted', stopRequestedAt: null }, tools: ['Blender'],
    })
    const backup = readdirSync(root).find(name => name.startsWith('upgrade.sqlite.before-v26-'))
    expect(backup).toBeTruthy()
    ProjectDatabase.restoreBackup(join(root, backup!), join(root, 'original.sqlite'))
    const db = new DatabaseSync(legacy, { readOnly: true })
    try {
      expect(db.prepare('SELECT resource FROM studio_reservations').get()?.resource).toBe('tool:blender')
    } finally { db.close() }
  } finally { upgraded.close() }
})
