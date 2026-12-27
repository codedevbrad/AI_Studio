import { randomUUID } from 'node:crypto'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { expect, it, onTestFinished } from 'vitest'
import { searchActivity } from '../src/main/activity/search'
import type { ActivityInput } from '../src/main/activity/store'
import type { ActivityEvent } from '../src/shared/activity'
import {
  activityGroups,
  activityPageSize,
  parseActivitySearch,
  type ActivitySearchQuery,
} from '../src/shared/activity-search'
import { fixture, profile } from './team-fixture'

async function game() {
  const folder = mkdtempSync(join(tmpdir(), 'studio-history-'))
  const file = join(folder, 'studio.sqlite')
  const f = fixture(file)
  const db = new DatabaseSync(file)
  onTestFinished(async () => {
    db.close()
    await f.service.close()
    rmSync(folder, { recursive: true, force: true, maxRetries: 3 })
  })
  const id = await f.createGame('Moon')
  function event(fields: Partial<ActivityEvent> = {}): ActivityEvent {
    return {
      schemaVersion: 1,
      projectId: id,
      eventId: randomUUID(),
      source: 'codex',
      timestamp: '2025-01-01T00:00:00.000Z',
      type: 'work.started',
      payload: { summary: 'Preparing the level.' },
      ...fields,
    }
  }
  function append(...rows: ActivityEvent[]) {
    const inputs: ActivityInput[] = rows.map((input) => ({
      origin: input.source === 'filesystem' ? 'observation' : 'report',
      input,
    }))
    expect(f.db.appendActivity(id, inputs)).toBe(rows.length)
  }
  const search = (query: ActivitySearchQuery = {}) => searchActivity(db, id, query)
  return { f, db, id, event, append, search }
}

async function assignment() {
  const test = await game()
  const { f, id } = test
  const employeeId = f.write({ type: 'create', join: true, profile }).members[0]!.employeeId
  const fields = { name: 'Scenery', description: 'World art', icon: 'Palette', colour: '#75babe' }
  const departmentId = f.write({ type: 'addDepartment', fields }).departments[0]!.id
  f.write({
    type: 'assign',
    employeeId,
    departmentId,
    managerId: null,
    allocation: 50,
    role: 'Artist',
  })
  const build = f.db.gameBuild(id, { type: 'read' })
  if (!build.ok) throw new Error(build.error)
  const feature = build.build.features[0]!
  const value = {
    title: 'Paint the sky',
    description: '',
    category: 'Art & Assets',
    priority: 'Medium',
    dueDate: null,
    effortMinutes: null,
    tokenEstimate: null,
    subtasks: [],
    criteria: [],
  }
  const tasks = f.db.tasks(id, {
    type: 'save',
    version: build.build.version,
    featureId: feature.id,
    id: null,
    value,
    reason: '',
  })
  if (!tasks.ok) throw new Error(tasks.error)
  const taskId = tasks.snapshot.tasks[0]!.id
  const linked = { employeeId, taskId }
  const filters = {
    ...linked,
    departmentId,
    milestoneId: feature.milestoneId!,
    featureId: feature.id,
  }
  return { ...test, linked, filters }
}

it('accepts only bounded filters, real UTC instants and safe integer cursors', () => {
  expect(parseActivitySearch({ text: '  sky  ', file: 'Source\\Sky', asOf: 0 })).toEqual({
    text: 'sky',
    file: 'Source/Sky',
    asOf: 0,
  })
  const from = '2026-02-01T00:00:00.000Z'
  for (const input of [
    null,
    [],
    'all',
    Object.create({ source: 'tool' }),
    { projectId: 'other' },
    { limit: 200 },
    { group: 'constructor' },
    { source: 'hidden' },
    { from, until: from },
    { from, until: '2025-10-31T00:00:00.000Z' },
    { until: '2026-02-29T00:00:00.000Z' },
    { from: '2026-04-05' },
    { before: 0 },
    { before: 0.1 },
    { asOf: -1 },
    { asOf: Infinity },
    { asOf: Number.MAX_SAFE_INTEGER + 1 },
    { file: 'a'.repeat(513) },
    { text: 'a'.repeat(201) },
    { text: 'hello\nworld' },
    { departmentId: [] },
    { eventId: 'bad' },
    { taskId: "a' OR '1'='1" },
    { employeeId: '' },
    { featureId: undefined },
    { milestoneId: 5 },
  ])
    expect(() => parseActivitySearch(input)).toThrow()
})

