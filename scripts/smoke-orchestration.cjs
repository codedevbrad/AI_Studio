const assert = require('node:assert/strict')

module.exports = async ({ profile, window, evaluate, click, until, snapshot, fill, action }) => {
  const present = (selector) => '!!document.querySelector(' + JSON.stringify(selector) + ')'
  const show = (selector) => until(present(selector))
  const absent = async (selector) => assert.equal(await evaluate(present(selector)), false)
  await click('nav a[href="/settings"]')
  await show('[data-runtime=ready]')
  await absent('[data-agent-provider],#studio-provider')
  assert.equal(
    await evaluate("!('provider' in window.studio) && !('employeeRuntime' in window.studio)"),
    true,
  )

  await require('./smoke-settings.cjs').empty({
    profile, window, evaluate, until, show, click, snapshot, action,
  })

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
  await click(opener)
  await show('[data-profile-skills]')
  await click('[data-profile-skills]')
  await show('[data-profile-core]')
  await show('[data-skill-brief]')
  await absent('[data-employee-runtime],#employee-provider,[data-runtime-save]')
  await click('[aria-label="Close profile"]')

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
  await absent('[data-propose-run],[data-live-prepare],[data-live-start]')
  await snapshot('manual-brief')
  // Replace the OS clipboard before any copy attempt and restore the method on exit.
  const { clipboard } = require('electron')
  const original = clipboard.writeText
  const copied = []
  const stub = (text) => copied.push(text)
  try {
    clipboard.writeText = stub
    assert.equal(clipboard.writeText, stub)
    const stale = await call('executionBrief', {
      type: 'copy',
      taskId: task.id,
      inputs: [],
      outputs: ['Documentation/Palette.md'],
      revision: '0'.repeat(64),
    })
    assert.equal(stale.ok, false)
    assert.deepEqual(copied, [])
    const reviewed = await text()
    await click('[data-brief-copy]')
    await until(
      'document.querySelector("[data-task-brief] [role=status]")?.textContent.includes("Copied")',
    )
    assert.deepEqual(copied, [reviewed])
  } finally {
    clipboard.writeText = original
  }

  for (const method of ['runs', 'liveReview']) {
    assert.equal((await call(method, { type: 'read' }, 'other')).ok, false)
  }
  assert.equal((await call('runs', { type: 'pause', paused: true })).ok, false)
  assert.equal((await call('liveReview', { type: 'prepare', taskId: task.id })).ok, false)
  await page('operations')
  await show('[data-work-history]')
  await click('[data-work-history]')
  await show('[data-history-empty]')
  await absent('[data-run-pause],[data-run-advance],[data-run-approve],[data-run-cancel]')
  await absent('[data-run-reconcile],[data-live-start],[data-live-stop],[data-live-resolve]')
  assert.deepEqual((await call('tasks')).snapshot, before)
  await snapshot('operations-history')
  console.log('Manual briefs, skill guidance and read-only Operations passed.')
  await require('./smoke-work-sessions.cjs')({
    game, profile, task, employeeId, reviewerId: reviewer.employeeId, action, call, evaluate, until,
    show, click, page, snapshot,
  })
}
