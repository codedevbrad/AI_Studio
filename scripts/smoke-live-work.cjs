const assert = require('node:assert/strict')

// Use the monotonic clock shared by the two Node processes. The report timestamp
// starts after SQLite commits, excluding the CLI startup and including its exit.
// Check layout as well as the exact new record. The hidden test window can
// throttle requestAnimationFrame, so observe the view's actual DOM mutations.
module.exports = function liveChecks({ evaluate, click, show, until, snapshot, task, reviewerId }) {
  const timings = {}
  const targetMs = 1000
  async function rendered(label, receipt, ...expected) {
    await evaluate(`new Promise((resolve, reject) => {
      const tests = ${JSON.stringify(expected)}
      function visible([selector, text]) {
        const node = document.querySelector(selector)
        return node?.checkVisibility() && node.getBoundingClientRect().height > 0 &&
          (!text || node.textContent.includes(text))
      }
      function check() {
        if (!tests.every(visible)) return
        observer.disconnect()
        clearTimeout(timer)
        resolve(true)
      }
      const observer = new MutationObserver(check)
      const timer = setTimeout(() => {
        observer.disconnect()
        reject(new Error('Live update timed out for ' + JSON.stringify(tests.filter(test => !visible(test)))))
      }, 5000)
      observer.observe(document.body, { subtree: true, attributes: true, childList: true, characterData: true })
      check()
    })`)
    const elapsed = Number(process.hrtime.bigint() - BigInt(receipt.committedAtNs)) / 1e6
    assert.ok(elapsed >= 0)
    timings[label] = Number(elapsed.toFixed(2))
    console.log(JSON.stringify({ check: 'studio-commit-to-view', label, ms: timings[label], targetMs }))
  }

  const row = '[data-task-row="' + task.id + '"] '
  const panel = row + '[data-work-task="' + task.id + '"] '
  const attempt = id => panel + '[data-work-attempt="' + id + '"]'
  const event = id => panel + '[data-work-report="' + id + '"]'
  const stage = name => row + '[data-task-status="' + name + '"]'

  async function taskFlow(send, owner, path) {
    await show(stage('In progress'))
    const expanded = attempt(owner.sessionId) + '[aria-expanded="true"]'
    await show(attempt(owner.sessionId))
    await click(attempt(owner.sessionId))
    await show(expanded)
    const progress = send('progress', 'Final check before delivery.', { progress: 92 })
    await rendered('task-progress', progress, [expanded, '92%'], [event(progress.eventId)])

    const input = '[data-task-editor][open] #task-title'
    await click(row + '[data-edit-task="' + task.id + '"]')
    await show(input)
    const draft = 'Unsaved local title'
    await evaluate(`(() => {
      const input = document.querySelector('${input}')
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(input, '${draft}')
      input.dispatchEvent(new Event('input', { bubbles: true }))
    })()`)
    await show('[data-save-task]:enabled')
    const checked = send('checklist', 'The path was visible at dawn and dusk.', { criteria: [1] })
    await rendered('task-draft-conflict', checked, [input], ['[data-task-conflict]'], ['[data-save-task]:disabled'])
    assert.equal(await evaluate('document.querySelector(' + JSON.stringify(input) + ').value'), draft)
    await snapshot('task-draft-conflict')
    await click('[data-task-editor] .task-footer button[type="button"]')
    await until('!document.querySelector("[data-task-editor]")')
    await show(row + '[data-task-checked="true"]')
    await show(attempt(owner.sessionId))
    if (!(await evaluate('!!document.querySelector(' + JSON.stringify(expanded) + ')')))
      await click(attempt(owner.sessionId))
    await show(event(checked.eventId))
    // The checklist reports 100%. Record a later estimate that must remain
    // in history without overriding the completed submission.
    const estimate = send('progress', 'Writing up the comparison.', { progress: 96 })
    const evidence = send('evidence', 'Recorded the comparison.', { files: [path] })
    await rendered('task-evidence', evidence, [expanded], [event(evidence.eventId), path])
    const submission = send('submit', 'Submitted the palette review.', { reportIds: [evidence.eventId] })
    await rendered('task-submission', submission, [stage('Internal review')],
      [row + '[data-review-kind="Submitted"]'], [attempt(owner.sessionId), '100%'])
    const first = send('start', 'Reviewing both lighting conditions.', {}, reviewerId)
    assert.notEqual(first.sessionId, owner.sessionId)
    await rendered('task-reviewer', first, [attempt(first.sessionId), 'Reviewer'])
    const changes = send('review', 'Clarify the dusk comparison.', { decision: 'changes' }, reviewerId)
    assert.equal(changes.status, 'In progress')

    // The second owner attempt submits evidence without any percentage.
    send('start', 'Clarifying the comparison.')
    const revised = send('evidence', 'Added the dusk comparison.', { files: [path] })
    const resubmission = send('submit', 'Ready for another review.', { reportIds: [revised.eventId] })
    const review = send('start', 'Reviewing the revision.', {}, reviewerId)
    const findings = 'Contrast meets the visibility criterion.'
    const pass = send('review', findings, { decision: 'pass' }, reviewerId)
    assert.equal(pass.status, 'Awaiting approval')
    await rendered('task-approval-gate', pass, [stage('Awaiting approval')],
      [row + '[data-review-kind="Review passed"]', findings], [attempt(review.sessionId), findings])
    return { evidence, review, changes, resubmission, estimate }
  }

  function verify() {
    console.log(JSON.stringify({ check: 'studio-live-updates', timings, unit: 'ms', targetMs }))
    for (const [label, elapsed] of Object.entries(timings))
      assert.ok(elapsed < targetMs, label + ' took ' + elapsed + ' ms')
  }

  return { rendered, taskFlow, verify }
}
