const assert = require('node:assert/strict')

module.exports = async ({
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
}) => {
  const row = '[data-task-row="' + task.id + '"] '
  const dismiss = async () => {
    for (const type of ['keyDown', 'keyUp'])
      window.webContents.sendInputEvent({ type, keyCode: 'Escape' })
    await until('!document.querySelector("[data-workflow-editor]")')
  }
  const save = async () => {
    await rendered('[data-save-workflow]:enabled')
    await click('[data-save-workflow]')
    await until('!document.querySelector("[data-workflow-editor]")')
  }

  await click('[data-new-task]')
  await fill('task-title', 'Record a reference footstep')
  await fill('task-brief', 'Compare the walk and sprint in the corridor.')
  await choose('task-category', 'Audio')
  await click('[data-save-task]')
  await until('document.querySelectorAll("[data-task-row]").length===2')
  const other = (await read()).tasks.find((t) => t.id !== task.id)
  await click(row + '[data-dependencies]')
  await fill('workflow-search', 'footstep')
  await click('[data-prerequisite="' + other.id + '"]')
  await save()
  await rendered(row + '[data-prerequisite-risk="false"]')
  await click('[data-dependencies="' + other.id + '"]')
  await click('[data-prerequisite="' + task.id + '"]')
  await rendered('[data-save-workflow]:disabled')
  assert.match(
    await evaluate('document.querySelector("[data-workflow-error]").textContent'),
    /cycle/,
  )
  await dismiss()
  await click(row + '[data-task-pause]')
  await choose('workflow-hold', 'Waiting')
  await rendered('[data-save-workflow]:disabled')
  await fill('workflow-reason', 'Waiting for the audio reference.')
  await save()
  await rendered(row + '[data-held="Waiting"]')

  const stored = (await read()).tasks.find((t) => t.id === task.id)
  assert.deepEqual(stored.dependencies, [other.id])
  assert.equal(stored.hold.kind, 'Waiting')
  assert.equal(stored.status, 'Planning')
  await click(row + '[data-task-pause]')
  await save()
  await click(row + '[data-dependencies]')
  await click('[data-prerequisite="' + other.id + '"]')
  await save()
  await click(row + '[data-assign-task]')
  await rendered('[data-save-assignment]:enabled')
  await click('[data-save-assignment]')
  await rendered(row + '[data-task-status="Assigned"]')
  await click(row + '[data-workflow]')
  await save()
  await rendered(row + '[data-task-status="In progress"]')
  await click(row + '[data-workflow]')
  await rendered('[data-save-workflow]:disabled')
  assert.match(
    await evaluate('document.querySelector("[data-workflow-error]").textContent'),
    /subtasks/,
  )
  await choose('workflow-to', 'Assigned')
  await fill('workflow-reason', 'Revisit the estimate.')
  await save()
  await click(row + '[data-assign-task]')
  await rendered('[data-unassign-task]')
  await click('[data-unassign-task]')
  await fill('assignment-reason', 'Resume planning.')
  await click('[data-save-assignment]')
  await rendered(row + '[data-task-status="Planning"]')
  await click('[data-workflow="' + other.id + '"]')
  await fill('workflow-reason', 'Replace the recording.')
  await save()
  await rendered('[data-task-status="Cancelled"]')
  await click('[data-workflow="' + other.id + '"]')
  await fill('workflow-reason', 'Retest in a larger room.')
  await save()
  await until('document.querySelectorAll(\'[data-task-status="Planning"]\').length===2')
  await fits('Task workflow')
  await click(row + '[data-dependencies]')
  await snapshot('task-prerequisites')
  await dismiss()
  console.log(
    'Task workflow passed: dependencies, cycle detection, holds, manual transitions, review gates and reopening',
  )
}
