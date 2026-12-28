// Runs only against the separate fixture bundle and a disposable project.
const assert = require('node:assert/strict')
const { dialog } = require('electron')

module.exports = async function offlineReview({
  call,
  evaluate,
  click,
  show,
  employeeId,
  snapshot,
}) {
  const select = async (type) => evaluate('window.studio.provider(' + JSON.stringify(type) + ')')
  const confirm = dialog.showMessageBox
  let approved = false
  let prompts = 0
  try {
    const ready = await select({ type: 'check' })
    assert.deepEqual(ready.state.last.models, ['gpt-5.4'])
    assert.equal((await select({ type: 'set', mode: 'codex' })).ok, true)
    dialog.showMessageBox = async (_window, options) => {
      assert.equal(options.title, 'Codex live review')
      assert.equal(options.defaultId, 0)
      assert.match(options.detail, /5 min/)
      prompts++
      return { response: approved ? 1 : 0 }
    }
    const prepare = async () => {
      await show('[data-live-prepare]:enabled')
      await click('[data-live-prepare]')
      await show('[data-live-start]:enabled')
    }
    await click('[data-brief-refresh]')
    await prepare()
    await snapshot('offline-preview')
    await click('[data-live-start]')
    await show('[data-live-error]')
    assert.deepEqual((await call('liveReview', { type: 'read' })).runs, [])
    approved = true
    await prepare()
    await click('[data-live-start]')
    await show('[data-live-state=running] [data-live-follow]')
    await click('[data-live-follow]')
    const seat = '[data-origin=live][data-run-state=running][data-occupant="' + employeeId + '"]'
    await show(seat)
    const id = await evaluate('document.querySelector(' + JSON.stringify(seat) + ').dataset.runId')
    const feed = '[data-run-links=feed] [data-linked-run="' + id + '"]'
    await show(feed)
    await click(feed)
    await show('[data-live-result]')
    assert.equal(
      await evaluate('document.querySelector("[data-live-result]").textContent'),
      'Offline fixture. Compare dusk contrast. <b>Plain text only',
    )
    assert.equal(await evaluate('document.querySelector("[data-live-result] b")===null'), true)
    await snapshot('offline-result')
    await click('[data-live-task]')
    await show('[data-brief-toggle]')
    await click('[data-brief-toggle]')
    await prepare()
    await click('[data-live-start]')
    await show('[data-live-stop]:enabled')
    await click('[data-live-stop]')
    await show('[data-live-state=cancelled]')
    assert.equal(prompts, 3)
    assert.deepEqual(
      (await call('liveReview', { type: 'read' })).runs.map((r) => r.state),
      ['cancelled', 'completed'],
    )
    console.log(
      'Offline Codex fixture passed confirmation, dismissal, start, desk, feed, inert output, retry and cancellation.',
    )
    await click('[data-live-task]')
    await show('[data-brief-toggle]')
    await click('[data-brief-toggle]')
    await show('[data-propose-run]:enabled')
  } finally {
    dialog.showMessageBox = confirm
    await select({ type: 'set', mode: 'manual' })
  }
}
