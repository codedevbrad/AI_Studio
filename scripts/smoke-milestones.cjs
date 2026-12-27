const assert = require('node:assert/strict')
const { realpathSync } = require('node:fs')
const { basename, join } = require('node:path')
const { app, dialog } = require('electron')

const defaults = [
  'Concept & Planning',
  'Playable Prototype',
  'Vertical Slice',
  'Production',
  'Alpha',
  'Beta',
  'Release Candidate',
  'Release',
]

function assertDefaults(build) {
  assert.deepEqual(
    build.milestones.map((m) => m.title),
    defaults,
  )
  assert.ok(build.milestones.every((m) => !m.approvedAt))
  assert.deepEqual(
    build.features.map((f) => f.title),
    [
      'Game Art Direction',
      'Core Gameplay Ideas',
      'Game Design Document',
      'Technical Architecture',
      'Game World & Setting',
      'Target Platforms',
      'Project Scope & Requirements',
    ],
  )
  assert.ok(
    build.features.every((f) => f.milestoneId === build.milestones[0].id && f.status === 'Planned'),
  )
  assert.deepEqual(
    build.features.filter((f) => f.foundation).map((f) => f.foundation),
    ['art', 'gameplay'],
  )
}

async function exercise({ id, click, rendered, until, evaluate, reload, fits, fill, snapshot }) {
  // Approval tests must never run in the user's actual Studio library.
  const profile = realpathSync.native(app.getPath('userData'))
  assert.equal(app.getName(), 'AI Studio Smoke')
  assert.match(basename(profile), /^studio-check-/)
  const library = (await evaluate('window.studio.projects({type:"refresh"})')).library
  assert.equal(library.activeId, id)
  assert.equal(library.projects.find((p) => p.id === id).root, join(profile, 'Games', 'Moon'))
  const read = async () => {
    const reply = await evaluate(
      'window.studio.gameBuild(' + JSON.stringify(id) + ',{type:"read"})',
    )
    assert.equal(reply.ok, true, reply.error)
    assert.equal(reply.build.projectId, id)
    return reply.build
  }
  const initial = await read()
  assertDefaults(initial)
  const prototype = initial.milestones[1]
  const tile = '[data-milestone="' + prototype.id + '"]'
  const rows = (n) => until('document.querySelectorAll("[data-feature-row]").length === ' + n)
  const summary = async (approved) => {
    await reload()
    await rendered('[data-build-overview]')
    await until(
      'document.querySelector("[data-build-overview]").innerText.includes("' +
        approved +
        ' of 8 approved")',
    )
    await rendered(tile + '[data-state="' + (approved ? 'approved' : 'ready') + '"]')
    await click(tile)
    await rendered(tile + '[aria-pressed="true"]')
  }

  await rows(7)
  await click(tile)
  await rendered('[data-suggestions]')
  await rows(0)
  await rendered('[data-approve-milestone]:disabled')
  await fits('Suggested prototype cards')
  await snapshot('milestone-suggestions')
  await click('[data-add-suggestion="setup"]')
  await rows(1)
  assert.equal((await read()).features.at(-1).title, 'Unreal Project Setup')
  await reload()
  await rendered('[data-build-overview]')
  await click(tile)
  await rows(1)
  await until('document.querySelectorAll("[data-add-suggestion]").length === 6')
  await click('[data-add-all-suggestions]')
  await rows(7)
  await rendered('[data-approve-milestone]:disabled')
  const planned = (await read()).features.filter((f) => f.milestoneId === prototype.id)
  assert.equal(planned.length, 7)
  assert.equal(new Set(planned.map((f) => f.title)).size, 7)
  assert.ok(planned.every((f) => f.status === 'Planned'))
  await reload()
  await rendered('[data-build-overview]')
  await click(tile)
  await rows(7)
  assert.equal(await evaluate('document.querySelectorAll("[data-add-suggestion]").length'), 0)
  for (const feature of planned) {
    await click('[data-edit-feature="' + feature.id + '"]')
    await rendered('#build-status')
    await evaluate(
      "(() => { const input = document.getElementById('build-status'); input.value = 'Done'; input.dispatchEvent(new Event('change', {bubbles:true})) })()",
    )
    await click('[data-save-build]')
    await until('!document.querySelector("#build-status")')
    await rendered('[data-feature-row="' + feature.id + '"] [data-status="Done"]')
  }
  await summary(0)
  await rendered('[data-approve-milestone]:enabled')
  // A follow-up on a Done card must block sign-off without silently changing its status.
  const tasks = async (action) => {
    const reply = await evaluate(
      'window.studio.tasks(' + JSON.stringify(id) + ',' + JSON.stringify(action) + ')',
    )
    assert.equal(reply.ok, true, reply.error)
    return reply.snapshot
  }
  const open = await tasks({
    type: 'save',
    id: null,
    version: (await read()).version,
    featureId: planned[0].id,
    reason: '',
    value: {
      title: 'Check controller fallback',
      description: '',
      priority: 'Medium',
      category: 'Gameplay',
      dueDate: null,
      effortMinutes: null,
      tokenEstimate: null,
      criteria: [],
      subtasks: [],
    },
  })
  await reload()
  await rendered('[data-build-overview]')
  await click(tile)
  const progress = '[data-milestone-progress="' + prototype.id + '"] '
  await rendered(progress + '[data-required-tasks]')
  const text = (selector) =>
    evaluate('document.querySelector(' + JSON.stringify(progress + selector) + ').textContent')
  assert.match(await text('[data-feature-total]'), /7\/7/)
  assert.match(await text('[data-required-tasks]'), /0\/1/)
  await rendered('[data-approve-milestone]:disabled')
  await rendered('[data-progress-blocked]')
  await fits('Milestone task progress')
  await snapshot('milestone-progress')
  await tasks({
    type: 'transition',
    id: open.tasks[0].id,
    version: open.version,
    to: 'Cancelled',
    reason: 'Covered by another check',
  })
  await summary(0)
  await rendered('[data-approve-milestone]:enabled')
  const ready = await read()
  const original = dialog.showMessageBox
  const prompts = []
  let response = 0
  try {
    dialog.showMessageBox = async (...args) => {
      const { message, detail } = args.at(-1)
      prompts.push(message + ' ' + detail)
      return { response }
    }
    await click('[data-approve-milestone]')
    await rendered('[data-approve-milestone]:enabled')
    assert.deepEqual(await read(), ready)
    response = 1
    await click('[data-approve-milestone]')
    await rendered('[data-reopen-milestone]')
    await summary(1)
    const approved = await read()
    assert.ok(Number.isFinite(Date.parse(approved.milestones[1].approvedAt)))
    await rendered('[data-new-feature]:disabled')
    await rendered('[data-edit-milestone]:disabled')
    await rendered('[data-edit-feature]:disabled')
    await click('[data-open-feature="' + planned[0].id + '"]')
    await rendered('[data-detail-edit]:disabled')
    await click('[data-feature-details] button')
    await rendered('[data-reopen-milestone]')
    await snapshot('milestone-approved')
    response = 0
    await click('[data-reopen-milestone]')
    await rendered('[data-reopen-milestone]:enabled')
    assert.deepEqual(await read(), approved)
    response = 1
    await click('[data-reopen-milestone]')
    await rendered('[data-approve-milestone]:enabled')
    await summary(0)
    const reopened = await read()
    assert.ok(!reopened.milestones[1].approvedAt)
    assert.deepEqual(reopened.features, ready.features)
    await rendered('[data-new-feature]:enabled')
    assert.equal(prompts.length, 4)
    for (const prompt of prompts) {
      assert.ok(prompt.includes('Moon'))
      assert.ok(prompt.includes(prototype.title))
    }
  } finally {
    dialog.showMessageBox = original
  }

  // Exercise custom milestones separately, leaving the scale game's eight defaults intact.
  await click('[data-new-milestone]')
  await rendered('#build-title')
  await fill('build-title', 'Moon expansion')
  await fill('build-description', 'Explore the far side of the moon.')
  await click('[data-save-build]')
  await until('document.querySelector("[data-game-build]").innerText.includes("Moon expansion")')
  const custom = await read()
  assert.deepEqual(
    custom.milestones.map((m) => m.title),
    [...defaults, 'Moon expansion'],
  )
  console.log(
    'Milestone smoke passed: defaults, suggestions, approval, cancellation, reopening, locks and reload',
  )
}

module.exports = { assertDefaults, defaults, exercise }
