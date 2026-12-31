const assert = require('node:assert/strict')

module.exports = async ({
  window,
  game,
  page,
  click,
  rendered,
  until,
  evaluate,
  fill,
  fits,
  reload,
  snapshot,
}) => {
  const read = () =>
    evaluate(
      '(async()=> (await window.studio.gameBuild(' +
        JSON.stringify(game.id) +
        ',{type:"read"})).build)()',
    )
  const choose = (id, value) =>
    evaluate(`(() => {
    const input = document.getElementById(${JSON.stringify(id)})
    input.value = ${JSON.stringify(value)}
    input.dispatchEvent(new Event('change', {bubbles:true}))
  })()`)
  await page('game-build')
  await rendered('[data-build-overview]')
  await click('[data-build-tab="milestones"]')
  const initial = await read()
  require('./smoke-milestones.cjs').assertDefaults(initial)
  const milestone = initial.milestones[1]
  await click('[data-milestone="' + milestone.id + '"]')
  await click('[data-new-feature]')
  await rendered('#build-title')
  await fill('build-title', 'Hearing')
  await fill('build-description', 'Track nearby footsteps.')
  await choose('build-category', 'Artificial Intelligence')
  await choose('build-status', 'In progress')
  await click('[data-save-build]')
  await rendered('[data-feature-row]')
  const created = await read()
  const feature = created.features.find((f) => f.title === 'Hearing')
  assert.equal(feature.milestoneId, milestone.id)
  assert.equal(feature.category, 'Artificial Intelligence')
  assert.equal(feature.status, 'In progress')
  const inspect = '[data-open-feature="' + feature.id + '"]'
  await click(inspect)
  await rendered('[data-feature-details]')
  await click('[data-detail-edit]')
  await rendered('#build-title')
  await fill('build-title', 'Zombie hearing')
  await click('[data-save-build]')
  await until('document.querySelector("[data-feature-details] h2")?.textContent==="Zombie hearing"')
  await fits('Feature editor')
  await snapshot('feature-details')
  await require('./smoke-tasks.cjs')({
    window, game, feature, rendered, until, click, evaluate, fill, choose, snapshot, fits,
  })
  await reload()
  await rendered('[data-game-build] h1')
  await click('[data-build-tab="milestones"]')
  const restored = await read()
  assert.equal(restored.features.find((f) => f.id === feature.id).title, 'Zombie hearing')
  assert.equal(restored.features.length, initial.features.length + 1)
  await click('[data-milestone="' + milestone.id + '"]')
  await click(inspect)
  await rendered('[data-task-status="Planning"]')
  await rendered('[data-task-checked="true"]')
  await click('[data-new-revision]')
  await fill('revision-title', 'Adjust door attenuation')
  assert.equal(await evaluate("document.querySelector('[data-save-revision]').disabled"), true)
  await fill('revision-reason', 'Do not apply a second penalty for the frame.')
  await fill('revision-check', 'Manual corridor test still pending.')
  await choose('revision-kind', 'Fix')
  await until('document.querySelector("#revision-employee")?.options.length === 17')
  await until('document.querySelector("#revision-commit")?.options.length > 1')
  const credit = await evaluate('document.querySelector("#revision-employee").options[1].value')
  const commit = await evaluate('document.querySelector("#revision-commit").options[1].value')
  await choose('revision-employee', credit)
  await choose('revision-commit', commit)
  await click('#revision-independent')
  await click('[data-save-revision]')
  await rendered('[data-revision="1"]')
  await click('[data-build-tab="timeline"]')
  await rendered('[data-revision="1"]')
  await click('[data-revision="1"]')
  await rendered('[data-revision-detail]')
  const entry = (await read()).revisions[0]
  assert.equal(entry.milestoneTitle, null)
  assert.equal(entry.kind, 'Fix')
  assert.equal(entry.employeeId, credit)
  assert.ok(entry.employeeName)
  assert.equal(entry.commit, commit)
  const bad = {
    type: 'revision',
    version: (await read()).version,
    value: {
      title: 'Unverified commit',
      featureId: feature.id,
      reason: 'Reject an invented hash',
      verification: '',
      independent: false,
      employeeId: null,
      commit: 'f'.repeat(40),
      paths: [],
      kind: 'Fix',
    },
  }
  const failed = await evaluate(
    'window.studio.gameBuild(' + JSON.stringify(game.id) + ',' + JSON.stringify(bad) + ')',
  )
  assert.equal(failed.ok, false)
  assert.equal((await read()).revisions.length, 1)
  assert.equal(entry.featureId, feature.id)
  await fits('Game timeline')
  await snapshot('game-timeline')
  await click('[data-build-tab="overview"]')
  await rendered('[data-overview-revision="1"]')
  await fits('Overview with activity')
  await snapshot('game-progress')
  await click('[data-independent-work]')
  await rendered('[data-revision="1"]')
  await click('[data-build-tab="categories"]')
  await rendered('[data-build-categories]')
  assert.equal(
    await evaluate('document.querySelectorAll("[data-build-categories] [data-category]").length'),
    10,
  )
  await click('[data-category="Artificial Intelligence"]')
  await rendered('[data-feature-result="' + feature.id + '"]')
  await choose('build-filter-status', 'Done')
  await until('!document.querySelector("[data-feature-result]")')
  await choose('build-filter-status', 'In progress')
  await rendered('[data-feature-result="' + feature.id + '"]')
  await fits('Feature filters')
  await click('[data-feature-result="' + feature.id + '"]')
  await click('[data-feature-details] button')
  await rendered('#build-filter-status')
  assert.equal(
    await evaluate('document.querySelector("#build-filter-status").value'),
    'In progress',
  )
  await require('./smoke-game-files.cjs')({
    game,
    feature,
    page,
    click,
    rendered,
    until,
    evaluate,
    fill,
    fits,
    reload,
    snapshot,
    choose,
  })
  await require('./smoke-previews.cjs')({
    game,
    choose,
    page,
    until,
    rendered,
    click,
    evaluate,
    fits,
    snapshot,
  })
  await require('./smoke-scenes.cjs')({
    game, feature, page, click, rendered, until, evaluate, fill, choose, read, fits, snapshot, reload,
  })
  const { dialog } = require('electron')
  const { readFileSync, readdirSync } = require('node:fs')
  const { join } = require('node:path')
  const records = () =>
    readdirSync(join(game.root, 'Documentation')).filter((n) => n.startsWith('Game-Build-'))
  const confirm = dialog.showMessageBox
  try {
    await page('game-build')
    await rendered('[data-export-build]')
    dialog.showMessageBox = async () => ({ response: 0 })
    await click('[data-export-build]')
    await rendered('[data-export-note]')
    assert.equal(records().length, 0)
    dialog.showMessageBox = async () => ({ response: 1 })
    await click('[data-export-build]')
    await until('document.querySelector("[data-export-note]")?.innerText.startsWith("Saved")')
    assert.equal(records().length, 1)
    const text = readFileSync(join(game.root, 'Documentation', records()[0]), 'utf8')
    assert.ok(text.includes(commit) && text.includes('Zombie hearing'))
    assert.ok(text.includes('Noise.md') && text.includes(entry.employeeName))
  } finally {
    dialog.showMessageBox = confirm
  }
  console.log(
    'Game handoff passed: project employee, verified history, cancellation and new Markdown',
  )
  await require('./smoke-board.cjs')({
    window, game, page, click, rendered, until, evaluate, fill, fits, reload, snapshot, choose,
  })
  if (process.argv.includes('--game-only')) {
    await require('./smoke-game-scale.cjs')({
      game,
      page,
      click,
      rendered,
      until,
      evaluate,
      fits,
      snapshot,
      reload,
      window,
    })
  }
  console.log('Game Build passed: milestone, typed feature, edit, SQLite reload')
}