it('matches overlapping review groups and counts prior to paging or group selection', async () => {
  const { event, append, search } = await game()
  const files = ['Unreal/Source/Sky.cpp']
  append(
    event(),
    event({ type: 'test.passed' }),
    event({ type: 'test.failed' }),
    event({ type: 'work.blocked' }),
    event({ type: 'work.failed' }),
    event({ type: 'delivery.reported', source: 'tool' }),
    event({ type: 'files.changed', payload: { summary: 'Edited sky.', files } }),
    event({ type: 'file.modified', source: 'filesystem', payload: { summary: 'Saved.', files } }),
    event({ type: 'preview.added', payload: { summary: 'Preview.', previews: ['Art/Sky.glb'] } }),
  )
  const counts = {
    all: 9,
    attention: 4,
    tests: 2,
    blockers: 1,
    failures: 2,
    deliveries: 1,
    files: 3,
  }
  for (const group of activityGroups) {
    const page = search({ group })
    expect(page.counts).toEqual(counts)
    expect(page.records).toHaveLength(counts[group])
  }
  expect(search({ group: 'failures', before: 1 })).toMatchObject({ records: [], counts })
  expect(search({ source: 'filesystem' }).counts).toMatchObject({ all: 1, tests: 0, attention: 0 })
  expect(search({ source: 'tool', group: 'tests' })).toMatchObject({
    records: [],
    counts: { all: 1, attention: 1, deliveries: 1 },
  })
})

it('combines date boundaries, attribution, path, source and literal search across all history', async () => {
  const { db, linked, filters, event, append, search } = await assignment()
  // A local spring-forward day spans just 23 hours. The writer's claimed time
  // is a year earlier and must not control the date filter.
  const from = '2026-03-08T05:00:00.000Z'
  const until = '2026-03-09T04:00:00.000Z'
  const payload = {
    summary: 'Sky is 100% painted',
    files: ['Source/Sky_A.cpp'],
    previews: ['Art/Dawn.png'],
  }
  const report = () => event({ ...linked, type: 'delivery.reported', payload })
  const rows = [report(), report(), report(), report()]
  append(...rows)
  const instants = ['2026-03-08T04:59:59.999Z', from, '2026-03-09T03:59:59.999Z', until]
  const stamp = db.prepare('UPDATE activity_events SET received_at=? WHERE event_id=?')
  rows.forEach((row, i) => stamp.run(instants[i]!, row.eventId))
  const query = {
    ...filters,
    from,
    until,
    file: 'ART\\da',
    source: 'codex',
    group: 'deliveries',
    text: '100%',
  } as const
  const page = search(query)
  expect(page.records.map((r) => r.event)).toEqual([rows[2], rows[1]])
  expect(page.counts).toMatchObject({ all: 2, deliveries: 2 })
  expect(search({ ...query, file: 'sky_a' }).records).toHaveLength(2)
  for (const text of [
    'Maya',
    'Scenery',
    'T-001',
    'Paint the sky',
    'Game Art Direction',
    'Concept & Planning',
    'sky_a',
    'dawn.png',
    filters.employeeId,
    'delivery.reported',
  ])
    expect(search({ ...query, text }).records, text).toHaveLength(2)
  for (const key of Object.keys(filters))
    expect(search({ ...query, [key]: randomUUID() }).records).toHaveLength(0)
  for (const text of ['sky_b', "a' OR 1=1 --", '999%']) expect(search({ text }).counts.all).toBe(0)
  expect(search({ file: 'sky%a' }).records).toEqual([])
})

it('preserves a sequence snapshot through newer writes and locates an exact old report', async () => {
  const { db, event, append, search } = await game()
  const empty = search()
  const rows = Array.from({ length: 2 * activityPageSize + 7 }, () => event())
  append(...rows)
  db.exec('PRAGMA query_only=ON')
  const first = search()
  expect(first.records).toHaveLength(activityPageSize)
  expect(first.hasMore).toBe(true)
  const { asOf } = first
  const second = search({ asOf, before: first.records.at(-1)!.sequence })
  append(event({ type: 'work.failed' }))
  const third = search({ asOf, before: second.records.at(-1)!.sequence })
  expect(third.hasMore).toBe(false)
  expect(third.latest).toBeGreaterThan(asOf)
  expect(third.counts).toEqual(first.counts)
  expect([first, second, third].flatMap((p) => p.records.map((r) => r.event))).toEqual(
    [...rows].reverse(),
  )
  expect(search({ asOf }).records).toEqual(first.records)
  expect(search({ asOf: empty.asOf }).records).toEqual([])
  expect(search().counts.all).toBe(rows.length + 1)
  expect(search({ eventId: rows[0]!.eventId })).toMatchObject({
    records: [{ event: rows[0] }],
    counts: { all: 1 },
    hasMore: false,
  })
})

