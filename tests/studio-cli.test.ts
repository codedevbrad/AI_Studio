import { spawn, spawnSync } from 'node:child_process'
import { randomUUID } from 'node:crypto'
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { basename, dirname, join, resolve } from 'node:path'
import { expect, it, onTestFinished } from 'vitest'
import { ProjectDatabase } from '../src/main/projects/database'
import { setup } from './orchestration-fixture'

async function library() {
  const temp = mkdtempSync(join(tmpdir(), 'studio-cli-'))
  const file = join(temp, 'AI Studio', 'studio.sqlite')
  onTestFinished(() => {
    if (dirname(temp) === resolve(tmpdir()) && basename(temp).startsWith('studio-cli-')) {
      rmSync(temp, { recursive: true, force: true, maxRetries: 3 })
    }
  })
  const app = await setup(file)
  const ids = { projectId: app.game, taskId: app.scope.taskId }

  // Every invocation is a new client. Pass only disposable profile locations.
  const env = {
    SystemRoot: process.env.SystemRoot,
    APPDATA: temp, LOCALAPPDATA: temp, USERPROFILE: temp, HOME: temp,
    TEMP: temp, TMP: temp, XDG_CONFIG_HOME: temp,
  }

  function client(command: string, body: object): Promise<Record<string, unknown>> {
    return new Promise((accept, reject) => {
      const processClient = spawn(process.execPath, [resolve('scripts/studio.mjs'), command], {
        env, windowsHide: true, timeout: 10000,
      })
      let stdout = ''
      let stderr = ''
      processClient.stdout.setEncoding('utf8').on('data', chunk => { stdout += chunk })
      processClient.stderr.setEncoding('utf8').on('data', chunk => { stderr += chunk })
      processClient.on('error', reject)
      processClient.stdin.on('error', reject)
      processClient.on('close', code => {
        try {
          const reply = JSON.parse(stdout)
          expect(code, stderr).toBe(reply.ok ? 0 : 1)
          accept(reply)
        } catch (error) {
          reject(error)
        }
      })
      processClient.stdin.end(JSON.stringify(body))
    })
  }

  function run(command: string, body: object | string = '', ok = true) {
    const child = spawnSync(process.execPath, [resolve('scripts/studio.mjs'), command], {
      input: typeof body === 'string' ? body : JSON.stringify(body),
      encoding: 'utf8',
      timeout: 10000,
      windowsHide: true,
      env,
    })
    if (child.error) throw child.error
    expect(child.status, child.stderr || child.stdout).toBe(ok ? 0 : 1)
    const reply: Record<string, unknown> = JSON.parse(child.stdout)
    expect(reply.ok).toBe(ok)
    if (!ok) expect(reply.error).toEqual(expect.stringMatching(/\S/))
    return reply
  }

  function request(revision: unknown, summary: string, employeeId = app.owner) {
    return { ...ids, revision, summary, employeeId, requestId: randomUUID() }
  }
  function within(sessionId: unknown, employeeId = app.owner) {
    return (receipt: Record<string, unknown>, summary: string) => ({
      ...request(receipt.revision, summary, employeeId), sessionId,
    })
  }
  function session(sessionId: unknown) {
    return run('session', { projectId: app.game, sessionId })
  }
  return { ...app, run, client, ids, file, request, within, session }
}

it('deduplicates concurrent clients and accepts just one update per assignment revision', async () => {
  const { client, run, ids, request, within, session, db, game } = await library()
  const start = request(run('context', ids).revision, 'Checking the cabin concept.')
  const [owner, replay] = await Promise.all([client('start', start), client('start', start)])
  expect(owner).toMatchObject({ ok: true, eventId: start.requestId, status: 'In progress' })
  expect(replay).toEqual(owner)
  expect(run('session', { projectId: game }).sessions).toHaveLength(1)

  const work = within(owner.sessionId)
  const first = work(owner, 'First sketch.')
  const second = work(owner, 'Alternative sketch.')
  const race = await Promise.all([client('progress', first), client('progress', second)])
  const winner = race.find(reply => reply.ok)
  expect(race.filter(reply => reply.ok)).toHaveLength(1)
  expect(race.find(reply => !reply.ok)?.error).toMatch(/stale|changed|revision|refresh/i)
  const accepted = first.requestId === winner?.eventId ? first : second
  expect(run('progress', accepted)).toEqual(winner)
  expect(run('context', ids).revision).toBe(winner?.revision)
  expect(session(owner.sessionId).events).toHaveLength(2)
  expect(db.activityPage(game).records.map(({ event }) => event.eventId))
    .toEqual([accepted.requestId, start.requestId])
}, 30000)

