import { spawnSync } from 'node:child_process'
import { randomUUID } from 'node:crypto'
import { mkdtempSync, rmSync } from 'node:fs'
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
  function run(command: string, body: object | string = '', ok = true) {
    const child = spawnSync(process.execPath, [resolve('scripts/studio.mjs'), command], {
      input: typeof body === 'string' ? body : JSON.stringify(body),
      encoding: 'utf8',
      timeout: 10000,
      windowsHide: true,
      env: {
        SystemRoot: process.env.SystemRoot,
        APPDATA: temp, LOCALAPPDATA: temp, USERPROFILE: temp, HOME: temp,
        TEMP: temp, TMP: temp, XDG_CONFIG_HOME: temp,
      },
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
  return { ...app, run, ids, file, request }
}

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
  const { run, ids, db, game, tasks, request, reviewer, owner } = await library()
  const first = request(run('context', ids).revision, 'Started checking the palette.')
  run('start', { ...first, employeeId: reviewer }, false)
  const started = run('start', first)
  expect(started).toMatchObject({
    status: 'In progress', eventId: expect.any(String), employeeId: owner, taskId: ids.taskId,
  })
  const snapshot = tasks()
  expect(snapshot.tasks[0]?.status).toBe('In progress')
  expect(snapshot.history[0]?.actor).toBe('Codex · ' + snapshot.tasks[0]!.assignment!.ownerName)
  const page = db.activityPage(game)
  expect(page.records.filter(({ event }) => event.eventId === started.eventId)).toHaveLength(1)
  expect(page.records[0]?.event).toMatchObject({ ...ids, employeeId: owner, eventId: started.eventId })

  expect(run('start', first)).toMatchObject({ eventId: started.eventId, revision: started.revision })
  run('start', { ...first, summary: 'Conflicting reuse of the same identifier.' }, false)
  run('start', { ...first, employeeId: reviewer }, false)
  run('progress', request(first.revision, 'This client still has the old revision.'), false)
  run('progress', request(started.revision, 'Wrong employee.', reviewer), false)
  expect(tasks()).toEqual(snapshot)
  expect(db.activityPage(game)).toEqual(page)
}, 30000)

it('keeps evidence and reviewer credit across reopening and leaves technical approval to the user', async () => {
  const { run, ids, request, reviewer, game, db, service, file, tasks } = await library()
  const started = run('start', request(run('context', ids).revision, 'Comparing lighting.'))
  const progress = run('progress', {
    ...request(started.revision, 'Compared daylight against dusk.'), mode: 'typing',
  })
  const checked = run('checklist', {
    ...request(progress.revision, 'The route remained readable.'), criteria: [1],
  })
  expect(tasks().tasks[0]?.criteria[0]?.done).toBe(true)
  const evidence = run('evidence', {
    ...request(checked.revision, 'Recorded the palette comparison.'), files: ['Documentation/example.md'],
  })
  const submitted = run('submit', {
    ...request(evidence.revision, 'Ready to review.'), reportIds: [evidence.eventId],
  })
  expect(submitted.status).toBe('Internal review')
  run('review', { ...request(submitted.revision, 'Self review.'), decision: 'pass' }, false)
  const passed = run('review', {
    ...request(submitted.revision, 'Colour contrast is sufficient.', reviewer), decision: 'pass',
  })
  expect(passed.status).toBe('Awaiting approval')
  run('approve', request(passed.revision, 'Attempted technical approval.', reviewer), false)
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
