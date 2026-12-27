const assert = require('node:assert/strict')
const { dialog } = require('electron')

// The caller provides a disposable game with a staffed review and no active filters.
module.exports = async ({
  api,
  click,
  rendered,
  until,
  fill,
  choose,
  evaluate,
  fits,
  snapshot,
  view,
  assigned,
  featureId,
}) => {
  const read = async () => (await api('tasks')).snapshot
  const start = await read()
  const task = start.tasks.find((t) => t.id === assigned)
  const open = '[data-open-task="' + assigned + '"]'
  const current = '[data-task-row="' + assigned + '"] '
  await view('reviews')
  await rendered('[data-task-reviews] ' + open)
  await until('document.querySelector("[data-tasks-total]").textContent.startsWith("2 of 2 ")')
  await fits('Review queue')
  await snapshot('tasks-reviews')
  await click(open)
  await rendered(current + '[data-review-kind="Submitted"]')
  const stage = async (to, reason) => {
    await click(current + '[data-workflow]')
    await choose('workflow-to', to)
    await rendered('[data-save-workflow]:disabled')
    await fill('workflow-reason', reason)
    await rendered('[data-save-workflow]:enabled')
    await click('[data-save-workflow]')
    await rendered(current + '[data-task-status="' + to + '"]')
  }
  await stage('In progress', 'Move the ladder away from the door.')
  await stage(
    'Internal review',
    'Ladder shifted by 40 cm. Door clearance measured in the blockout.',
  )
  await stage('Awaiting approval', 'Clearance checked against the layout plan.')
  await rendered(current + '[data-review-kind="Review passed"]')
  await fits('Review detail')
  await evaluate('document.querySelector("[data-review-record]").scrollIntoView({block:"center"})')
  await snapshot('task-evidence')
  const pending = await read()
  const original = dialog.showMessageBox
  const prompts = []
  try {
    dialog.showMessageBox = async (...args) => {
      prompts.push(args.at(-1))
      return { response: prompts.length === 1 ? 0 : 1 }
    }
    await click(current + '[data-workflow]')
    await fill('workflow-reason', 'Accept the tower blockout. Playtest separately.')
    await click('[data-save-workflow]')
    await rendered('[data-workflow-editor] [role="alert"]')
    assert.deepEqual(await read(), pending)
    await click('[data-save-workflow]')
    await rendered(current + '[data-task-status="Completed"]')
    assert.equal(prompts.length, 2)
    for (const prompt of prompts) {
      assert.ok(prompt.message.includes(task.title))
      for (const text of [
        'Ladder shifted',
        'Clearance checked',
        'Accept the tower',
        task.assignment.reviewerName,
      ])
        assert.ok(prompt.detail.includes(text))
      assert.equal(prompt.defaultId, 0)
    }
  } finally {
    dialog.showMessageBox = original
  }
  const done = await read()
  assert.deepEqual(
    done.history.filter((e) => e.taskId === assigned && e.review).map((e) => e.review.kind),
    ['Approved', 'Review passed', 'Submitted', 'Changes requested', 'Submitted'],
  )
  assert.equal(done.tasks.find((t) => t.id === assigned).assignment, null)
  await click('[data-tasks-back]')
  await rendered('[data-task-reviews]')
  const preview = async () => {
    await click('[data-tasks-plan]')
    await choose('task-plan-feature', featureId)
    await rendered('#task-plan-prompt')
    await fill('task-plan-json', '[{"title":"Already done","status":"Completed"}]')
    await click('[data-preview-plan]')
    await rendered('[data-plan-error]')
    await fill(
      'task-plan-json',
      JSON.stringify([
        {
          title: 'Measure footsteps on wood',
          description: 'Compare the audible radius on three surfaces.',
          category: 'Audio',
          effortMinutes: 40,
          criteria: ['Log the radius on each surface'],
        },
        { title: 'Optional cave echo', category: 'Audio' },
        {
          title: 'Compare walking and running',
          category: 'Gameplay',
          priority: 'High',
          subtasks: ['Set up the test room'],
        },
      ]),
    )
    await click('[data-preview-plan]')
    await rendered('[data-plan-select="2"]')
    await click('[data-plan-select="1"]')
  }
  await preview()
  await fits('Codex plan')
  await snapshot('task-plan-preview')
  await click('[data-cancel-plan]')
  await until('!document.querySelector("[data-task-plan-dialog]")')
  assert.deepEqual(await read(), done)
  await preview()
  await click('[data-accept-plan]')
  await rendered('[data-task-list-row]')
  const accepted = await read()
  assert.equal(accepted.version, done.version + 1)
  assert.equal(accepted.tasks.length, done.tasks.length + 2)
  assert.deepEqual(
    accepted.tasks.slice(-2).map((t) => [t.featureId, t.title, t.status, t.assignment]),
    [
      [featureId, 'Measure footsteps on wood', 'Planning', null],
      [featureId, 'Compare walking and running', 'Backlog', null],
    ],
  )
  console.log(
    'Review and plan passed: evidence, feedback, resubmission, cancellation, technical approval, invalid preview, subset acceptance',
  )
}
