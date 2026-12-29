const assert = require('node:assert/strict')
const { setTimeout: wait } = require('node:timers/promises')

const data = (key, value) => '[data-' + key + '="' + value + '"]'

module.exports = function chatViews({ evaluate, scope, ownerId, reviewerId, design }) {
  async function show(selector, text = '') {
    const query = 'document.querySelector(' + JSON.stringify(selector) + ')?.textContent'
    for (let i = 0; i < 120; i++) {
      const value = await evaluate(query)
      if (value?.includes(text)) return value
      await wait(50)
    }
    const body = await evaluate('document.body.innerText.slice(-700)')
    throw new Error('Timed out waiting for ' + selector + ' ' + text + '\n' + body)
  }
  const click = async selector => {
    await show(selector)
    await evaluate('document.querySelector(' + JSON.stringify(selector) + ').click()')
    await wait(60)
  }
  const page = name => click(data('game', scope.projectId) + ' .game-pages a[href$="/' + name + '"]')
  const op = id => data('op-session', id)
  const seat = id => data('occupant', id)
  const report = id => data('work-report', id)

  async function desk(employee, receipt, mode) {
    await page('operations')
    await click(op(receipt.sessionId))
    await show(report(receipt.eventId))
    await click('[data-op-desk]')
    await show(seat(employee) + data('origin', 'report') + data('mode', mode) + data('event-id', receipt.eventId))
    await show('.office canvas')
  }

  async function reviewed(evidence, pass) {
    // Activity links the original report to the right feature and task.
    await page('activity')
    await show(data('timeline-event', pass.eventId), 'Alex Morgan')
    await show(data('timeline-event', evidence.eventId), 'Maya Chen')
    await click(data('timeline-event', evidence.eventId))
    await show(data('activity-details', evidence.eventId) + ' [data-report-feature]')
    await click('[data-report-task]')

    const row = data('task-row', scope.taskId)
    await show(row + ' [data-task-status="Awaiting approval"]')
    // History remembers the report's source. The Tasks ancestor leads to the list.
    await click('header button[aria-label="Back"]:enabled')
    await show(data('activity-workspace', scope.projectId))
    await click('header button[aria-label="Forward"]:enabled')
    await show(row)
    await click('nav[aria-label="Breadcrumb"] a[href$="/tasks?tab=list"]')
    await show(data('task-list-row', scope.taskId))
    await click('header button[aria-label="Back"]:enabled')
    await show(row + ' [data-review-kind="Review passed"]', 'Frame and leaf are distinct.')
    await show(row + ' [data-review-kind="Submitted"] ' + data('delivery-report', evidence.eventId))
    await show(row + ' ' + data('work-attempt', pass.sessionId), 'Alex Morgan')
    await click(row + ' ' + data('work-attempt', evidence.sessionId))
    await show(row + ' ' + report(evidence.eventId), design)
    await click(data('work-session', evidence.sessionId))

    await show(op(evidence.sessionId) + '[aria-expanded=true]', 'Maya Chen')
    await show('.ops-expand', 'Awaiting approval')
    await show(report(evidence.eventId), design)
    await click(op(pass.sessionId))
    await show(report(pass.eventId), 'Frame and leaf are distinct.')
    await show('.ops-expand', 'Awaiting approval')
    await click('[data-op-desk]')

    // The review is over. The employee stays visible and the pose returns
    // to idle. Their queue and Studio feed still show the handoff.
    await show(seat(reviewerId) + data('origin', 'idle'))
    await show(data('feed-event', pass.eventId), 'Alex Morgan')
    await show(data('feed-event', evidence.eventId), 'Maya Chen')
    await click(seat(reviewerId))
    await click('[data-profile-queue]')
    await show(data('employee-queue', reviewerId) + ' ' + data('queue-task', scope.taskId),
      'Awaiting approval')
    await click('[data-close-profile]')
    await page('operations')
    await click(op(evidence.sessionId))
    await click('[data-op-desk]')
    await show(seat(ownerId) + data('origin', 'idle'))
    await click(seat(ownerId))
    await click('[data-profile-queue]')
    const queue = data('employee-queue', ownerId)
    await show(queue + ' ' + data('queue-task', scope.taskId), 'Awaiting approval')
    const waiting = await show(queue, 'Model the doorway')
    assert.match(waiting, /1 unmet/)
    await click('[data-close-profile]')
  }

  return { desk, reviewed }
}
