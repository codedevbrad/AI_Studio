// Run with Node from the checkout. No CLI profile, Electron window, worker or provider.
import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { mkdtempSync, realpathSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { basename, dirname, join } from 'node:path'
import { performance } from 'node:perf_hooks'
import { DatabaseSync } from 'node:sqlite'
import { ProjectDatabase } from '../src/main/projects/database.ts'
import { studioCommand } from '../src/main/studio/command.ts'
import { assignment } from '../src/main/studio/queries.ts'
import { checkSessionSchema } from '../src/main/studio/session-schema.ts'
import { bindSession, reportSession } from '../src/main/studio/sessions.ts'

const read = { type: 'read' }
const game = randomUUID()
const ms = (value) => Number(value.toFixed(3))

function result(reply) {
  if (!reply.ok) throw Error(reply.error)
  return reply
}

function samples(n, run) {
  const values = []
  for (let i = 0; i < n; i++) {
    const start = performance.now()
    run(i)
    values.push(performance.now() - start)
  }
  values.sort((a, b) => a - b)
  return {
    samples: n, mean: ms(values.reduce((sum, value) => sum + value, 0) / n),
    p50: ms(values[Math.ceil(n * 0.5) - 1]), p95: ms(values[Math.ceil(n * 0.95) - 1]),
    max: ms(values.at(-1)),
  }
}

function populate(library) {
  const now = new Date().toISOString()
  library.insert({
    id: game, kind: 'plan', name: 'Estuary', description: 'Offline scale fixture.',
    root: null, descriptor: null, artwork: null, engine: null, gitIssue: null, paths: {},
    archived: false, createdAt: now, updatedAt: now, lastOpenedAt: null,
  })
  library.select(game)
  let team = result(library.team(game, read)).team
  const staff = (change) => {
    team = result(library.team(game, { ...change, revision: team.revision })).team
  }
  for (let i = 0; i < 8; i++) {
    staff({
      type: 'addDepartment',
      fields: { name: 'Group ' + (i + 1), icon: 'Users', colour: '#4488aa', description: '' },
    })
    const departmentId = team.departments.at(-1).id
    for (const employee of team.employees.slice(i * 2, i * 2 + 2))
      staff({ type: 'recruitToDepartment', departmentId, employeeId: employee.id })
  }
  assert.equal(team.departments.length, 8)
  assert.equal(team.members.length, 16)
  const skills = library.skills(game, read)
  let build = result(library.gameBuild(game, read)).build
  for (let i = build.features.length; i < 50; i++) {
    build = result(library.gameBuild(game, {
      type: 'feature', version: build.version, id: null,
      value: {
        title: 'Map section ' + (i + 1), description: 'Check route visibility.',
        category: 'World Design', kind: 'Major feature', status: 'Planned',
        milestoneId: build.milestones[i % build.milestones.length].id,
      },
    })).build
  }
  assert.equal(build.features.length, 50)
  let board = result(library.tasks(game, read)).snapshot
  function change(action) {
    board = result(library.tasks(game, { ...action, version: board.version })).snapshot
  }
  for (const feature of build.features) {
    change({
      type: 'plan', featureId: feature.id,
      entries: Array.from({ length: 4 }, (_, i) => ({
        title: feature.title + ' · check ' + (i + 1), category: feature.category,
        description: 'Review the approach at dusk.', priority: 'Medium', dueDate: null,
        effortMinutes: 15, tokenEstimate: null, subtasks: [],
        criteria: [{ text: 'Route remains visible', done: false }],
      })),
    })
  }
  assert.equal(board.tasks.length, 200)
  for (const { id, number } of board.tasks) {
    const owner = team.members[(number - 1) % team.members.length]
    const reviewer = team.members[number % team.members.length]
    change({
      type: 'assign', id, reason: '', teamRevision: team.revision, skillRevision: skills.revision,
      value: {
        ownerId: owner.employeeId, departmentId: owner.departmentId, reviewerId: reviewer.employeeId,
        instructions: 'Compare the lighting.', skillIds: [],
      },
    })
    change({ type: 'transition', id, to: 'In progress', reason: '' })
  }
  assert.equal(new Set(board.tasks.map(t => t.assignment.ownerId)).size, 16)
  assert.equal(new Set(board.tasks.map(t => t.assignment.departmentId)).size, 8)
  return board.tasks
}

// Preload 999 closed attempts via the session and activity writers. Reuse the
// immutable assignment within a task. Only the measured commands below pass
// through full revision, idempotency and receipt checks on every report.
function history(db, tasks) {
  for (const task of tasks) {
    db.exec('BEGIN IMMEDIATE')
    try {
      const scope = assignment(db, game, task.id)
      assert.deepEqual(scope.brief.blockers, [])
      const base = {
        game, taskId: task.id, employeeId: task.assignment.ownerId, execution: 'coordinated', body: {},
      }
      const attempts = task === tasks.at(-1) ? 4 : 5
      for (let n = 0; n < attempts; n++) {
        const first = { ...base, eventId: randomUUID(), name: 'start' }
        const session = bindSession(db, first, scope)
        reportSession(db, first, session, false, 'work.started', { summary: 'Started the route check.' })
        for (let step = 1; step <= 8; step++) {
          reportSession(db, { ...base, name: 'progress', eventId: randomUUID() }, session, false,
            'work.progress', { summary: 'Checked another sightline.', progress: step * 10 })
        }
        reportSession(db, { ...base, name: 'finish', eventId: randomUUID() }, session, false,
          'work.completed', { summary: 'Finished this pass.' })
      }
      db.exec('COMMIT')
    } catch (error) {
      if (db.isTransaction) db.exec('ROLLBACK')
      throw error
    }
  }
}

function begin(db, task) {
  const request = { projectId: game, taskId: task.id }
  const { revision } = studioCommand(db, 'context', request)
  const employeeId = task.assignment.ownerId
  let last = studioCommand(db, 'start', {
    ...request, employeeId, revision, requestId: randomUUID(), summary: 'Comparing dusk references.',
  })
  let body
  function send(i) {
    body = {
      ...request, employeeId, revision: last.revision, sessionId: last.sessionId, requestId: randomUUID(),
      summary: 'Visibility sample ' + i, progress: Math.floor(i * 100 / 509),
    }
    last = studioCommand(db, 'progress', body)
    return last
  }
  for (let i = 1; i <= 9; i++) send(i)
  return {
    sessionId: last.sessionId, send,
    replay: () => assert.deepEqual(studioCommand(db, 'progress', body), last),
  }
}

function run(file) {
  const setup = performance.now()
  let library = new ProjectDatabase(file)
  let db
  try {
    const tasks = populate(library)
    db = new DatabaseSync(file, { enableForeignKeyConstraints: true, timeout: 3000 })
    history(db, tasks)
    const current = begin(db, tasks.at(-1))
    const { sessionId } = current
    const query = (input) => result(library.workSessions(game, input))
    library.close()
    const seeded = performance.now()
    library = new ProjectDatabase(file)
    const reopened = performance.now()
    assert.equal(library.active(), game)
    const gameView = { ...library.get(game), status: 'Planning', issues: [], git: false }
    const list = query({ type: 'list' })
    const listed = performance.now()
    assert.deepEqual(list.counts, { all: 1000, open: 1, attention: 0, closed: 999 })
    assert.equal(list.sessions.length, 25)
    assert.equal(list.sessions[0].id, sessionId)
    const cursor = library.workCursor()
    assert.equal(cursor.activity, 10000)
    assert.equal(cursor.session, 10000)
    let last
    const start = performance.now()
    const writes = samples(500, i => { last = current.send(i + 10) })
    const end = performance.now()
    current.replay()
    const after = library.workCursor(cursor)
    assert.equal(after.activity - cursor.activity, 500)
    assert.equal(after.session - cursor.session, 500)
    assert.equal(after.version, cursor.version)
    assert.equal(query({ type: 'list', filter: 'open' }).sessions[0].lastEventId, last.eventId)
    const detail = () => query({ type: 'detail', sessionId })
    const page = detail()
    assert.equal(page.events.length, 40)
    assert.equal(page.events.at(-1).eventId, last.eventId)
    assert.equal(page.session.progress, 100)
    assert.equal(page.older, true)
    const older = query({ type: 'detail', sessionId, before: page.events[0].sequence })
    assert.equal(older.events.length, 40)
    assert.ok(older.events.at(-1).sequence < page.events[0].sequence)
    const feed = library.activityPage(game)
    assert.equal(feed.records.length, 100)
    assert.equal(feed.diagnostics.length, 0)
    assert.equal(feed.records[0].event.eventId, last.eventId)
    assert.equal(library.activitySignals(game).some(s => s.eventId === last.eventId), true)
    const dashboard = () => library.integrationStatus(gameView, false)
    assert.equal(dashboard().open, 1)
    assert.equal(dashboard().lastReportAt, feed.records[0].receivedAt)
    checkSessionSchema(db)
    assert.equal(db.prepare('PRAGMA foreign_key_check').get(), undefined)
    console.log(JSON.stringify({
      check: 'chat-scale', unit: 'ms', employees: 16, departments: 8, features: 50, tasks: 200,
      sessions: 1000, reports: cursor.session, afterBurst: after.session,
      setup: ms(seeded - setup), sqliteReopen: ms(reopened - seeded), firstList: ms(listed - reopened),
      burst: ms(end - start), fullCommand: writes,
      operations: samples(20, () => query({ type: 'list' })),
      sessionDetail: samples(20, detail),
      activity: samples(20, () => library.activityPage(game)),
      deskSignals: samples(10, () => library.activitySignals(game)),
      taskBoard: samples(20, () => result(library.tasks(game, read))),
      dashboard: samples(50, dashboard),
      idleCursor: samples(100, () => library.workCursor(after)),
    }))
  } finally {
    db?.close()
    library.close()
  }
}

const root = realpathSync.native(tmpdir())
const folder = mkdtempSync(join(root, 'studio-chat-scale-'))
try {
  run(join(folder, 'fixture.sqlite'))
} finally {
  assert.equal(dirname(realpathSync.native(folder)), root)
  assert.match(basename(folder), /^studio-chat-scale-[a-zA-Z0-9]{6}$/)
  rmSync(folder, { recursive: true, force: true, maxRetries: 5 })
}