it('reads the selected assignment and rejects malformed or cross-game commands', async () => {
  const { run, ids, game, db, createGame, owner, skill, tasks, request } = await library()
  const before = tasks()
  const project = { projectId: game }
  expect(run('project').project).toMatchObject({ id: game })
  expect(run('tasks', project).tasks).toContainEqual(expect.objectContaining({ id: ids.taskId }))
  expect(run('employees', project).employees).toContainEqual(expect.objectContaining({ id: owner }))
  expect(run('skills', { ...project, employeeId: owner }).skills)
    .toContainEqual(expect.objectContaining({ id: skill.id }))
  const context = run('context', ids)
  expect(context.task).toMatchObject({ id: ids.taskId, status: 'Assigned' })
  expect(context.brief).toMatchObject({
    text: expect.stringContaining('Use the morning concept.'),
    revision: expect.any(String),
  })
  run('context', '{', false)
  run('tasks', { ...project, sql: 'SELECT 1' }, false)
  const other = await createGame('Other fixture')
  const stale = request(context.revision, 'Previous project was active.')
  run('start', stale, false)
  run('start', { ...stale, projectId: other }, false)
  run('tasks', project, false)
  run('context', ids, false)
  run('context', { ...ids, projectId: other }, false)
  expect(db.activityPage(other).records).toEqual([])
  db.select(game)
  expect(tasks()).toEqual(before)
  expect(db.activityPage(game).records).toEqual([])
}, 30000)

it('replays one write exactly once and rejects stale, conflicting and misattributed writes', async () => {
  const { run, ids, db, game, tasks, request, reviewer, owner, within, session } = await library()
  const first = request(run('context', ids).revision, 'Started checking the palette.')
  run('start', { ...first, employeeId: reviewer }, false)
  const started = run('start', first)
  expect(started).toMatchObject({
    status: 'In progress', sessionId: expect.any(String), eventId: expect.any(String), employeeId: owner, taskId: ids.taskId,
  })
  const snapshot = tasks()
  expect(snapshot.tasks[0]?.status).toBe('In progress')
  expect(snapshot.history[0]?.actor).toBe('Codex · ' + snapshot.tasks[0]!.assignment!.ownerName)
  const page = db.activityPage(game)
  expect(page.records.filter(({ event }) => event.eventId === started.eventId)).toHaveLength(1)
  expect(page.records[0]?.event).toMatchObject({ ...ids, employeeId: owner, eventId: started.eventId })

  const active = session(started.sessionId)
  expect(active.events).toEqual([expect.objectContaining({ eventId: started.eventId })])
  expect(run('start', first)).toEqual(started)
  run('start', { ...first, summary: 'Conflicting reuse of the same identifier.' }, false)
  run('start', { ...first, employeeId: reviewer }, false)
  const work = within(started.sessionId)
  run('progress', request(started.revision, 'Missing session.'), false)
  run('progress', { ...work(started, 'Unknown session.'), sessionId: randomUUID() }, false)
  run('progress', work(first, 'This client still has the old revision.'), false)
  run('progress', { ...work(started, 'Wrong employee.'), employeeId: reviewer }, false)
  expect(session(started.sessionId)).toEqual(active)
  expect(tasks()).toEqual(snapshot)
  expect(db.activityPage(game)).toEqual(page)
}, 30000)

