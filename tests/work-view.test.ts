import { randomUUID } from 'node:crypto'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { it, expect, onTestFinished } from 'vitest'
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
  return { app, context, view, send, taskId }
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
