const { dialog } = require('electron')
const { once } = require('node:events')
const { existsSync } = require('node:fs')
const { join } = require('node:path')
const { setTimeout: wait } = require('node:timers/promises')
const assert = require('node:assert/strict')

// Run after smoke-projects so HOME, the Git identity and Games are disposable.
module.exports = async ({ profile, window, action, until, click, snapshot, evaluate, fill }) => {
  const open = dialog.showOpenDialog
  try {
    dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [join(profile, 'Games')] })
    await action('pickRoot')
  } finally {
    dialog.showOpenDialog = open
  }
  const other = (await action('create', { name: 'Moon', kind: 'workspace', description: '' }))
    .activeId
  const reload = async () => {
    const loaded = once(window.webContents, 'did-finish-load')
    window.webContents.reload()
    await loaded
    await until('document.querySelectorAll(".game-pages a").length === 9')
  }
  const page = (name) => click('.game-pages a[href$="/' + name + '"]')
  const rendered = (selector) => until('!!document.querySelector(' + JSON.stringify(selector) + ')')
  const switchGame = async (name) => {
    await click('.game-identity')
    await rendered('.game-picker[open]')
    await evaluate(
      'Array.from(document.querySelectorAll("button.game-option")).find(b => b.innerText.trim() === ' +
        JSON.stringify(name) +
        ').click()',
    )
    await until(
      'document.querySelector(".game-identity strong")?.textContent === ' + JSON.stringify(name),
    )
  }
  const fits = async (label) => {
    for (const width of [680, 1024, 1440]) {
      window.setContentSize(width, width === 680 ? 620 : 900)
      await wait(125)
      const dims = await evaluate(
        `Array.from(document.querySelectorAll("main,.game-content,.game-sidebar")).map(e=>[e.className,e.clientWidth,e.scrollWidth])`,
      )
      assert.ok(
        dims.every(([, client, scroll]) => scroll <= client + 1),
        label + ' at ' + width + ' ' + JSON.stringify(dims),
      )
      if (label.startsWith('Staffing')) {
        const fitsButtons = await evaluate(`(() => {
          const buttons = Array.from(document.querySelectorAll('[data-staff-manage]'))
          return buttons.length === 8 && buttons.every((button) => {
            const text = document.createRange()
            text.selectNodeContents(button.firstChild)
            return text.getClientRects().length === 1 && button.scrollWidth <= button.clientWidth
          })
        })()`)
        assert.ok(fitsButtons, 'Manage button wraps or clips at width ' + width)
      }
    }
  }
  await reload()
  await rendered('.office canvas')
  await require('./smoke-navigation.cjs')({ window, page, rendered, evaluate, until })
  await fits('Empty task workspace')
  await page('game-build')
  await rendered('[data-game-build] h1')
  await rendered('header button[aria-label="Forward"]:disabled')
  await until('document.title === "Moon · Game Build · AI Studio"')
  await click('[data-build-tab="milestones"]')
  assert.equal(await evaluate('document.querySelectorAll("[data-foundation]").length'), 2)
  assert.equal(await evaluate('document.querySelectorAll("[data-game-build] dd").length'), 0)
  await click('.build-milestone > summary')
  await rendered('.build-milestone:not([open])')
  await click('.build-milestone > summary')
  await click('[data-foundation="art"] summary')
  await rendered('[data-foundation="art"][open] .build-brief p')
  await require('./smoke-milestones.cjs').exercise({
    id: other, click, rendered, until, evaluate, reload, fits, fill, snapshot,
  })
  await reload()
  await rendered('.game-pages [aria-label="Game Build"][aria-current="page"]')
  await click('nav a[href="/projects"]')
  await click('a[href="/projects/new"]')
  await fill('project-name', 'Hollow Keep')
  await click('[data-next-step]')
  await fill('overview-genre', 'Action RPG')
  await fill('overview-perspective', 'Third person')
  await fill('overview-artStyle', 'Stylised')
  await fill('overview-worldType', 'Open world')
  await fill('overview-multiplayer', 'Single player')
  await fill('overview-platform', 'PC')
  await fill('project-description', 'Reclaim a lost kingdom with the help of a travelling companion.')
  await fits('Game overview')
  await snapshot('game-overview')
  await click('[data-next-step]')
  await rendered('[data-wizard-step="3"]')
  await until('document.querySelector("[data-staff-count]")?.textContent==="16"')
  await fits('Staffing')
  await snapshot('staffing')
  await click('[data-staff-remove="Engineering"]')
  assert.equal(await evaluate('document.querySelector("[data-staff-count]").textContent'), '15')
  await click('[data-staff-add="Engineering"]')
  await click('[data-staff-manage="Engineering"]')
  await rendered('[data-staff-lead="Engineering"]')
  await evaluate(`(() => {
    const select = document.querySelector('[data-staff-lead="Engineering"]')
    select.selectedIndex = 1
    select.dispatchEvent(new Event('change',{ bubbles:true }))
  })()`)
  await fits('Staffing editor')
  await snapshot('staffing-editor')
  await click('[data-next-step]')
  await rendered('[data-wizard-step="4"]')
  await click('[data-previous-step]')
  await until('document.querySelector("[data-staff-count]")?.textContent==="16"')
  await click('[data-next-step]')
  await rendered('input[value=create]:checked')
  await rendered('input[value=private]:checked')
  await fill('setup-owner', 'example')
  await snapshot('workspace-setup')
  assert.equal(await evaluate('document.querySelectorAll("input[name=roadmap]").length'), 0)
  assert.equal(await evaluate('document.querySelector("#setup-branch").value'), 'develop')
  await click('[data-next-step]')
  await until('document.querySelector("[data-review-staffing]")?.innerText.includes("16 employees")')
  await snapshot('workspace-review')
  await click('[data-create-project]')
  await rendered('[data-select-project]')
  const library = await action('refresh')
  const game = library.projects.find((p) => p.id === library.activeId)
  assert.equal(game.name, 'Hollow Keep')
  assert.equal(game.gitIssue, null)
  assert.equal(game.setupStep, 'remote')
  assert.equal(game.setup.visibility, 'private')
  await click('[data-skip-setup]')
  await until('!document.querySelector("[data-resume-setup]")')
  assert.equal((await action('refresh')).projects.find((p) => p.id === game.id).setupStep, 'done')
  await click('[data-select-project]')
  await rendered('.game-content .office canvas')
  await click('.rail-toggle')
  await rendered('[data-collapsed=true]')
  await page('game-build')
  await until('document.title === "Hollow Keep · Game Build · AI Studio"')
  await click('.rail-toggle')
  await rendered('[data-collapsed=false]')
  await rendered('[data-build-overview]')
  await fits('Build overview')
  await click('[data-build-tab="milestones"]')
  await fits('Game Build')
  assert.deepEqual(await evaluate('Array.from(document.querySelectorAll(".build-card strong"), el => el.textContent)'),
    ['Game Art Direction','Core Gameplay Ideas'])
  await snapshot('game-build')
  await evaluate('document.querySelector(".build-card summary").focus()')
  await until('document.activeElement.matches(".build-card summary")')
  for (const type of ['keyDown', 'keyUp']) window.webContents.sendInputEvent({type, keyCode:'Space'})
  await rendered('[data-foundation="art"][open]')
  await evaluate('document.querySelector(\'[data-foundation="gameplay"] summary\').focus()')
  await until('document.activeElement.matches(\'[data-foundation="gameplay"] summary\')')
  // Chromium uses the carriage return keypress for native summary activation.
  window.webContents.sendInputEvent({ type: 'keyDown', keyCode: 'Enter' })
  window.webContents.sendInputEvent({ type: 'char', keyCode: '\r' })
  window.webContents.sendInputEvent({ type: 'keyUp', keyCode: 'Enter' })
  await rendered('[data-foundation="gameplay"][open]')
  assert.deepEqual(await evaluate('Array.from(document.querySelectorAll(".build-card dd"), el => el.textContent)'),
    ['Stylised', 'Open world', 'Action RPG', 'Third person', 'Single player', 'PC'])
  await fits('Planning details')
  await snapshot('game-build-details')
  await click('.build-brief a')
  await rendered('.game-content [data-project-details]')
  console.log('Game Build passed: starter cards, game overview, keyboard, sidebar and reload')
  await require('./smoke-build.cjs')({ window, game, page, click, rendered, until, evaluate, fill, fits, reload, snapshot })
  await page('settings')
  await rendered('.game-content [data-project-details]')
  if (process.argv.includes('--game-only')) return
  await require('./smoke-team.cjs')({window, action, click, until, snapshot, evaluate, fill, page, rendered, fits, switchGame, reload, game, other})
  await page('studio')
  await rendered('.game-content .office canvas')
  await fits('Studio')
  await snapshot('workspace')
  await page('settings')
  await rendered('.game-content [data-project-details]')
  await fits('Project settings')
  await page('source-control')
  await until(
    'document.querySelector(".game-content")?.innerText.includes("Initialize Unreal game workspace")',
  )
  await fits('Source control')
  await snapshot('source-control')
  for (const [method, type] of [
    ['skills', 'read'],
    ['repository', 'status'],
  ]) {
    const result = await evaluate(
      'window.studio.' +
        method +
        '(' +
        JSON.stringify(other) +
        ',{type:' +
        JSON.stringify(type) +
        '})',
    )
    assert.equal(result.ok, false)
  }
  assert.equal(existsSync(join(game.root, 'Documentation', 'Roadmap')), false)
  assert.equal(await evaluate('document.querySelectorAll(".game-pages a[href*=roadmap]").length'), 0)
  await click('.rail-toggle')
  await rendered('[data-collapsed=true]')
  const saved = await evaluate('window.studio.workspace(' + JSON.stringify(game.id) + ',null)')
  assert.deepEqual(saved, { collapsed: true, page: 'source-control' })
  await switchGame('Moon')
  await rendered('[data-game-build] h1')
  await rendered('header button[aria-label="Back"]:disabled')
  await rendered('header button[aria-label="Forward"]:disabled')
  await until('document.title === "Moon · Game Build · AI Studio"')
  await click('[data-build-tab="milestones"]')
  assert.equal(await evaluate('document.querySelectorAll("[data-foundation]").length'), 2)
  assert.equal(await evaluate('document.querySelectorAll("[data-game-build] dd").length'), 0)
  await rendered('[data-collapsed=false]')
  await switchGame('Hollow Keep')
  await rendered('.game-pages a[href$="/source-control"][aria-current="page"]')
  await reload()
  await rendered('[data-collapsed=true] .game-pages a[href$="/source-control"][aria-current="page"]')
  await require('./smoke-skills.cjs').review({
    game, evaluate, page, click, rendered, until, snapshot, reload, fill, window,
  })
  await click('.project-switcher button')
  await until('document.querySelector(".project-switcher a").textContent==="No project open"')
  await action('remove', { id: game.id })
  await action('remove', { id: other })
  await action('resetRoot')
  window.setContentSize(1120, 850)
  console.log('Game workspace smoke passed including setup, Git, navigation and reload')
}
