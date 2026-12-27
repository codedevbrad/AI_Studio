const assert = require('node:assert/strict')
const { Buffer } = require('node:buffer')
const { randomUUID } = require('node:crypto')
const { once } = require('node:events')
const {
  appendFileSync,
  lstatSync,
  mkdirSync,
  readFileSync,
  realpathSync,
  writeFileSync,
} = require('node:fs')
const { join } = require('node:path')
const { performance } = require('node:perf_hooks')
const { setTimeout: wait } = require('node:timers/promises')
const { app, dialog } = require('electron')
const { populate } = require('./smoke-task-scale.cjs')

const names = ['Northwatch', 'Glass Harbour', 'Verdant Isles']
const json = JSON.stringify
const lines = (rows) => Buffer.from(rows.map((row) => json(row)).join('\n') + '\n')
const selector = (attribute, value) => '[data-' + attribute + '="' + value + '"]'
const desk = (row) =>
  '[data-seat="0"][data-origin="report"]' +
  selector('occupant', row.employeeId) +
  selector('mode', row.payload.mode) +
  selector('event-id', row.eventId)

function event(game, type, summary, extra = {}, fields = {}) {
  return {
    schemaVersion: 1,
    projectId: game.id,
    eventId: randomUUID(),
    source: 'codex',
    timestamp: new Date().toISOString(),
    type,
    payload: { summary, ...extra },
    ...fields,
  }
}

function progress(game, worker, mode, index) {
  return event(
    game,
    'work.progress',
    'Building section ' + index,
    { mode, progress: index % 100 },
    { employeeId: worker.employeeId, sessionId: 'session-' + worker.employeeId },
  )
}

// Split inside a multibyte character. The first launch consumes every complete
// line. The second must read this report once when its final bytes arrive.
function fragments(row) {
  const bytes = lines([row])
  const split = bytes.indexOf('é') + 1
  assert.ok(split > 0)
  return [bytes.subarray(0, split), bytes.subarray(split)]
}

async function until(description, ready, timeout = 15000) {
  const deadline = performance.now() + timeout
  do {
    if (await ready()) return
    await wait(50)
  } while (performance.now() < deadline)
  throw new Error('Timed out checking ' + description)
}

async function createGames(parent, projects) {
  mkdirSync(parent)
  const open = dialog.showOpenDialog
  try {
    dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [parent] })
    assert.equal((await projects('pickRoot')).gamesRoot, parent)
  } finally {
    dialog.showOpenDialog = open
  }
  let library
  for (const name of [...names].reverse()) {
    library = await projects('create', { name, kind: 'workspace', description: '' })
    const game = library.projects.find((p) => p.id === library.activeId)
    assert.equal(game.root, join(parent, name))
    assert.equal(game.gitIssue, null)
  }
  return library
}

