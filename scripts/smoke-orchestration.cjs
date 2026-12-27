const assert = require('node:assert/strict')
module.exports = async ({ evaluate, click, until, snapshot, window, fill, action }) => {
  const select = async (selector, value) =>
    evaluate(
      `(()=>{const el=document.querySelector(${JSON.stringify(selector)});el.value=${JSON.stringify(value)};el.dispatchEvent(new Event('change',{bubbles:true}))})()`,
    )
  const show = (selector) => until('!!document.querySelector(' + JSON.stringify(selector) + ')')
  await click('nav a[href="/settings"]')
  await show('[data-agent-provider="disabled"]')
  assert.equal(await evaluate("window.studio.provider({type:'run'}).then(r=>r.ok)"), false)
  assert.equal(
    await evaluate("window.studio.provider({type:'set',mode:'codex'}).then(r=>r.ok)"),
    false,
  )
  await select('#studio-provider', 'manual')
  await show('[data-agent-provider="manual"]')
  await click('nav a[href="/projects"]')
  await show('[data-projects]')
  await click('nav a[href="/settings"]')
  await show('[data-agent-provider="manual"]')
  const state = await evaluate("window.studio.provider({type:'read'}).then(r=>r.state)")
  assert.deepEqual(state, { mode: 'manual', dispatch: false, checking: false, last: null })
  await snapshot('agent-provider')
  console.log('Handoff settings passed without contacting a provider.')

  await click('nav a[href="/projects"]')
  await show('a[href="/projects/new"]')
  await click('a[href="/projects/new"]')
  await show('#project-name')
  await fill('project-name', 'Lantern')
  await click('input[value="plan"]')
  await click('[data-next-step]')
  await fill('project-description', 'An isolated game for handoffs')
  await click('[data-next-step]')
  await show('[data-staff-count]')
  await click('[data-next-step]')
  await click('[data-next-step]')
  await click('[data-create-project]')
  await show('[data-project-details]')
  const game = (await action('refresh')).activeId
  assert.ok(game)
  const call = async (method, query = { type: 'read' }, id = game) =>
    evaluate(
      'window.studio.' + method + '(' + JSON.stringify(id) + ',' + JSON.stringify(query) + ')',
    )
  const page = async (name) => {
    const path = '.game-pages a[href$="/' + name + '"]'
    await show(path)
    await click(path)
  }
  await click('[data-select-project]')
  await page('team')
  const { team } = await call('team')
  const [owner, reviewer] = team.members
  const employeeId = owner.employeeId
  const opener = '[data-open-profile="' + employeeId + '"]'
  await show(opener)
  const open = async (revision) => {
    await click(opener)
    await show('[data-profile-skills]')
    await click('[data-profile-skills]')
    await show('[data-employee-runtime="' + revision + '"]')
    await click('[data-employee-runtime] > summary')
  }
  await open(0)
  await select('#employee-provider', 'codex')
  await show('[data-effective-mode="manual"]')
  await fill('employee-minutes', '35')
  await click('[data-tool="Blender"]')
  await click('[data-runtime-save]')
  await show('[data-employee-runtime="1"]')
  window.setContentSize(1140, 920)
  await evaluate(
    'document.querySelector("[data-employee-runtime]").scrollIntoView({block:"start"})',
  )
  await snapshot('agent-runtime')
  const readProfile = { type: 'read', employeeId }
  assert.equal((await call('employeeRuntime', readProfile, 'other')).ok, false)
  assert.equal(
    (await call('employeeRuntime', { ...readProfile, employeeId: reviewer.employeeId })).profile
      .custom,
    false,
  )
  await click('[aria-label="Close profile"]')
  await open(1)
  assert.equal(await evaluate('document.querySelector("#employee-minutes").value'), '35')
  assert.deepEqual((await call('employeeRuntime', readProfile)).profile.preferences.tools, [
    'Blender',
  ])
  await click('[data-runtime-reset]')
  await show('[data-employee-runtime="2"]')
  assert.equal((await call('employeeRuntime', readProfile)).profile.custom, false)
  await click('[aria-label="Close profile"]')
  console.log('Employee runtime preferences passed with isolated SQLite storage.')

  const { build } = await call('gameBuild')
  const { snapshot: library } = await call('skills')
  const feature = build.features[0]
  const skill = library.skills.find((s) => s.coreEmployees?.includes(employeeId))
  const change = async (data) => {
    const reply = await call('tasks', {
      reason: '',
      version: (await call('tasks')).snapshot.version,
      ...data,
    })
    assert.equal(reply.ok, true, reply.error)
    return reply.snapshot
  }
  const task = (
    await change({
      type: 'save',
      id: null,
      featureId: feature.id,
      value: {
        title: 'Review the forest palette',
        description: 'Compare the forest at dawn and dusk.',
        priority: 'Medium',
        category: feature.category,
        dueDate: null,
        tokenEstimate: null,
        effortMinutes: 15,
        criteria: [{ text: 'Keep the trail visible', done: false }],
        subtasks: [],
      },
    })
  ).tasks[0]
  const before = await change({
    type: 'assign',
    id: task.id,
    teamRevision: team.revision,
    skillRevision: library.revision,
    value: {
      ownerId: employeeId,
      reviewerId: reviewer.employeeId,
      departmentId: owner.departmentId,
      skillIds: [skill.id],
      instructions: 'Use the approved concept.',
    },
  })
  await page('tasks')
  await show('[data-tasks-view="list"]')
  await click('[data-tasks-view="list"]')
  const link = '[data-open-task="' + task.id + '"]'
  await show(link)
  await click(link)
  await show('[data-brief-toggle]')
  await click('[data-brief-toggle]')
  await show('[data-brief-copy]:enabled')
  const text = () => evaluate('document.querySelector("[data-brief-text]").textContent')
  assert.ok((await text()).includes(skill.versions[0].name))
  const edit = async (path) =>
    evaluate(
      `(()=>{const field=document.querySelector('[data-brief-output]');Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype,'value').set.call(field,${JSON.stringify(path)});field.dispatchEvent(new Event("input",{bubbles:true}))})()`,
    )
  await edit('Documentation/Palette.md')
  await show('[data-brief-copy]:disabled')
  await click('[data-brief-refresh]')
  await show('[data-brief-copy]:enabled')
  assert.ok((await text()).includes('Documentation/Palette.md'))
  await evaluate('document.querySelector("[data-task-brief]").scrollIntoView({block:"start"})')
  await snapshot('execution-brief')
  // Replace the OS clipboard before any copy attempt and restore the method on exit.
  const { clipboard } = require('electron')
  const original = clipboard.writeText
  const copied = []
  const stub = (text) => copied.push(text)
  try {
    clipboard.writeText = stub
    assert.equal(clipboard.writeText, stub)
    const reset = await call('employeeRuntime', { type: 'reset', employeeId, revision: 2 })
    assert.equal(reset.ok, true)
    await click('[data-brief-copy]')
    await show('[data-task-brief] [role=alert]')
    assert.deepEqual(copied, [])
    await click('[data-brief-refresh]')
    await show('[data-brief-copy]:enabled')
    const reviewed = await text()
    await click('[data-brief-copy]')
    await until(
      'document.querySelector("[data-task-brief] [role=status]")?.textContent.includes("Copied")',
    )
    assert.deepEqual(copied, [reviewed])
    await evaluate("window.studio.provider({type:'set',mode:'disabled'})")
    await click('[data-brief-refresh]')
    await show('[data-brief-blockers]')
    await show('[data-brief-copy]:disabled')
    assert.deepEqual(copied, [reviewed])
  } finally {
    clipboard.writeText = original
  }
  await evaluate("window.studio.provider({type:'set',mode:'manual'})")
  await edit('')
  await click('[data-brief-refresh]')
  await show('[data-propose-run]:enabled')
  await show('[data-live-prepare]:enabled')
  await click('[data-live-prepare]')
  await show('[data-live-error]')
  assert.equal(await evaluate('!!document.querySelector("[data-live-start]")'), false)
  assert.equal((await call('liveReview', { type: 'read' }, 'other')).ok, false)
  assert.equal((await call('liveReview', { type: 'start', brief: 'no' })).ok, false)
  await click('[data-propose-run]')
  const row = (state) => '[data-run-id][data-state="' + state + '"]'
  await show(row('proposed'))
  await click('[data-run-pause]')
  await show('[data-run-pause][aria-pressed=true]')
  await click('[data-run-approve]')
  await show('[data-run-confirm]')
  await click('[data-run-confirm]')
  await show(row('queued'))
  await click('[data-run-pause]')
  await show(row('running'))
  await snapshot('operations')
  await click('[data-run-follow]')
  const seat =
    '[data-origin="simulation"][data-occupant="' + employeeId + '"][data-run-state=running]'
  await show(seat)
  await until(
    'document.querySelector("[data-follow-select]")?.value === ' + JSON.stringify(employeeId),
  )
  const key = await evaluate('document.querySelector(' + JSON.stringify(seat) + ').dataset.runId')
  const related = (where) => '[data-run-links=' + where + '] [data-linked-run="' + key + '"]'
  await show(related('feed'))
  await snapshot('run-studio')
  await page('team')
  await show(opener)
  await click(opener)
  await show('[data-profile-runs]')
  await click('[data-profile-runs]')
  await show(related('employee'))
  await snapshot('employee-runs')
  await click(related('employee'))
  await show('[data-run-task]')
  await click('[data-run-task]')
  await show(related('task'))
  await click(related('task'))
  await show('[data-run-cancel]')
  console.log('Rehearsal ID matched across Operations, follow, desk, feed, profile and task.')
  await click('[data-run-cancel]')
  await show(row('stopping'))
  await click('[data-run-advance]')
  await show(row('cancelled'))
  await show('[data-run-delivery][data-partial=true]')
  await click('[data-delivery-task]')
  await show('[data-brief-toggle]')
  await click('[data-brief-toggle]')
  await show('[data-propose-run]:enabled')
  await click('[data-propose-run]')
  await show(row('proposed'))
  await click('[data-run-approve]')
  await show('[data-run-confirm]')
  await click('[data-run-confirm]')
  await show(row('running'))
  await click('[data-run-advance]')
  await show(row('delivered'))
  const delivered = row('delivered')
  if (
    await evaluate(
      '!document.querySelector(' + JSON.stringify(delivered + ' [data-run-details]') + ')',
    )
  )
    await click(delivered + ' [data-run-toggle]')
  await show(delivered + ' [data-run-delivery][data-partial=false]')
  await show('[data-evidence="missing"]')
  await evaluate('document.querySelector("[data-run-delivery]").scrollIntoView({block:"center"})')
  await snapshot('rehearsal-delivery')
  await click('[data-run-previous]')
  await show(row('cancelled') + ' [data-run-delivery][data-partial=true]')
  console.log(
    'Delivery passed with partial output, fresh approval, unverified checks and previous attempt.',
  )
  console.log('Operations passed: proposal, approval, queue pause, start and stop acknowledgement.')
  assert.deepEqual((await call('tasks')).snapshot, before)
  if (process.argv.includes('--offline-review')) {
    await click('[data-run-task]')
    await show('[data-brief-toggle]')
    await click('[data-brief-toggle]')
    await show('[data-brief-copy]:enabled')
    await require('./smoke-live-review.cjs')({
      call,
      evaluate,
      until,
      click,
      show,
      employeeId,
      snapshot,
    })
    assert.deepEqual((await call('tasks')).snapshot, before)
  }
  console.log(
    'Execution brief passed with a test clipboard, pinned skill, reviewed output, stale revision and disabled mode.',
  )
}
