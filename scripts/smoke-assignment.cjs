const assert = require('node:assert/strict')

module.exports = async function checkAssignment({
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
}) {
  const open = async () => {
    await rendered('[data-assign-task]:enabled')
    await click('[data-assign-task="' + task.id + '"]')
    await rendered('#task-owner')
  }
  const get = (id) => evaluate('document.getElementById(' + JSON.stringify(id) + ').value')
  await open()
  await rendered('[data-owner-match]')
  const skill = await evaluate('document.querySelector("[data-task-skill]").dataset.taskSkill')
  await choose('task-skill-filter', skill)
  await rendered('[data-task-skill="' + skill + '"]')
  const owner = await get('task-owner')
  const reviewer = await get('task-reviewer')
  assert.ok(owner && reviewer && owner !== reviewer)
  assert.equal(
    await evaluate(
      'Array.from(document.querySelector("#task-reviewer").options).some(o=>o.value===' +
        JSON.stringify(owner) +
        ')',
    ),
    false,
  )
  await click('[data-task-skill="' + skill + '"]')
  await fill('task-instructions', 'Check open and closed doors separately.')
  await fits('Task assignment')
  await snapshot('task-assignment')
  await click('[data-save-assignment]')
  await rendered('[data-task-status="Assigned"]')
  await rendered('[data-task-assignment]')
  let current = await read()
  const plan = current.tasks[0].assignment
  assert.equal(plan.ownerId, owner)
  assert.equal(plan.reviewerId, reviewer)
  assert.deepEqual(plan.skillIds, [skill])
  assert.equal(plan.instructions, 'Check open and closed doors separately.')
  assert.ok(plan.skills[0].version > 0)
  await evaluate('document.querySelector("[data-task-history]").open=false')
  await evaluate('document.querySelector("[data-feature-tasks]").scrollIntoView({block:"center"})')
  await snapshot('assigned-task')
  await open()
  const next = await evaluate(
    'Array.from(document.querySelector("#task-owner").options).find(o=>o.value && !o.selected).value',
  )
  await choose('task-owner', next)
  assert.notEqual(await get('task-reviewer'), next)
  await rendered('[data-save-assignment]:disabled')
  await fill('assignment-reason', 'Hand over before the corridor test.')
  await click('[data-save-assignment]')
  await until('!document.querySelector("[data-assignment-editor]")')
  current = await read()
  assert.equal(current.tasks[0].assignment.ownerId, next)
  assert.ok(current.history[0].message.includes(plan.ownerName))
  await open()
  await click('[data-unassign-task]')
  await rendered('[data-save-assignment]:disabled')
  await fill('assignment-reason', 'Revisit the scope.')
  await click('[data-save-assignment]')
  await rendered('[data-task-status="Planning"]')
  current = await read()
  assert.equal(current.tasks[0].assignment, null)
  assert.equal(current.history.length, 5)
  console.log(
    'Task assignment passed: skill match, reviewer, version, instructions, reassignment and return to planning',
  )
}
