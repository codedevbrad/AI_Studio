const assert = require('node:assert/strict')
const { once } = require('node:events')
const { realpathSync } = require('node:fs')
const { tmpdir } = require('node:os')
const { basename, dirname, join } = require('node:path')
const { app } = require('electron')
const { assertDefaults } = require('./smoke-milestones.cjs')

const stages = ['Backlog', 'Planning', 'Assigned', 'In progress']
const work = [
  'Collect references',
  'Define acceptance checks',
  'Build a first pass',
  'Test in a level',
]
const priorities = ['Low', 'Medium', 'High', 'Critical']

function draft(feature, index, step) {
  return {
    type: 'save',
    id: null,
    featureId: feature.id,
    reason: '',
    value: {
      title: work[step] + ' · ' + feature.title,
      category: feature.category,
      description: step ? feature.description : '',
      priority: priorities[(index + step) % priorities.length],
      effortMinutes: step ? step * 15 : null,
      tokenEstimate: null,
      dueDate: null,
      subtasks: [],
      criteria: [],
    },
  }
}

// Use only the normal bridge, including SQLite transactions, assignment validation
// and version checks. Keep individual snapshot copies inside the renderer while seeding.
async function populate(invoke, request, evaluate) {
  let build = (await invoke('gameBuild')).build
  assertDefaults(build)
  // The first seven milestones provide 49 built-in cards. Add just one for Release.
  for (const milestone of build.milestones.slice(1)) {
    const key = milestone.templateKey === 'release' ? 'publish' : null
    build = (
      await invoke('gameBuild', {
        type: 'suggest',
        id: milestone.id,
        key,
        version: build.version,
      })
    ).build
  }
  assert.equal(build.features.length, 50)
  assert.equal(new Set(build.features.map((f) => f.milestoneId)).size, 8)
  assert.ok(build.milestones.every((m) => !m.approvedAt))
  const { team } = await invoke('team')
  assert.equal(team.members.length, 16)
  const skills = (await invoke('skills')).snapshot
  let version = build.version
  async function change(data) {
    const call = request('tasks', { reason: '', ...data, version })
    const result = await evaluate(
      call + '.then(r => r.ok ? {version:r.snapshot.version, id:r.snapshot.tasks.at(-1).id} : r)',
    )
    assert.equal(result.version, version + 1, result.error)
    version = result.version
    return result.id
  }
  for (const [index, feature] of build.features.entries()) {
    await change(draft(feature, index, 0))
    const plan = await change(draft(feature, index, 1))
    for (const step of [2, 3]) {
      const id = await change(draft(feature, index, step))
      const member = team.members[(index + step) % team.members.length]
      const reviewer = team.members[(index + step + 1) % team.members.length]
      await change({
        type: 'assign',
        id,
        teamRevision: team.revision,
        skillRevision: skills.revision,
        value: {
          ownerId: member.employeeId,
          departmentId: member.departmentId,
          reviewerId: reviewer.employeeId,
          skillIds: [],
          instructions: '',
        },
      })
      if (step === 3) await change({ type: 'transition', id, to: 'In progress' })
      else if (index % 10 === 0 || index % 10 === 1) {
        await change({
          type: 'hold',
          id,
          hold: index % 10 === 0 ? 'Blocked' : 'Waiting',
          reason: 'Source references requested.',
        })
      } else if (index % 10 === 2) {
        await change({ type: 'dependencies', id, dependencies: [plan] })
      }
    }
  }
  const { snapshot } = await invoke('tasks')
  assert.equal(snapshot.version, version)
  assert.equal(snapshot.tasks.length, 200)
  assert.equal(new Set(snapshot.tasks.map((task) => task.featureId)).size, 50)
  const owners = snapshot.tasks.filter((t) => t.assignment).map((t) => t.assignment.ownerId)
  assert.equal(new Set(owners).size, 16)
  return { build, tasks: snapshot.tasks }
}

