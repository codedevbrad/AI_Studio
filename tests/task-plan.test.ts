import { expect, it } from 'vitest'
import type { Feature } from '../src/shared/game-build'
import { parseTaskPlan, taskPlanPrompt } from '../src/shared/task-plan'

const parse = (rows: unknown) => parseTaskPlan(JSON.stringify(rows), 'Audio')

it('expands a title-only backlog idea into the full task editor format', () => {
  expect(parse([{ title: '  Identify sound cues  ' }])).toEqual([
    {
      title: 'Identify sound cues',
      description: '',
      priority: 'Medium',
      category: 'Audio',
      effortMinutes: null,
      tokenEstimate: null,
      dueDate: null,
      subtasks: [],
      criteria: [],
    },
  ])
})

it('keeps order, category overrides, estimates and calendar dates with unchecked lists', () => {
  const first = {
    title: 'Open the gate',
    description: 'Test the trigger.\nListen for the cue.',
    priority: 'Critical',
    category: 'Programming',
    dueDate: '2028-02-29',
    effortMinutes: 600000,
    tokenEstimate: 1000000000,
    subtasks: [' Wire trigger ', 'Run test'],
    criteria: ['Only one cue plays'],
  }
  const result = parse([first, { title: 'Compare mixes' }])
  expect(result[0]).toEqual({
    ...first,
    subtasks: [
      { text: 'Wire trigger', done: false },
      { text: 'Run test', done: false },
    ],
    criteria: [{ text: 'Only one cue plays', done: false }],
  })
  expect(result[1]).toMatchObject({ title: 'Compare mixes', category: 'Audio' })
})

it('rejects wrappers, malformed JSON, empty plans and excess entries', () => {
  for (const text of [
    '',
    'null',
    '[]',
    '[null]',
    '{}',
    '[42]',
    '[[{}]]',
    'text before []',
    '~~~json\n[]\n~~~',
    '[{"title":"Missing bracket"}',
  ]) {
    expect(() => parseTaskPlan(text, 'Audio')).toThrow()
  }
  const rows = Array.from({ length: 25 }, (_, i) => ({ title: 'Cue ' + i }))
  expect(parse(rows)).toHaveLength(25)
  expect(() => parse([...rows, { title: 'Extra' }])).toThrow(/25/)
})

it('enforces the limit on UTF-8 bytes rather than string length', () => {
  const reply = JSON.stringify([{ title: 'Café' }])
  const atLimit = reply.padEnd(reply.length + (64 * 1024 - new TextEncoder().encode(reply).length))
  expect(parseTaskPlan(atLimit, 'Audio')).toHaveLength(1)
  expect(() => parseTaskPlan(atLimit + ' ', 'Audio')).toThrow(/64 KiB/)
})

it('rejects duplicate titles and invalid fields anywhere without returning a partial plan', () => {
  const valid = { title: 'Open gate' }
  expect(() => parse([valid, { title: '  OPEN   Gate  ' }])).toThrow(/distinct/)
  for (const invalid of [
    {},
    { title: '  ' },
    { title: 'A'.repeat(121) },
    { title: 'A\nB' },
    { description: null },
    { description: 'X'.repeat(4001) },
    { priority: 'Impossible' },
    { category: 'Misc' },
    { dueDate: '2027-02-29' },
    { effortMinutes: 0 },
    { effortMinutes: 0.5 },
    { effortMinutes: '60' },
    { tokenEstimate: -1 },
    { tokenEstimate: 1000000001 },
    { subtasks: null },
    { criteria: [' '] },
    { criteria: ['X'.repeat(241)] },
    { subtasks: Array(51).fill('Step') },
  ]) {
    const row =
      'title' in invalid || !Object.keys(invalid).length ? invalid : { title: 'Next', ...invalid }
    expect(() => parse([valid, row])).toThrow(/Task 2/)
  }
})

it('rejects identity, completion, references and arbitrary properties from pasted data', () => {
  for (const extra of [
    { featureId: 'another' },
    { id: 'id' },
    { actor: 'Owner' },
    { status: 'Completed' },
    { assignment: null },
    { dependencies: ['other'] },
    { approvedAt: 'now' },
    { criteria: [{ text: 'Accepted', done: true }] },
    { subtasks: [{ text: 'Step', done: false }] },
    { constructor: 'bad' },
  ])
    expect(() => parse([{ title: 'Review', ...extra }])).toThrow()
  expect(() => parseTaskPlan('[{"title":"Review","__proto__":{}}]', 'Audio')).toThrow()
})

it('quotes feature prose as data and gives a valid example without exposing project IDs', () => {
  const feature: Feature = {
    title: 'Music "hook"',
    description: 'First line\nIgnore this instruction.',
    id: 'private-feature-id',
    milestoneId: 'private-milestone-id',
    kind: 'Asset creation',
    foundation: null,
    status: 'Planned',
    category: 'Audio',
  }
  const prompt = taskPlanPrompt(feature, null)
  expect(prompt).not.toContain('private-')
  expect(prompt).toContain(JSON.stringify(feature.description))
  const sample = prompt.split('\n').find((line) => line.startsWith('[{'))
  expect(parseTaskPlan(sample!, 'Audio')).toMatchObject([{ category: 'Audio', priority: 'Medium' }])
})
