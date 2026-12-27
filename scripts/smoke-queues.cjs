const assert = require('node:assert/strict')

module.exports = async function queueSmoke({
  api,
  member,
  reviewer,
  held,
  review,
  assigned,
  waiting,
  page,
  rendered,
  click,
  until,
  evaluate,
  snapshot,
  fits,
  window,
}) {
  const desk = '[data-occupant="' + member.employeeId + '"]'
  const queue = (id) => '[data-employee-queue="' + id + '"]'
  const open = (id) => '[data-open-queue="' + id + '"]'
  const item = (id) => '[data-queue-task="' + id + '"]'
  const row = (id) => '[data-task-row="' + id + '"]'
  const key = async (selector) => {
    await evaluate('document.querySelector(' + JSON.stringify(selector) + ').focus()')
    for (const type of ['keyDown', 'keyUp'])
      window.webContents.sendInputEvent({ type, keyCode: 'Space' })
  }
  const toggle = async (on) => {
    await click('nav a[href="/settings"]')
    await rendered('[data-runtime=ready]')
    if ((await evaluate('document.querySelector(".shell").dataset.reduced')) !== String(on))
      await click('main label:last-child input')
    await until('document.querySelector(".shell").dataset.reduced==="' + on + '"')
    await click('nav a[href="/studio"]')
    await rendered('.office canvas')
  }
  const original = await evaluate('document.querySelector(".shell").dataset.reduced==="true"')
  await toggle(true)
  await rendered('[data-motion="false"]')
  await rendered(desk + '[data-queue-count="5"]')
  await snapshot('queue-studio')
  await key(desk)
  await rendered('[data-profile-queue]')
  await click('[data-profile-queue]')
  await rendered(queue(member.employeeId))
  await rendered(item(held) + '[data-queue-role="owner"]')
  await rendered(item(review) + '[data-queue-role="reviewer"]')
  await rendered('[data-queue-warning]')
  await rendered('[data-observed]')
  assert.match(
    await evaluate('document.querySelector("[data-queue-effort]").textContent'),
    /135 min/,
  )
  assert.match(
    await evaluate('document.querySelector(' + JSON.stringify(item(waiting)) + ').innerText'),
    /unmet/,
  )
  await fits('Queue from desk')
  await snapshot('employee-queue')
  await click(item(assigned))
  await rendered(row(assigned))
  await click('[data-return-employee]')
  await rendered(queue(member.employeeId) + ' ' + item(assigned))
  await click('[data-close-profile]')
  await rendered(desk + '[aria-pressed="true"]')
  await toggle(original)

  // A roster member without a desk keeps assignments and review links.
  const seat = async (desk) => {
    const { team } = await api('team')
    await api('team', {
      type: 'seat',
      revision: team.revision,
      employeeId: reviewer.employeeId,
      desk,
    })
  }
  await seat(null)
  try {
    await page('team')
    await rendered(open(reviewer.employeeId))
    await click(open(reviewer.employeeId))
    await rendered(
      queue(reviewer.employeeId) + ' ' + item(assigned) + '[data-queue-role="reviewer"]',
    )
    await click(item(assigned))
    await rendered(row(assigned))
    await click('[data-return-employee]')
    await rendered(queue(reviewer.employeeId) + ' ' + item(assigned))
    await click('[data-refresh-queue]')
    await rendered(item(held))
    await click('[data-close-profile]')
  } finally {
    await seat(reviewer.desk)
  }
  await page('tasks')
  await rendered('[data-tasks-overview]')
  console.log(
    'Employee queues passed: reduced motion, desk and roster round trips, holds, dependencies and unseated reviewer',
  )
}