// Run only in smoke.cjs's new temporary userData profile. Both games are planning
// records, so the walkthrough creates no workspace, Git repository or Unreal files.
module.exports = async function run({
  profile,
  window,
  action,
  until,
  click,
  snapshot,
  evaluate,
  fill,
}) {
  assert.ok(process.argv.includes('--task-scale'))
  assert.equal(app.getName(), 'AI Studio Smoke')
  const root = realpathSync.native(profile)
  assert.equal(realpathSync.native(app.getPath('userData')), root)
  assert.equal(dirname(root), realpathSync.native(tmpdir()))
  assert.match(basename(root), /^studio-check-/)
  const library = await action('refresh')
  assert.equal(realpathSync.native(library.databaseFile), join(root, 'studio.sqlite'))
  assert.equal(library.projects.length, 0)

  async function create(name) {
    const result = await action('create', { name, kind: 'plan', description: '' })
    const game = result.projects.find((p) => p.id === result.activeId)
    assert.equal(game.name, name)
    assert.equal(game.root, null)
    return game.id
  }
  const game = await create('Northwatch')
  const request = (method, data = { type: 'read' }, id = game) =>
    'window.studio.' + method + '(' + JSON.stringify(id) + ',' + JSON.stringify(data) + ')'
  const invoke = async (method, data, id) => {
    const result = await evaluate(request(method, data, id))
    assert.equal(result.ok, true, result.error)
    return result
  }
  const { build, tasks } = await populate(invoke, request, evaluate)
  const rendered = (selector) => until('!!document.querySelector(' + JSON.stringify(selector) + ')')
  const view = async (name) => {
    const selector = '[data-tasks-view="' + name + '"]'
    await rendered(selector)
    await click(selector)
    await rendered(selector + '[aria-pressed=true]')
  }
  const reload = async (id) => {
    const loaded = once(window.webContents, 'did-finish-load')
    window.webContents.reload()
    await loaded
    await rendered('[data-game="' + id + '"]')
    await click('.game-pages a[href$="/tasks"]')
    await rendered('[data-tasks-view="overview"]')
  }
  const filter = async (key, value) => {
    const el = 'document.getElementById(' + JSON.stringify('tasks-filter-' + key) + ')'
    await evaluate(
      '(() => { const s = ' +
        el +
        '; s.value = ' +
        JSON.stringify(value) +
        '; s.dispatchEvent(new Event("change", { bubbles:true })) })()',
    )
    await until(el + '.value === ' + JSON.stringify(value))
  }
  const total = (count) =>
    until(
      'document.querySelector("[data-tasks-total]")?.textContent === ' +
        JSON.stringify(count + ' of 200 tasks'),
    )
  const cards = (selector = '') =>
    evaluate(
      'Array.from(document.querySelectorAll(' +
        JSON.stringify(selector + ' [data-task-card]') +
        '), el => el.dataset.taskCard)',
    )
  const lane = (name) => '[data-task-lane="' + name + '"]'
  const order = (status) =>
    tasks
      .filter((t) => t.status === status)
      .sort((a, b) => a.position - b.position)
      .map((t) => t.id)
  const expected = new Map(stages.map((stage) => [stage, order(stage)]))
  async function assertBoard() {
    await total(200)
    await view('board')
    assert.equal((await cards()).length, 200)
    for (const [stage, ids] of expected) {
      assert.equal(ids.length, 50)
      assert.deepEqual(await cards(lane(stage)), ids)
    }
  }

  await reload(game)
  await rendered('[data-tasks-overview]')
  assert.equal(
    await evaluate('document.querySelector("[data-task-metric=held] strong").textContent'),
    '10',
  )
  window.setContentSize(1440, 900)
  await assertBoard()
  await snapshot('tasks-scale-board')
  for (const status of ['Blocked', 'Waiting', 'Unmet dependencies']) {
    await filter('status', status)
    await total(5)
    const selected = tasks.filter((t) =>
      status === 'Unmet dependencies' ? t.dependencies.length : t.hold?.kind === status,
    )
    assert.deepEqual(
      await cards(),
      selected.map((t) => t.id),
    )
  }
  await click('[data-tasks-reset]')
  const last = tasks.at(-1)
  const feature = build.features.find((f) => f.id === last.featureId)
  const reviewer = last.assignment.reviewerId
  const matches = tasks.filter(
    ({ assignment }) => assignment?.ownerId === reviewer || assignment?.reviewerId === reviewer,
  )
  await filter('employee', reviewer)
  await total(matches.length)
  assert.deepEqual((await cards()).sort(), matches.map((t) => t.id).sort())
  await click('[data-tasks-reset]')
  await filter('milestone', feature.milestoneId)
  await total(4)
  await filter('feature', feature.id)
  await filter('priority', last.priority)
  await filter('employee', reviewer)
  await filter('department', last.assignment.departmentId)
  await filter('status', last.status)
  await fill('tasks-search', 'T-200')
  await total(1)
  assert.deepEqual(await cards(), [last.id])
  await fill('tasks-search', 'absent search result')
  await rendered('[data-tasks-empty]')
  await click('[data-tasks-reset]')
  await total(200)

  // Reorder the far end of the column through the UI. Check all positions after
  // a renderer reload and after leaving and reselecting the project.
  const assigned = expected.get('Assigned')
  await click('[data-tasks-up="' + assigned[49] + '"]:enabled')
  await rendered('[data-tasks-feedback][role=status]')
  assigned.splice(48, 2, assigned[49], assigned[48])
  assert.deepEqual(await cards(lane('Assigned')), assigned)
  await reload(game)
  await assertBoard()
  await view('list')
  await until('document.querySelectorAll("[data-task-list-row]").length === 200')
  await snapshot('tasks-scale-list')

  const other = await create('Quiet Harbour')
  await reload(other)
  await rendered('[data-tasks-empty]')
  assert.equal((await evaluate(request('tasks'))).ok, false)
  const empty = (await invoke('tasks', { type: 'read' }, other)).snapshot
  assert.equal(empty.tasks.length, 0)
  assert.equal(empty.history.length, 0)
  const crossGame = { ...draft(feature, 0, 0), version: empty.version }
  assert.equal((await evaluate(request('tasks', crossGame, other))).ok, false)
  assert.deepEqual((await invoke('tasks', { type: 'read' }, other)).snapshot, empty)
  await click('.game-identity')
  await rendered('.game-picker[open]')
  await evaluate(
    'Array.from(document.querySelectorAll("button.game-option")).find(b => b.innerText.trim() === "Northwatch").click()',
  )
  await rendered('[data-game="' + game + '"]')
  await click('.game-pages a[href$="/tasks"]')
  await assertBoard()
  assert.equal((await evaluate(request('tasks', { type: 'read' }, other))).ok, false)
  assert.ok((await invoke('gameBuild')).build.milestones.every((m) => !m.approvedAt))
  console.log(
    'Task scale passed: 8 milestones, 16 employees, 50 features, 200 tasks, filters, ordering, reload and game isolation',
  )
}

module.exports.populate = populate
