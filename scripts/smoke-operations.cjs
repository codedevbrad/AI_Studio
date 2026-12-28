const assert = require('node:assert/strict')
const { randomUUID } = require('node:crypto')

const find = selector => 'document.querySelector(' + JSON.stringify(selector) + ')'
const row = id => '[data-op-session="' + id + '"]'
const report = id => '[data-work-report="' + id + '"]'

// Use actual game navigation and the same reporter as Task details. A pending
// request must leave the employee and the declared output reserved.
module.exports = ({ game, task, action, employeeId, call, evaluate, until, show, click, page, snapshot }) => {
  const open = async selector => {
    await show(selector)
    await click(selector)
  }
  const filter = value => open('[data-op-filter="' + value + '"]')
  const detail = async sessionId => {
    const reply = await call('workSessions', { type: 'detail', sessionId })
    assert.equal(reply.ok, true, reply.error)
    return reply.session
  }
  const select = async id => {
    await show(row(id))
    await click(row(id))
    await show('[data-op-task]')
  }

  async function recovery(send, output) {
    const { sessionId } = send('start', 'Compare palette options.', { outputs: [output] })
    const paused = send('interrupt', 'Lost contact before confirming the palette.')
    const stop = { type: 'request-stop', sessionId, lastEventId: paused.eventId }
    assert.equal((await call('controlSession', stop, randomUUID())).ok, false)
    assert.equal((await call('controlSession', { ...stop, lastEventId: randomUUID() })).ok, false)
    await open('[data-work-current]')
    await filter('attention')
    await select(sessionId)
    await until(find(row(sessionId)) + '?.textContent.includes("Interrupted")')
    await open('[data-op-stop]:enabled')
    await show('[data-op-pending]')
    const pending = await detail(sessionId)
    assert.equal(pending.command, 'request-stop')
    assert.ok(pending.stopRequestedAt)
    assert.equal(pending.ended, null)
    assert.equal(pending.state, 'Interrupted')
    const release = { type: 'release', sessionId, lastEventId: pending.lastEventId }
    assert.equal((await call('controlSession', release)).ok, false)
    // Return from the historical tab to test catch-up when a view remounts.
    await open('[data-work-history]')
    await show('[data-history-empty]')
    await open('[data-work-current]')
    await select(sessionId)
    await show('[data-op-pending]')
    await snapshot('operations-pending')
    await open('[data-op-confirm]')
    await open('[data-op-release]:enabled')
    await until('!' + find('[data-op-pending]'))
    const released = await detail(sessionId)
    assert.equal(released.state, 'Cancelled')
    assert.ok(released.ended)
    assert.equal(released.taskStatus, 'In progress')
    return sessionId
  }

  async function active(sessionId, previous, send, rendered) {
    await page('team')
    await page('operations')
    await filter('open')
    await select(sessionId)
    await until(find(row(sessionId)) + '?.textContent.includes("45%")')
    assert.equal(await evaluate('!!' + find(row(previous))), false)
    // The progress bar and its percentage must stay clear of the title
    // at both the narrow and full-width container breakpoints.
    const layout = await evaluate(`(() => {
      const button = document.querySelector('${row(sessionId)}')
      const parent = button.closest('[data-operations]')
      const initial = parent.style.cssText
      const sizes = []
      try {
        for (const width of [560, 860, 1120]) {
          parent.style.containerType = 'inline-size'
          parent.style.width = width + 'px'
          const info = button.querySelector('.ops-work').getBoundingClientRect()
          const percent = button.querySelector('.ops-percent').getBoundingClientRect()
          const label = button.querySelector('.ops-percent span')
          sizes.push((percent.left >= info.right || percent.top >= info.bottom) &&
            label.offsetHeight < 28 && label.offsetWidth <= button.clientWidth)
        }
        return sizes
      } finally { parent.style.cssText = initial }
    })()`)
    assert.deepEqual(layout, [true, true, true])
    const progress = send('progress', 'Checked dusk.', { progress: 72 })
    await rendered('operations-progress', progress,
      [row(sessionId) + '[aria-expanded="true"]', '72%'], [report(progress.eventId), 'Checked dusk.'],
      ['[data-op-filter="open"][aria-pressed="true"]'])
    await snapshot('operations-active')
    await open('[data-op-desk]')
    await show('[data-occupant="' + employeeId + '"][aria-pressed="true"]')
    // Commit while Operations is unmounted. The first render on return
    // must include the missed update without a manual refresh.
    const missed = send('progress', 'Compared both lighting passes.', { progress: 80 })
    await page('operations')
    await select(sessionId)
    await show(report(missed.eventId))
    await until(find(row(sessionId)) + '?.textContent.includes("80%")')
    await open('[data-op-task]')
    await show('[data-work-task="' + task.id + '"]')
    await show('[data-work-attempt="' + sessionId + '"]')
    // The task stays on screen for the owner's delivery and the reviewer's decision.
  }

  async function closed(owner, review, evidence, path) {
    await open('[data-work-session="' + owner.sessionId + '"]')
    const evidenceText = find(report(evidence.eventId)) + '?.textContent.includes(' + JSON.stringify(path) + ')'
    await show('[data-op-task]')
    await until(evidenceText)
    await filter('closed')
    await show(row(owner.sessionId))
    await show(row(review.sessionId))
    await select(review.sessionId)
    await until(find('[data-operations]') + '?.textContent.includes("Contrast meets the visibility criterion.")')
    assert.equal((await detail(review.sessionId)).command, 'review-passed')
    assert.equal(await evaluate('!!' + find('[data-op-stop]')), false)
    await snapshot('operations-closed')
    await open('[data-work-history]')
    await show('[data-history-empty]')
    assert.equal(await evaluate('!!' + find(row(owner.sessionId))), false)

    const next = await action('create', { kind: 'plan', name: 'Other fixture', description: '' })
    assert.notEqual(next.activeId, game)
    assert.deepEqual((await call('workSessions', { type: 'list' }, next.activeId)).sessions, [])
    const query = { type: 'detail', sessionId: owner.sessionId }
    assert.equal((await call('workSessions', query, next.activeId)).ok, false)
    assert.equal((await call('workSessions', query)).ok, false)
    await action('select', { id: game })
    assert.equal((await detail(owner.sessionId)).taskStatus, 'Awaiting approval')
    console.log('Operations passed for stop requests, recovery, desk and task links, history and game isolation.')
  }

  return { recovery, active, closed }
}
