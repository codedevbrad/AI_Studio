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
  const worker = id => '[data-active-workers] [data-worker-session="' + id + '"]'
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

  async function outcome(id, expected) {
    const cell = row(id) + ' .ops-percent'
    await show(cell + ' span')
    assert.equal(await evaluate(find(cell + ' span') + '.innerText.trim()'), expected)
    if (expected === '100%') await show(cell + ' progress[aria-label="Session completion"][value="100"]')
    if (!expected.endsWith('%')) assert.equal(await evaluate('!!' + find(cell + ' progress')), false)
  }

  async function recovery(send, output) {
    const { sessionId } = send('start', 'Compare palette options.', { outputs: [output] })
    send('progress', 'Checked the first sample.', { progress: 31 })
    const paused = send('interrupt', 'Lost contact before confirming the palette.')
    const stop = { type: 'request-stop', sessionId, lastEventId: paused.eventId }
    assert.equal((await call('controlSession', stop, randomUUID())).ok, false)
    assert.equal((await call('controlSession', { ...stop, lastEventId: randomUUID() })).ok, false)
    await open('[data-work-current]')
    await filter('attention')
    await select(sessionId)
    await until(find(row(sessionId)) + '?.textContent.includes("Interrupted")')
    await outcome(sessionId, '31%')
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
    await page('studio')
    await show(worker(sessionId) + ' [data-worker-state="Stop pending"]')
    await page('operations')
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
    await show(row(sessionId) + ' [data-state="Cancelled"]')
    await outcome(sessionId, '31%')
    return sessionId
  }

  async function active(sessionId, previous, send, rendered) {
    await page('studio')
    const current = worker(sessionId)
    await show(current + ' [data-worker-state="Working"]')
    await until(find(current) + '?.textContent.includes("45%")')
    assert.equal(await evaluate('!!' + find(worker(previous))), false)
    await open(current + ' [data-worker-focus="' + employeeId + '"]:enabled')
    await show('[data-occupant="' + employeeId + '"][aria-pressed=true]')
    await open(current + ' [data-worker-profile="' + employeeId + '"]:enabled')
    await show('[data-profile="' + employeeId + '"]')
    await open('[data-close-profile]')
    await snapshot('active-worker')
    await open(current + ' [data-worker-task="' + task.id + '"]')
    await show('[data-task-row="' + task.id + '"]')
    await page('operations')
    await filter('open')
    await select(sessionId)
    await until(find(row(sessionId)) + '?.textContent.includes("45%")')
    assert.equal(await evaluate('!!' + find(row(previous))), false)
    await checkLayout(sessionId)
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
    await rendered('studio-worker-progress', missed, [current, '80%'], [current, 'Compared both lighting passes.'])
    await open(current + ' [data-worker-operation="' + sessionId + '"]')
    await show(row(sessionId) + '[aria-expanded=true]')
    await show(report(missed.eventId))
    await until(find(row(sessionId)) + '?.textContent.includes("80%")')
    await open('[data-op-task]')
    await show('[data-work-task="' + task.id + '"]')
    await show('[data-work-attempt="' + sessionId + '"]')
    // The task stays on screen for the owner's delivery and the reviewer's decision.
  }

  // Keep both progress bars and the longest reviewer label clear of the task title.
  async function checkLayout(sessionId) {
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
            label.offsetHeight < 28 && label.scrollWidth <= percent.width + 1)
        }
        return sizes
      } finally { parent.style.cssText = initial }
    })()`)
    assert.deepEqual(layout, [true, true, true])
  }

  async function checkStudioScroll() {
    const [window] = require('electron').BrowserWindow.getAllWindows()
    const original = window.getContentSize()
    const checklist = '.toolbar button[aria-pressed]'
    await show('[data-feed-event][data-unread=true] .sr-only')
    try {
      for (const [width, height] of [[1280, 820], [680, 640], [1104, 720]]) {
        window.setContentSize(width, height)
        await until('Math.abs(innerWidth - ' + width + ') <= 1')
        if (width === 1104) await open(checklist + '[aria-pressed="false"]')
        // Unread labels below the fold must not push out the document.
        // The compact game workspace may scroll to reveal its stacked panes.
        const checkFrame = async () => {
          const frame = await evaluate(`[document.scrollingElement, document.querySelector('main')]
            .map(el => [el.clientHeight, el.scrollHeight, el.scrollTop, el.scrollWidth - el.clientWidth])`)
          for (const [visible, total, y, xOverflow] of frame)
            assert.ok(total <= visible + 1 && y === 0 && xOverflow <= 1, width + 'px Studio ' + JSON.stringify(frame))
        }
        await evaluate('document.querySelector("[data-feed-list]").scrollTop = 0')
        await checkFrame()
        await evaluate('document.querySelector("[data-feed-event]").focus()')
        for (const type of ['keyDown', 'keyUp']) window.webContents.sendInputEvent({ type, keyCode: 'End' })
        await until('document.activeElement === Array.from(document.querySelectorAll("[data-feed-event]")).at(-1)')
        await until('document.querySelector("[data-feed-list]").scrollTop > 0')
        await checkFrame()
      }
      await open(checklist + '[aria-pressed="true"]')
    } finally {
      window.setContentSize(...original)
    }
  }

  async function closed(owner, { review, evidence, changes, resubmission, estimate }, path) {
    await open('[data-work-session="' + owner.sessionId + '"]')
    const evidenceText = find(report(evidence.eventId)) + '?.textContent.includes(' + JSON.stringify(path) + ')'
    await show('[data-op-task]')
    await until(evidenceText)
    assert.ok(await evaluate(find(report(estimate.eventId)) + '?.textContent.includes("96%")'))
    await filter('closed')
    // Both review rounds are visible on the same task after it passes.
    // The first decision must not follow the current task stage.
    await outcome(owner.sessionId, '100%')
    await outcome(resubmission.sessionId, '100%')
    await outcome(changes.sessionId, 'Changes requested')
    await outcome(review.sessionId, 'Passed')
    await checkLayout(changes.sessionId)
    await snapshot('operations-outcomes')
    await select(review.sessionId)
    await until(find('[data-operations]') + '?.textContent.includes("Contrast meets the visibility criterion.")')
    assert.equal((await detail(review.sessionId)).command, 'review-passed')
    assert.equal(await evaluate('!!' + find('[data-op-stop]')), false)
    await snapshot('operations-closed')
    await page('studio')
    await until(find('[data-active-workers] [role=status]') + '?.textContent.includes("No active workers")')
    assert.equal(await evaluate('!!document.querySelector("[data-worker-session]")'), false)
    await checkStudioScroll()
    await page('operations')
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
