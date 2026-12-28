const assert = require('node:assert/strict')
const { mkdtempSync, rmSync, readFileSync, writeFileSync, realpathSync } = require('node:fs')
const { tmpdir } = require('node:os')
const { join, dirname, basename } = require('node:path')
const { setTimeout: wait } = require('node:timers/promises')

// Two independent Electron processes open the same newly created test library.
// The launcher owns the directory and removes only the profile it created.
if (!process.versions.electron) {
  const { spawnSync } = require('node:child_process')
  const profile = mkdtempSync(join(tmpdir(), 'studio-restart-'))
  try {
    for (const step of ['seed', 'verify']) {
      const child = spawnSync(require('electron'), [process.argv[1], step, profile], {
        stdio: 'inherit',
        windowsHide: true,
        timeout: 60000,
      })
      if (child.error) throw child.error
      assert.equal(child.status, 0, 'Electron failed during ' + step)
      if (step === 'seed') {
        const { DatabaseSync } = require('node:sqlite')
        const tasks = JSON.parse(readFileSync(join(profile, 'tasks.json'), 'utf8'))
        const db = new DatabaseSync(join(profile, 'studio.sqlite'))
        try {
          const fixture = require('./legacy-history-fixture.cjs')(db, tasks)
          writeFileSync(join(profile, 'expected.json'), JSON.stringify(fixture), { flag: 'wx' })
        } finally {
          db.close()
        }
      }
    }
    console.log(
      'Task restart passed: two independent Electron launches, exact audit history, approvals and saved column order',
    )
  } finally {
    rmSync(profile, { recursive: true, force: true, maxRetries: 5 })
  }
} else {
  const { app } = require('electron')
  const [step, path] = process.argv.slice(2)
  assert.ok(['verify', 'seed'].includes(step))
  const profile = realpathSync.native(path)
  assert.equal(dirname(profile), realpathSync.native(tmpdir()))
  assert.match(basename(profile), /^studio-restart-[a-zA-Z0-9]{6}$/)
  app.setName('AI Studio Smoke')
  app.setPath('userData', profile)
  app.disableHardwareAcceleration()
  app.commandLine.appendSwitch('studio-smoke')
  app.once('browser-window-created', (_event, window) => {
    window.webContents.setBackgroundThrottling(false)
    window.webContents.once('did-finish-load', async () => {
      try {
        const evaluate = (source) => window.webContents.executeJavaScript(source)
        const until = async (expression) => {
          for (let i = 0; i < 100; i++) {
            if (await evaluate(expression)) return
            await wait(50)
          }
          throw new Error('Timed out checking ' + expression)
        }
        const call = async (method, ...args) => {
          const result = await evaluate(
            'window.studio.' + method + '(...' + JSON.stringify(args) + ')',
          )
          assert.equal(result.ok, true, result.error)
          return result
        }
        const { library } = await call('projects', { type: 'refresh' })
        assert.equal(realpathSync.native(library.databaseFile), join(profile, 'studio.sqlite'))
        if (step === 'seed') {
          assert.equal(library.projects.length, 0)
          const created = await call('projects', {
            type: 'create',
            name: 'Winter field',
            kind: 'plan',
            description: '',
          })
          const state = await seed(call, created.library.activeId)
          writeFileSync(join(profile, 'tasks.json'), JSON.stringify(state), { flag: 'wx' })
        } else {
          const { expected, delivered, interrupted, evidence, reviewId, result, report } =
            JSON.parse(readFileSync(join(profile, 'expected.json'), 'utf8'))
          assert.equal(library.activeId, expected.projectId)
          const { snapshot: current } = await call('tasks', library.activeId, { type: 'read' })
          assert.deepEqual(current, expected)
          await until('!!document.querySelector(\'.game-pages a[href$="/tasks"]\')')
          await evaluate('document.querySelector(\'.game-pages a[href$="/tasks"]\').click()')
          await until('!!document.querySelector("[data-tasks-view=board]")')
          await evaluate('document.querySelector("[data-tasks-view=board]").click()')
          await until('document.querySelectorAll("[data-task-card]").length===4')
          const order = await evaluate(
            'Array.from(document.querySelectorAll("[data-task-lane=Planning] [data-task-card]"), e=>e.dataset.taskCard)',
          )
          assert.deepEqual(order, [current.tasks[2].id, current.tasks[1].id])
          await evaluate(
            'document.querySelector("[data-task-lane=Completed] [data-open-task]").click()',
          )
          await until('!!document.querySelector("[data-review-kind=Approved]")')
          assert.deepEqual(
            await evaluate(
              'Array.from(document.querySelectorAll("[data-review-kind]"),e=>e.dataset.reviewKind)',
            ),
            ['Approved', 'Review passed', 'Submitted', 'Changes requested', 'Submitted'],
          )
          const find = (sel) => 'document.querySelector(' + JSON.stringify(sel) + ')'
          async function click(sel) {
            await until('!!' + find(sel))
            await evaluate(find(sel) + '.click()')
          }
          const game = library.activeId
          const read = { type: 'read' }
          const { snapshot: history } = await call('runs', game, read)
          assert.deepEqual(
            history.runs.map((run) => [run.id, run.state]),
            [[interrupted, 'interrupted'], [delivered, 'delivered']],
          )
          const [stopped, finished] = history.runs
          assert.equal(stopped.events.filter((e) => e.state === 'interrupted').length, 1)
          assert.deepEqual(finished.delivery, evidence)
          assert.ok(!Object.hasOwn(finished, 'brief'))
          const live = await call('liveReview', game, read)
          assert.deepEqual(live.runs.map((run) => [run.id, run.result]), [[reviewId, result]])
          const { runs } = await call('runTimeline', game)
          assert.deepEqual(runs.map((r) => r.id).sort(), [delivered, interrupted, reviewId].sort())
          const { page } = await call('activity', game)
          assert.deepEqual(page.records.map((record) => record.event), [report])
          await until('!!' + find('[data-delivery-report="' + report.eventId + '"]'))

          const link = '[data-review-rehearsal="' + delivered + '"]'
          const row = '[data-state=delivered][data-run-id="' + delivered + '"]'
          await click(link)
          await until('!!' + find(row + ' [data-run-delivery][data-partial=false]'))
          await click(row + ' [data-run-task]')
          await click(link)
          const review = '[data-live-state=completed][data-live-id="' + reviewId + '"]'
          await click(review + ' [data-live-toggle]')
          const response = find(review + ' [data-live-result]')
          await until('!!' + response)
          assert.equal(await evaluate(response + '.textContent'), result)
          assert.equal(await evaluate(response + '.childElementCount'), 0)
          await click(review + ' [data-live-task]')
          await click(link)
          const old = '[data-state=interrupted][data-run-id="' + interrupted + '"]'
          await click(old + ' [data-run-toggle]')
          const controls = '[data-run-reconcile], [data-run-cancel], [data-run-advance], [data-live-stop]'
          assert.equal(await evaluate('!!' + find(controls)), false)
          await click(old + ' [data-run-task]')
          await click('[data-task-brief="' + stopped.taskId + '"] [data-brief-toggle]')
          await until('!!' + find('[data-brief-copy]:enabled'))
          assert.equal(await evaluate('!!' + find('[data-propose-run], [data-live-prepare]')), false)
          await click('.game-pages a[href$="/studio"]')
          const seat = '[data-seat][data-occupant="' + stopped.employeeId + '"][data-origin]'
          await until('!!' + find(seat))
          assert.doesNotMatch(await evaluate(find(seat) + '.dataset.origin'), /^(simulation|live)$/)
          assert.deepEqual((await call('runs', game, read)).snapshot, history)
          assert.deepEqual((await call('liveReview', game, read)).runs, live.runs)
          assert.deepEqual((await call('tasks', game, read)).snapshot, expected)
          console.log('Historical reports and attempts survived restart. Manual brief available.')
        }
        window.close()
      } catch (error) {
        console.error(error)
        app.exit(1)
      }
    })
  })
  require('../out/main/index.js')
}

