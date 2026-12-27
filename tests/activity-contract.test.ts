import { randomUUID } from 'node:crypto'
import { expect, it } from 'vitest'
import { parseActivity } from '../src/shared/activity'

const projectId = randomUUID()
const event = {
  schemaVersion: 1,
  projectId,
  eventId: randomUUID(),
  source: 'codex',
  timestamp: new Date().toISOString(),
  type: 'work.progress',
  payload: { summary: 'Modelled a cabin door.' },
}
const parse = (changes: Record<string, unknown>) =>
  parseActivity({ ...event, ...changes }, projectId)
const payload = (values: Record<string, unknown>) =>
  parse({ payload: { ...event.payload, ...values } })

it('round-trips versioned paths, preview references, skills and attribution', () => {
  const valid = {
    ...event,
    employeeId: randomUUID(),
    taskId: randomUUID(),
    sessionId: 'run-14',
    runId: 'build-1',
    payload: {
      summary: 'Checking hinges',
      progress: 40,
      files: ['Source/Doors.cpp'],
      previews: ['Models/Hinge.glb', 'Art/Door.jpg', 'Audio/Door.wav', 'Art/Door.png'],
      skills: [{ id: 'models', version: 3 }],
    },
  }
  expect(parse(valid)).toEqual(valid)
  expect(parse({ type: 'test.failed', source: 'tool' }).type).toBe('test.failed')
  expect(parse({ type: 'delivery.reported' }).type).toBe('delivery.reported')
})

it('reserves anonymous file events for native observations', () => {
  const observed = {
    ...event,
    source: 'filesystem',
    type: 'file.created',
    payload: { summary: 'Added a file', files: ['Content/Door.uasset'] },
  }
  expect(parseActivity(observed, projectId, 'observation')).toEqual(observed)
  expect(() => parse(observed)).toThrow()
  expect(() => parseActivity({ ...observed, employeeId: 'me' }, projectId, 'observation')).toThrow()
  expect(() =>
    parseActivity({ ...observed, type: 'test.passed' }, projectId, 'observation'),
  ).toThrow()
  expect(() =>
    parseActivity(
      { ...observed, type: 'file.deleted', payload: event.payload },
      projectId,
      'observation',
    ),
  ).toThrow()
})

it('rejects malformed claims, commands and mismatched scope', () => {
  for (const change of [
    { schemaVersion: 2 },
    { projectId: randomUUID() },
    { eventId: 'not-an-id' },
    { timestamp: 'tomorrow' },
    { timestamp: '2025-02-31T00:00:00.000Z' },
    { type: 'task.approve' },
    { source: 'user' },
    { source: 'filesystem' },
    { runId: '../abc' },
    { command: 'launch' },
    { payload: null },
    { type: 'files.changed' },
    { type: 'preview.added' },
    { type: 'file.modified' },
    { employeeId: undefined },
    { type: 'test.passed', payload: { ...event.payload, progress: 100 } },
  ])
    expect(() => parse(change)).toThrow()
  for (const value of [
    { progress: 101 },
    { progress: -1 },
    { progress: 0.5 },
    { summary: ' ' },
    { summary: 'token=secret' },
    { summary: 'C:\\private' },
    { summary: 'raw\nlog' },
    { summary: 'abc\u202e' },
    { previews: ['Art/Hinge.blend'] },
    { files: [] },
    { skills: [{ id: 'modelling', version: 2 }] },
    { files: ['Door.cpp', 'Door.cpp'] },
    { files: Array.from({ length: 48 }, (_, i) => i + '/' + '樹'.repeat(150) + '.png') },
  ])
    expect(() => payload(value)).toThrow()
  expect(() =>
    parse({
      employeeId: 'someone',
      payload: { ...event.payload, skills: [{ id: 'modelling', version: 0 }] },
    }),
  ).toThrow()
})

it('uses the same restricted relative names as Game Files', () => {
  for (const path of [
    '../Door',
    '/Users/a',
    'x//file',
    'C:/Windows/System32',
    'name:stream',
    'A\\b',
    'CON.txt',
    '.git/config',
    'Game/Saved/Game.ini',
    'Art/.hidden',
    'Auth.json',
    'Api-Key.txt',
    'config/DefaultCrypto.ini',
    'Saved/Logs/Game.log',
    'Textures/../a.png',
    'Audio/nul.wav',
    'a/'.repeat(21) + 'a.cpp',
  ]) {
    expect(() => payload({ files: [path] }), path).toThrow()
  }
})
