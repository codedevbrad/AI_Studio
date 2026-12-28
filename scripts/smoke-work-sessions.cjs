const assert = require('node:assert/strict')
const { execFileSync } = require('node:child_process')
const { randomUUID } = require('node:crypto')
const { lstatSync, readFileSync, realpathSync } = require('node:fs')
const { tmpdir } = require('node:os')
const { basename, dirname, join } = require('node:path')

// The smoke app stores studio.sqlite directly in its disposable profile.
// Use the real CLI transaction through a separate Node process so the desktop
// and the reporter cannot share a connection or any in-memory task state.
function fixture(profile) {
  const home = realpathSync.native(profile)
  assert.equal(dirname(home), realpathSync.native(tmpdir()))
  assert.match(basename(home), /^studio-check-[a-zA-Z0-9]{6}$/)
  const file = join(home, 'studio.sqlite')
  assert.ok(lstatSync(file).isFile())
  assert.equal(realpathSync.native(file), file)
  return file
}

async function childCommand() {
  const file = fixture(process.argv[2])
  const { studioCommand } = await import('../src/main/studio/command.ts')
  const { DatabaseSync } = require('node:sqlite')
  const db = new DatabaseSync(file, { timeout: 3000, enableForeignKeyConstraints: true })
  try {
    const { name, body } = JSON.parse(readFileSync(0, 'utf8'))
    const result = studioCommand(db, name, body)
    process.stdout.write(JSON.stringify({ ...result, committedAtNs: process.hrtime.bigint().toString() }))
  } finally {
    db.close()
  }
}

if (require.main === module) {
  childCommand().catch(error => {
    console.error(error)
    process.exitCode = 1
  })
}

function reporter(profile) {
  return (name, body) => JSON.parse(execFileSync(
    process.env.npm_node_execpath || 'node',
    ['--disable-warning=MODULE_TYPELESS_PACKAGE_JSON', require.resolve('./smoke-work-sessions.cjs'), profile],
    {
      windowsHide: true, encoding: 'utf8', input: JSON.stringify({ name, body }), timeout: 15000,
      env: {
        SystemRoot: process.env.SystemRoot, TEMP: tmpdir(), TMP: tmpdir(), TMPDIR: tmpdir(),
        APPDATA: profile, LOCALAPPDATA: profile, USERPROFILE: profile, HOME: profile,
      },
    },
  ))
}

module.exports = async function workSessions({
  game, profile, task, employeeId, reviewerId, action, call, evaluate, until, show, click, page, snapshot,
}) {
  const file = fixture(profile)
  assert.equal(realpathSync.native((await action('refresh')).databaseFile), file)
  const command = reporter(profile)
  const scope = { projectId: game, taskId: task.id }
  const list = { type: 'list', taskId: task.id }
  for (const query of [{ type: 'approve' }, { ...list, taskId: '../' }, { ...list, offset: -1 }]) {
    assert.equal((await call('workSessions', query)).ok, false)
  }
  assert.deepEqual((await call('workSessions', list)).sessions, [])

  const path = 'Documentation/Palette.md'
  let receipt = command('context', scope)
  const send = (name, summary, options = {}, actor = employeeId) => {
    receipt = command(name, {
      ...scope, employeeId: actor, revision: receipt.revision, summary, requestId: randomUUID(),
      ...(name === 'start' ? {} : { sessionId: receipt.sessionId }), ...options,
    })
    return receipt
  }
  const live = require('./smoke-live-work.cjs')({ evaluate, click, show, until, snapshot, task, reviewerId })
  const operations = require('./smoke-operations.cjs')({
    game, task, action, employeeId, call, evaluate, until, show, click, page, snapshot,
  })
  const previous = await operations.recovery(send, path)
  receipt = command('context', scope)
  const owner = send('start', 'Comparing lighting.', { execution: 'delegated', outputs: [path] })
  send('progress', 'Checked dawn.', { progress: 45 })
  const active = await call('workSessions', list)
  assert.equal(active.sessions.length, 2)
  assert.equal(active.sessions[0].progress, 45)
  assert.equal(active.sessions[0].employeeId, employeeId)
  assert.equal(active.sessions[0].execution, 'delegated')
  assert.equal(active.sessions[0].ended, null)
  await require('./smoke-settings.cjs').active({
    game, call, click, show, evaluate, until, snapshot,
  })
  await operations.active(owner.sessionId, previous, send, live.rendered)
  const flow = await live.taskFlow(send, owner, path)
  const { evidence, review } = flow
  live.verify()

  const detail = { type: 'detail', sessionId: owner.sessionId }
  assert.equal((await call('workSessions', detail, randomUUID())).ok, false)
  const history = await call('workSessions', detail)
  assert.equal(history.ok, true, history.error)
  assert.equal(history.session.role, 'Owner')
  assert.deepEqual(history.events.find(row => row.eventId === evidence.eventId).files, [path])
  const attempts = (await call('workSessions', list)).sessions
  assert.equal(attempts.length, 5)
  assert.equal(attempts.find(row => row.role === 'Reviewer').employeeId, reviewerId)

  await page('tasks')
  await show('[data-tasks-view="list"]')
  await click('[data-tasks-view="list"]')
  const opener = '[data-open-task="' + task.id + '"]'
  await show(opener)
  await click(opener)
  const panel = '[data-work-task="' + task.id + '"]'
  const attempt = panel + ' [data-work-attempt="' + owner.sessionId + '"]'
  const record = panel + ' [data-work-report="' + evidence.eventId + '"]'
  const element = selector => 'document.querySelector(' + JSON.stringify(selector) + ')'
  await show(panel + ' [data-work-attempt="' + review.sessionId + '"]')
  await show(attempt)
  if (!(await evaluate(element(attempt) + '.getAttribute("aria-expanded")==="true"'))) {
    await click(attempt)
  }
  await until(element(record) + '?.textContent.includes(' + JSON.stringify(path) + ')')
  await show('[data-review-kind="Review passed"]')
  await evaluate(element(record) + '.scrollIntoView({block:"center"})')
  await snapshot('task-work-sessions')
  const saved = (await call('tasks')).snapshot.tasks.find(row => row.id === task.id)
  assert.equal(saved.status, 'Awaiting approval')
  assert.equal(saved.criteria[0].done, true)
  await operations.closed(owner, flow, path)
  console.log('Task work sessions passed across independent clients, owner evidence and reviewer handoff.')
}

module.exports.reporter = reporter