async function seed(call, game) {
  const read = { type: 'read' }
  const { build } = await call('gameBuild', game, read)
  const { team } = await call('team', game, read)
  const { snapshot: skills } = await call('skills', game, read)
  const entries = ['Palette', 'Mood board', 'Lighting', 'Audio'].map((title) => ({
    title,
    description: 'Compare the day and night references.',
    priority: 'Medium',
    category: 'Art & Assets',
    dueDate: null,
    effortMinutes: null,
    tokenEstimate: null,
    subtasks: [],
    criteria: [],
  }))
  let { snapshot } = await call('tasks', game, {
    type: 'plan',
    featureId: build.features[0].id,
    version: build.version,
    entries,
  })
  const [first, second, third, fourth] = snapshot.tasks
  const change = async (data) => {
    snapshot = (await call('tasks', game, { id: first.id, version: snapshot.version, ...data }))
      .snapshot
  }
  const assign = async (index, id = first.id) => {
    const owner = team.members[index]
    await change({
      type: 'assign',
      id,
      teamRevision: team.revision,
      skillRevision: skills.revision,
      reason: 'Select a fresh pair for the review.',
      value: {
        ownerId: owner.employeeId,
        reviewerId: team.members[index + 1].employeeId,
        departmentId: owner.departmentId,
        skillIds: [],
        instructions: '',
      },
    })
  }
  const step = (to, reason) => change({ type: 'transition', to, reason })
  await assign(0)
  await step('In progress', 'Start first pass.')
  await step('Internal review', 'Compared daylight colours.')
  await step('In progress', 'Include night lighting.')
  await step('Assigned', 'Hand off to a new owner.')
  await assign(2)
  await step('In progress', 'Start revision.')
  await step('Internal review', 'Compared day and night lighting.')
  // Completion releases the assignment. Retain the identity at submission for the fixture.
  const submitted = snapshot.tasks[0]
  await step('Awaiting approval', 'Both lighting checks passed.')
  const { dialog } = require('electron')
  const original = dialog.showMessageBox
  try {
    dialog.showMessageBox = async () => ({ response: 1 })
    await step('Completed', 'Accept revised palette.')
  } finally {
    dialog.showMessageBox = original
  }
  await change({
    type: 'move',
    id: third.id,
    to: 'Planning',
    beforeId: second.id,
    reason: 'Lighting first.',
  })
  await assign(0, fourth.id)
  return { expected: snapshot, submitted }
}