it('keeps stored labels and IDs searchable without exposing another team after transfer or removal', async () => {
  const { db, id, f, event, append, linked, filters, search } = await assignment()
  append(event(linked))
  const { employeeId, taskId } = linked
  f.write({ type: 'edit', employeeId, profile: { ...profile, name: 'Rose' } })
  db.prepare("UPDATE tasks SET title='Cloud studies' WHERE id=?").run(taskId)
  const renamed = search()
  expect(renamed.options.employees[0]?.label).toBe('Rose (was Maya)')
  expect(renamed.options.tasks[0]?.label).toContain('Cloud studies (was Paint the sky)')
  expect(renamed.records[0]).toMatchObject({ employeeName: 'Maya', taskTitle: 'Paint the sky' })
  for (const text of ['Rose', 'Maya', 'Cloud studies', 'Paint the sky'])
    expect(search({ text }).records).toHaveLength(1)
  const fields = { name: 'Lighting', description: '', icon: 'Palette', colour: '#75babe' }
  const departmentId = f.write({ type: 'addDepartment', fields }).departments.at(-1)!.id
  f.write({
    type: 'assign',
    employeeId,
    departmentId,
    managerId: null,
    allocation: 40,
    role: 'Artist',
  })
  expect(search(filters).records).toHaveLength(0)
  expect(search({ ...filters, departmentId }).records).toHaveLength(1)
  f.write({ type: 'archive', employeeId })
  db.prepare('DELETE FROM tasks WHERE id=?').run(taskId)
  const prior = search(linked)
  expect(prior.options.departments).toEqual([])
  expect(prior.options.employees).toEqual([{ id: employeeId, label: 'Maya (historical)' }])
  expect(prior.options.tasks).toEqual([{ id: taskId, label: 'Paint the sky (historical)' }])
  expect(prior.records).toEqual(renamed.records)
  expect(search({ text: 'Rose' }).records).toEqual([])
  db.prepare('DELETE FROM build_state WHERE project_id=?').run(id)
  const missing = search({ featureId: filters.featureId, milestoneId: filters.milestoneId })
  expect(missing.records).toEqual(renamed.records)
  expect(missing.options.features[0]?.label).toContain('historical')
  expect(missing.options.milestones[0]?.label).toContain('historical')
})

it('checks project selection, isolates equal event IDs and filters unsafe labels', async () => {
  const { db, id, f, event, append, linked, search } = await assignment()
  const original = event(linked)
  append(original)
  db.prepare("UPDATE employees SET name='token=secret' WHERE id=?").run(linked.employeeId)
  db.prepare("UPDATE activity_events SET task_title='password=secret' WHERE project_id=?").run(id)
  expect(JSON.stringify(search())).not.toContain('secret')
  const other = await f.createGame('Elsewhere')
  const copy = event({
    projectId: other,
    eventId: original.eventId,
    payload: { summary: 'Private.' },
  })
  f.db.appendActivity(other, [{ origin: 'report', input: copy }])
  expect(() => search()).toThrow(/open/i)
  expect(db.isTransaction).toBe(false)
  const page = searchActivity(db, other, { eventId: original.eventId })
  expect(page.records.map((r) => r.event)).toEqual([copy])
  expect(Object.values(page.options).flat()).toHaveLength(0)
  f.db.select(id)
  expect(search({ text: 'Private' }).records).toEqual([])
  expect(search({ eventId: original.eventId }).records[0]?.event).toEqual(original)
  f.db.update({ ...f.db.get(id), archived: true })
  expect(() => search()).toThrow()
})

it('bounds reference menus while keeping an older selected ID visible', async () => {
  const { db, id, event, search } = await game()
  const insert = db.prepare(`INSERT INTO activity_events
    (project_id,event_id,received_at,event,employee_name) VALUES(?,?,?,?,?)`)
  const first = randomUUID()
  db.exec('BEGIN')
  for (let i = 0; i < 502; i++) {
    const report = event({ employeeId: i ? randomUUID() : first })
    insert.run(id, report.eventId, report.timestamp, JSON.stringify(report), 'Artist ' + i)
  }
  db.exec('COMMIT')
  const all = search()
  expect(all.options.employees).toHaveLength(500)
  expect(all.options.employees.some((o) => o.id === first)).toBe(false)
  const filtered = search({ employeeId: first })
  expect(filtered.records).toHaveLength(1)
  expect(filtered.options.employees).toHaveLength(500)
  expect(filtered.options.employees.some((o) => o.id === first)).toBe(true)
})
