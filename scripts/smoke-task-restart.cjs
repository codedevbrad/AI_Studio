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
        const snapshot = join(profile, 'expected.json')
        if (step === 'seed') {
          assert.equal(library.projects.length, 0)
          const created = await call('projects', {
            type: 'create',
            name: 'Winter field',
            kind: 'plan',
            description: '',
          })
          const state = await seed(call, created.library.activeId)
          writeFileSync(snapshot, JSON.stringify(state), { flag: 'wx' })
        } else {
          const expected = JSON.parse(readFileSync(snapshot, 'utf8'))
          assert.equal(library.activeId, expected.projectId)
          const { snapshot: current } = await call('tasks', library.activeId, { type: 'read' })
          assert.deepEqual(current, expected)
          await until('!!document.querySelector(\'.game-pages a[href$="/tasks"]\')')
          await evaluate('document.querySelector(\'.game-pages a[href$="/tasks"]\').click()')
          await until('!!document.querySelector("[data-tasks-view=board]")')
          await evaluate('document.querySelector("[data-tasks-view=board]").click()')
          await until('document.querySelectorAll("[data-task-card]").length===3')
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
  const entries = ['Palette', 'Mood board', 'Lighting'].map((title) => ({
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
  const [first, second, third] = snapshot.tasks
  const change = async (data) => {
    snapshot = (await call('tasks', game, { id: first.id, version: snapshot.version, ...data }))
      .snapshot
  }
  const assign = async (index) => {
    const owner = team.members[index]
    await change({
      type: 'assign',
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
  return snapshot
}