module.exports = async function run({ stage, profile, window }) {
  const evaluate = (expression) => window.webContents.executeJavaScript(expression)
  const raw = (method, ...args) => evaluate('window.studio.' + method + '(...' + json(args) + ')')
  const call = async (...args) => {
    const result = await raw(...args)
    assert.equal(result.ok, true, result.error)
    return result
  }
  const projects = async (type, fields = {}) =>
    (await call('projects', { type, ...fields })).library
  const query = (s) => 'document.querySelector(' + json(s) + ')'
  const shown = (s) => until(s, () => evaluate('!!' + query(s)))
  const click = async (s) => {
    await shown(s)
    await evaluate(query(s) + '.click()')
  }
  const snapshot = join(profile, 'expected.json')
  const parent = join(profile, 'Games')
  assert.equal(app.getName(), 'AI Studio Smoke')
  assert.equal(realpathSync.native(app.getPath('userData')), profile)
  let library = await projects('refresh')
  assert.equal(realpathSync.native(library.databaseFile), join(profile, 'studio.sqlite'))
  if (stage === 'seed') {
    assert.equal(library.projects.length, 0)
    library = await createGames(parent, projects)
  }
  assert.equal(library.projects.length, 3)
  const [game, other, last] = names.map((name) => library.projects.find((p) => p.name === name))
  assert.equal(library.activeId, game.id)
  const log = (project) => {
    const local = join(parent, project.name, '.ai-studio', 'local')
    assert.equal(project.root, join(parent, project.name))
    assert.equal(realpathSync.native(local), local)
    const path = join(local, 'activity.jsonl')
    const info = lstatSync(path, { throwIfNoEntry: false })
    assert.ok(!info || (info.isFile() && info.nlink === 1))
    return path
  }
  const path = log(game)
  const read = { type: 'read' }
  const invoke = (method, data = read) => call(method, game.id, data)
  const search = async (project, filters = {}) =>
    (await call('activitySearch', project.id, filters)).result
  const newest = async (project, row, count) => {
    await until(
      count + ' accepted in ' + project.name,
      async () => {
        const { page } = await call('activity', project.id)
        assert.deepEqual(page.diagnostics, [])
        return page.records[0]?.event.eventId === row.eventId
      },
      60000,
    )
    assert.equal((await search(project)).counts.all, count)
  }
  const { team } = await invoke('team')
  const people = team.members.slice().sort((a, b) => a.desk - b.desk)
  assert.equal(people.length, 16)
  assert.ok(people.every((p) => p.desk !== null && p.departmentId))
  assert.equal(people[0].desk, 0)
  assert.equal(team.departments.length, 8)
  assert.equal(new Set(people.map((p) => p.departmentId)).size, 8)
  if (stage === 'seed') {
    const request = (method, data) =>
      'window.studio.' + method + '(' + json(game.id) + ',' + json(data) + ')'
    await populate(invoke, request, evaluate)
    const loaded = once(window.webContents, 'did-finish-load')
    window.webContents.reload()
    await loaded
  }
  await shown(selector('game', game.id))
  await shown('[data-follow-select]')
  await shown('[data-seat="0"]' + selector('occupant', people[0].employeeId))
  await shown('.office canvas')
  if (await evaluate('!!document.querySelector(\'[aria-label="Play animation"]\')'))
    await click('[aria-label="Play animation"]')
  await shown('.office canvas[data-playing=true]')
  const { snapshot: tasks } = await invoke('tasks')
  assert.equal(tasks.tasks.length, 200)
  assert.equal((await invoke('gameBuild')).build.features.length, 50)
  const first = people[0]

  // A hidden Chromium window can throttle requestAnimationFrame to 1 Hz.
  // Observe the committed desk and read its actual Pixi pixels, independent
  // of the compositor clock. Only a visible desk with the final event ID
  // AND the corresponding painted badge can stop the timer.
  async function measure(rows) {
    const final = rows.at(-1)
    const target = desk(final)
    const colour = { typing: 0xc2ed82, modelling: 0x8ce7e4 }[final.payload.mode]
    assert.ok(colour)
    const rendered = `(() => {
      const seat = ${query(target)}
      const canvas = document.querySelector('.office canvas[data-playing=true]')
      if (!seat?.checkVisibility() || !canvas) return false
      const rect = seat.getBoundingClientRect()
      const frame = seat.closest('.loft-frame').getBoundingClientRect()
      if (!rect.width || rect.left >= frame.right || rect.right <= frame.left ||
          rect.top >= frame.bottom || rect.bottom <= frame.top) return false
      // Desk 0, interior of the 11 by 8 glyph drawn in two-pixel squares.
      const data = canvas.getContext('2d').getImageData(144,509,22,16).data
      let matches = 0
      for(let i=0; i<data.length; i+=4) {
        if ((data[i]*65536 + data[i+1]*256 + data[i+2]) === ${colour}) matches++
      }
      return matches >= 48
    })()`
    assert.equal(await evaluate(rendered), false)
    const bytes = lines(rows)
    const frame = `new Promise((resolve, reject) => {
      const timeout = setTimeout(() => {
        observer.disconnect()
        reject(new Error('Desk update timed out'))
      },15000)
      function check() {
        if (!${rendered}) return
        clearTimeout(timeout)
        observer.disconnect()
        resolve(true)
      }
      const observer = new MutationObserver(check)
      observer.observe(document.querySelector('.loft-frame'),{subtree:true,attributes:true,childList:true})
      check()
    })`
    const start = performance.now()
    appendFileSync(path, bytes)
    await evaluate(frame)
    const elapsed = performance.now() - start
    console.log(
      rows.length +
        ' report(s), ' +
        bytes.length +
        ' bytes, append to confirmed desk pixels ' +
        elapsed.toFixed(2) +
        ' ms (target < 1000 ms)',
    )
    return elapsed
  }

  async function moving() {
    // Seat 0 worker region on the native Pixi canvas, clear of rain and steam.
    const pixels = () =>
      evaluate(`document.querySelector('.office canvas').getContext('2d')
      .getImageData(118,520,76,138).data.reduce((hash,v)=>Math.imul(hash ^ v,16777619),0)`)
    const before = await pixels()
    await until('seat 0 worker motion', async () => (await pixels()) !== before)
  }

  if (stage === 'seed') {
    const baseline = Array.from({ length: 10000 }, (_, i) =>
      event(
        game,
        'test.passed',
        'Fixture asset check ' + i,
        {},
        { taskId: tasks.tasks[i % 200].id },
      ),
    )
    appendFileSync(path, lines(baseline))
    await newest(game, baseline.at(-1), 10000)
    assert.equal((await search(game)).options.tasks.length, 200)
    const one = progress(game, first, 'typing', 1)
    const single = await measure([one])
    await moving()
    const modes = ['typing', 'modelling', 'testing', 'waiting']
    const batch = Array.from({ length: 500 }, (_, i) => {
      const index = (i + 13) % 16 // the 500th report belongs to desk zero
      return progress(game, people[index], i === 499 ? 'modelling' : modes[index % 4], i)
    })
    const burst = await measure(batch)
    await newest(game, batch.at(-1), 10501)
    const { signals } = await call('activitySignals', game.id)
    assert.equal(signals.length, 16)
    const final = batch.slice(-16)
    assert.equal(new Set(final.map((r) => r.sessionId)).size, 16)
    for (const row of final) {
      const signal = signals.find((s) => s.eventId === row.eventId)
      assert.equal(signal?.employeeId, row.employeeId)
      assert.equal(signal.sessionId, row.sessionId)
      assert.equal(signal.mode, row.payload.mode)
    }
    const follow = async (member) => {
      const id = member?.employeeId ?? ''
      await evaluate(`(() => {
        const select = document.querySelector('[data-follow-select]')
        select.value = ${json(id)}
        select.dispatchEvent(new Event('change', { bubbles: true }))
      })()`)
      await until('following selected employee', () =>
        evaluate(query('[data-follow-select]') + '.value===' + json(id)),
      )
      if (member) {
        const signal = signals.find((s) => s.employeeId === id)
        await shown(selector('seat', member.desk) + selector('event-id', signal.eventId))
      }
    }
    assert.ok(people.at(-1).desk >= 12)
    await follow(people.at(-1))
    await follow(first)
    await follow(null)
    await click('[aria-label="Reset view"]')
    const task = tasks.tasks.find(
      (t) => t.status === 'In progress' && t.assignment.ownerId === people[2].employeeId,
    )
    assert.ok(task)
    const delivery = event(
      game,
      'delivery.reported',
      'Lighting pass ready',
      {},
      { taskId: task.id, employeeId: task.assignment.ownerId },
    )
    const blocked = event(
      game,
      'work.blocked',
      'Awaiting a map decision',
      {},
      { employeeId: people[1].employeeId },
    )
    const pending = event(game, 'test.passed', 'Café light test')
    const attention = [blocked, event(game, 'test.failed', 'Missing doorway collision'), delivery]
    appendFileSync(path, Buffer.concat([lines([baseline[0], ...attention]), fragments(pending)[0]]))
    await newest(game, delivery, 10504)
    await shown(
      selector('seat', people[1].desk) +
        selector('event-id', blocked.eventId) +
        '[data-mode="attention"]',
    )
    // Reports alone cannot satisfy the task's acceptance or submission policy.
    const linked = (await search(game, { eventId: delivery.eventId })).records[0]
    assert.equal(linked.event.taskId, task.id)
    assert.equal(linked.event.employeeId, task.assignment.ownerId)
    const { title, description, category, priority, dueDate, effortMinutes, tokenEstimate } = task
    const checked = await invoke('tasks', {
      type: 'save',
      id: task.id,
      featureId: task.featureId,
      version: tasks.version,
      reason: 'Checked the saved delivery link against its assignment.',
      value: {
        title,
        description,
        category,
        priority,
        dueDate,
        effortMinutes,
        tokenEstimate,
        subtasks: [{ text: 'Resolve the exact report from game history', done: true }],
        criteria: [{ text: 'Task and credited employee match this assignment', done: true }],
      },
    })
    assert.equal(checked.snapshot.tasks.find((t) => t.id === task.id).status, 'In progress')
    const submit = await invoke('tasks', {
      type: 'transition',
      id: task.id,
      version: checked.snapshot.version,
      to: 'Internal review',
      reason: 'Inspect the lighting pass.',
      reportIds: [delivery.eventId],
    })
    assert.equal(submit.snapshot.tasks.find((t) => t.id === task.id).status, 'Internal review')
    writeFileSync(
      snapshot,
      json({
        single,
        burst,
        attention,
        pending,
        earliest: baseline[0].eventId,
        taskId: task.id,
      }),
      { flag: 'wx' },
    )
    console.log(
      'Scale seed passed with 16 staff, 8 departments, 50 features, 200 tasks and 16 active sessions.',
    )
    return
  }

  const { attention, pending, earliest, taskId } = JSON.parse(readFileSync(snapshot, 'utf8'))
  const delivery = attention.at(-1)
  await newest(game, delivery, 10504)
  const resumed = progress(game, first, 'typing', 2)
  appendFileSync(path, Buffer.concat([fragments(pending)[1], lines([delivery, resumed])]))
  await newest(game, resumed, 10506)
  await shown(desk(resumed))
  await moving()
  assert.deepEqual((await search(game, { eventId: pending.eventId })).records[0].event, pending)
  assert.equal((await search(game, { eventId: earliest })).records.length, 1)
  const review = tasks.history.find((h) => h.taskId === taskId && h.review?.kind === 'Submitted')
  assert.deepEqual(review.review.reportIds, [delivery.eventId])
  const alerts = await search(game, { group: 'attention' })
  assert.deepEqual(
    alerts.records.map((r) => r.event),
    attention.slice().reverse(),
  )
  await click('.game-pages a[href$="/activity"]')
  await click('[data-activity-group="attention"]')
  await until('three attention items', () =>
    evaluate(
      'document.querySelector(".activity-timeline")?.ariaBusy==="false" && document.querySelectorAll("[data-timeline-event]").length===3',
    ),
  )
  await click(selector('timeline-event', delivery.eventId))
  await click('[data-report-task]')
  await shown(selector('task-row', taskId) + ' [data-task-status="Internal review"]')
  await click('[data-review-kind="Submitted"] ' + selector('delivery-report', delivery.eventId))
  await shown(selector('activity-details', delivery.eventId) + ' [data-report-feature]')
  await click('[data-activity-close]')
  await click('.game-pages a[href$="/studio"]')
  await shown(desk(resumed))

  async function select(project) {
    await click('.game-identity')
    await shown('.game-picker[open]')
    await evaluate(
      'Array.from(document.querySelectorAll("button.game-option")).find(b=>' +
        'b.innerText.trim()===' +
        json(project.name) +
        ').click()',
    )
    await shown(selector('game', project.id) + ' [data-follow-select]')
  }
  // Identical employee and event IDs in different games must remain isolated.
  const second = { ...progress(other, first, 'testing', 3), eventId: resumed.eventId }
  appendFileSync(log(other), lines([second]))
  await select(other)
  await newest(other, second, 1)
  await shown(desk(second))
  assert.equal((await raw('activitySearch', game.id, {})).ok, false)
  assert.equal((await raw('activitySignals', game.id)).ok, false)
  const missed = event(game, 'test.passed', 'Checked while away')
  appendFileSync(path, lines([missed]))
  await select(last)
  assert.equal((await search(last)).counts.all, 0)
  assert.deepEqual((await call('activitySignals', last.id)).signals, [])
  const quiet = event(last, 'test.passed', 'Independent check')
  appendFileSync(log(last), lines([quiet]))
  await newest(last, quiet, 1)
  assert.equal(await evaluate('!!document.querySelector("[data-seat][data-origin=report]")'), false)
  await select(game)
  await newest(game, missed, 10507)
  await shown(desk(resumed))
  assert.equal((await search(game)).counts.attention, 3)
  console.log(
    'Restart passed with UTF-8 recovery, deduplication, task review links, animation and three isolated games.',
  )
}