it('keeps evidence and reviewer credit across reopening and leaves technical approval to the user', async () => {
  const { run, ids, request, reviewer, game, db, service, file, tasks, within, session } = await library()
  const started = run('start', request(run('context', ids).revision, 'Comparing lighting.'))
  const work = within(started.sessionId)
  const update = { ...work(started, 'Compared daylight against dusk.'), mode: 'typing' }
  const progress = run('progress', update)
  expect(progress.revision).not.toEqual(started.revision)
  run('progress', work(started, 'Stale progress.'), false)
  const checked = run('checklist', {
    ...work(progress, 'The route remained readable.'), criteria: [1],
  })
  expect(tasks().tasks[0]?.criteria[0]?.done).toBe(true)
  const evidence = run('evidence', {
    ...work(checked, 'Recorded the palette comparison.'),
    files: ['Documentation/example.md'],
  })
  const submitted = run('submit', {
    ...work(evidence, 'Ready to review.'), reportIds: [evidence.eventId],
  })
  expect(submitted.status).toBe('Internal review')
  const production = session(started.sessionId)
  expect(production.session).toMatchObject({ id: started.sessionId, role: 'Owner', state: 'Finished' })
  expect(production.events).toHaveLength(5)
  expect(production.events).toContainEqual(expect.objectContaining({ eventId: evidence.eventId }))
  expect(run('progress', update)).toEqual(progress)
  run('start', request(submitted.revision, 'Attempted self review.'), false)
  const reviewStart = run('start', request(submitted.revision, 'Independent review.', reviewer))
  expect(reviewStart.sessionId).not.toEqual(started.sessionId)
  const review = within(reviewStart.sessionId, reviewer)
  run('review', {
    ...review(reviewStart, 'Wrong employee.'), employeeId: started.employeeId, decision: 'pass',
  }, false)
  const passed = run('review', {
    ...review(reviewStart, 'Colour contrast is sufficient.'), decision: 'pass',
  })
  expect(passed.status).toBe('Awaiting approval')
  run('approve', review(passed, 'Attempted technical approval.'), false)
  expect(session(started.sessionId)).toEqual(production)
  expect(session(reviewStart.sessionId).session).toMatchObject({
    id: reviewStart.sessionId, role: 'Reviewer', state: 'Finished',
  })
  expect(run('session', { projectId: game }).sessions).toHaveLength(2)
  const saved = tasks()
  expect(saved.tasks[0]?.status).toBe('Awaiting approval')
  expect(saved.history[0]).toMatchObject({
    actor: 'Codex · ' + saved.tasks[0]!.assignment!.reviewerName, review: { kind: 'Review passed' },
  })
  expect(saved.history.find((row) => row.review?.kind === 'Submitted')?.review?.reportIds)
    .toEqual([evidence.eventId])
  const page = db.activityPage(game)
  expect(page.records[0]?.event).toMatchObject({ ...ids, employeeId: reviewer, eventId: passed.eventId })

  await service.close()
  const reopened = new ProjectDatabase(file)
  try {
    expect(reopened.tasks(game, { type: 'read' })).toEqual({ ok: true, snapshot: saved })
    expect(reopened.activityPage(game)).toEqual(page)
  } finally {
    reopened.close()
  }
}, 30000)

it('links verified owner evidence through the CLI once, including after a lost receipt', async () => {
  const { run, ids, request, game, db, file, tasks, within } = await library()
  const root = join(dirname(file), 'Pines')
  mkdirSync(join(root, 'Assets'), { recursive: true })
  const descriptor = join(root, 'Pines.uproject')
  writeFileSync(descriptor, JSON.stringify({ FileVersion: 3 }))
  db.update({ ...db.get(game), kind: 'import', root, descriptor })
  const path = 'Assets/Frame.blend'
  writeFileSync(join(root, path), 'test')
  const session = run('start', request(run('context', ids).revision, 'Check frame.'))
  const work = within(session.sessionId)
  const checked = run('checklist', { ...work(session, 'Verified.'), criteria: [1] })
  const receipt = run('evidence', { ...work(checked, 'Frame.'), files: [path, 'Assets/missing.fbx'] })
  const submit = { ...work(receipt, 'Prepared frame.'), reportIds: [receipt.eventId] }
  const version = tasks().version
  const result = run('submit', submit)
  expect(result.status).toBe('Internal review')
  expect(run('submit', submit)).toEqual(result)
  expect(db.gameBuild(game, { type: 'read' })).toMatchObject({
    ok: true, build: { version: version + 1, links: [{ featureId: tasks().tasks[0]!.featureId, path }] },
  })
}, 30000)

it('releases an interrupted session only after confirming the latest event', async () => {
  const { run, ids, request, within, session } = await library()
  const started = run('start', request(run('context', ids).revision, 'Inspecting shadows.'))
  const work = within(started.sessionId)
  const interrupted = run('interrupt', work(started, 'Lost contact with the worker.'))
  const paused = session(started.sessionId)
  expect(paused.session).toMatchObject({ state: 'Interrupted' })
  const release = {
    ...work(interrupted, 'Confirmed the worker has stopped.'),
    decision: 'release', lastEventId: interrupted.eventId,
  }
  run('reconcile', { ...release, revision: started.revision }, false)
  run('reconcile', { ...release, lastEventId: started.eventId }, false)
  expect(session(started.sessionId)).toEqual(paused)
  const reconciled = run('reconcile', release)
  expect(run('reconcile', release)).toEqual(reconciled)
  const closed = session(started.sessionId)
  expect(closed.session).toMatchObject({ state: 'Cancelled' })
  expect(closed.events).toHaveLength(3)
  expect(closed.events).toContainEqual(expect.objectContaining({ eventId: interrupted.eventId }))
}, 30000)
