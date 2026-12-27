const assert = require('node:assert/strict')

module.exports = async function checkTasks({
  window,
  game,
  feature,
  rendered,
  until,
  click,
  evaluate,
  fill,
  choose,
  snapshot,
  fits,
}) {
  const read = async () => {
    const reply = await evaluate(
      'window.studio.tasks(' + JSON.stringify(game.id) + ', {type:"read"})',
    )
    assert.equal(reply.ok, true, reply.error)
    return reply.snapshot
  }
  const key = (keyCode) => {
    for (const type of ['keyDown', 'keyUp']) window.webContents.sendInputEvent({ type, keyCode })
  }
  await rendered('[data-new-task]:enabled')
  await evaluate('document.querySelector("[data-new-task]").focus()')
  key('Space')
  await until('document.activeElement.id==="task-title"')
  key('Escape')
  await until('!document.querySelector("[data-task-editor]")')
  await click('[data-new-task]')
  await rendered('#task-title')
  assert.equal(await evaluate('document.querySelector("#task-category").value'), feature.category)
  await fill('task-title', 'Tune the hearing radius')
  await click('[data-save-task]')
  await rendered('[data-task-status="Backlog"]')
  await rendered('[data-assign-task]:disabled')
  const [task] = (await read()).tasks
  assert.equal(task.featureId, feature.id)
  assert.equal(task.number, 1)
  await rendered('[data-task-row="' + task.id + '"] [data-copy-reporting-context]:enabled')
  await click('[data-edit-task="' + task.id + '"]')
  await rendered('#task-brief')
  await fill(
    'task-brief',
    'Compare footsteps at a walk and a sprint. Keep closed doors quieter than open ones.',
  )
  await choose('task-priority', 'High')
  await fill('task-due', '2028-02-29')
  await fill('task-effort', '90')
  await fill('task-tokens', '2400')
  await click('[data-add-check="subtasks"]')
  await rendered('[data-save-task]:disabled')
  await fill('task-subtasks-0', 'Tune the sprint radius')
  await click('#task-subtasks-0-done')
  await click('[data-add-check="subtasks"]')
  await fill('task-subtasks-1', 'Record walking distance')
  await click('[data-check-row="subtasks-1"] [data-move-check="up"]')
  await until('document.activeElement.id==="task-subtasks-0"')
  await click('[data-add-check="criteria"]')
  await fill('task-criteria-0', 'A sprint alerts enemies farther away than a walk.')
  await fill('task-reason', 'Prepare the corridor playtest.')
  await fits('Task editor')
  await evaluate('document.querySelector(".task-scroll").scrollTop=0')
  await snapshot('task-editor')
  await click('[data-save-task]')
  await rendered('[data-task-status="Planning"]')
  await click('[data-task-history] summary')
  await until('document.querySelectorAll("[data-task-event]").length===2')
  const saved = await read()
  assert.equal(saved.tasks[0].dueDate, '2028-02-29')
  assert.equal(saved.tasks[0].tokenEstimate, 2400)
  assert.equal(saved.tasks[0].priority, 'High')
  assert.deepEqual(saved.tasks[0].subtasks, [
    { text: 'Record walking distance', done: false },
    { text: 'Tune the sprint radius', done: true },
  ])
  assert.equal(saved.history[0].reason, 'Prepare the corridor playtest.')
  await fits('Feature tasks')
  await evaluate('document.querySelector("[data-feature-tasks]").scrollIntoView({block:"center"})')
  await snapshot('feature-tasks')
  await require('./smoke-assignment.cjs')({
    task,
    read,
    rendered,
    until,
    click,
    evaluate,
    fill,
    choose,
    fits,
    snapshot,
  })
  await require('./smoke-workflow.cjs')({
    task,
    read,
    rendered,
    until,
    click,
    evaluate,
    fill,
    choose,
    fits,
    snapshot,
    window,
  })
  console.log(
    'Task editor passed: keyboard, backlog, brief, dates, estimates, ordering and history',
  )
}
