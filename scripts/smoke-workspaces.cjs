const { dialog } = require('electron')
const { once } = require('node:events')
const { readFileSync, writeFileSync } = require('node:fs')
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
    await until('document.querySelectorAll(".game-pages a").length === 6')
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
          return buttons.length === 12 && buttons.every((button) => {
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
  await page('inspiration')
  assert.equal(
    await evaluate('document.querySelector(".game-content").innerText.trim()'),
    'Inspiration & Thoughts',
  )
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
  await until('document.querySelector("[data-staff-count]")?.textContent==="12"')
  await fits('Staffing')
  await snapshot('staffing')
  await click('[data-staff-add="Engineering"]')
  await click('[data-staff-remove="Engineering"]')
  assert.equal(await evaluate('document.querySelector("[data-staff-count]").textContent'), '12')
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
  await until('document.querySelector("[data-staff-count]")?.textContent==="13"')
  await click('[data-next-step]')
  await rendered('input[value=create]:checked')
  await rendered('input[value=private]:checked')
  await fill('setup-owner', 'example')
  await snapshot('workspace-setup')
  await click('input[name="roadmap"][value="codex"]')
  await until('document.querySelector("[data-codex-prompt]")?.value.includes("Action RPG")')
  await click('input[name="roadmap"][value="unreal"]')
  await click('[data-next-step]')
  await until('document.querySelector("[data-review-staffing]")?.innerText.includes("13 employees")')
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
    ['gameRoadmap', 'read'],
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
  await page('roadmap')
  await until('document.querySelectorAll("[data-phase-id]").length === 12')
  await fits('Game roadmap')
  await snapshot('game-roadmap')
  await click('[data-game-check]')
  await rendered('[data-game-check]:checked')
  const file = join(game.root, 'Documentation', 'Roadmap', 'phase-01.md')
  assert.match(readFileSync(file, 'utf8'), /\[x\]/i)
  await click('[data-edit-phase]')
  await rendered('input[name=phase-title]')
  await evaluate('document.querySelector("input[name=phase-title]").id = "title-edit"')
  await fill('title-edit', 'First playable loop')
  await fits('Phase editor')
  await snapshot('game-editor')
  writeFileSync(
    file,
    readFileSync(file, 'utf8').replace(
      'Define the player fantasy',
      'External edit to player fantasy',
    ),
  )
  await evaluate('window.dispatchEvent(new Event("focus"))')
  await rendered('.phase-conflict')
  assert.equal(
    await evaluate('document.querySelector("input[name=phase-title]").value'),
    'First playable loop',
  )
  await click('.phase-conflict button')
  await click('[data-save-phase]')
  await until('document.querySelector("#road-phase-title")?.innerText === "First playable loop"')
  assert.match(readFileSync(file, 'utf8'), /External edit to player fantasy/)
  await click('[data-new-subphase]')
  await rendered('input[name=phase-title]')
  await evaluate('document.querySelector("input[name=phase-title]").id = "title-edit"')
  await fill('title-edit','Playtest feedback')
  await click('[data-save-phase]')
  await rendered('[data-phase="01.1"][aria-pressed=true]')
  const expectBranch = async (name, inherited) => {
    await until('document.querySelector(".road-meta .road-branch")?.textContent.includes(' + JSON.stringify(name) + ')')
    assert.equal(await evaluate('document.querySelector(".road-meta").innerText.includes("Inherited from parent")'), inherited)
  }
  const editBranch = async (name) => {
    await click('[data-edit-phase]')
    await rendered('input[list=phase-branches]')
    await evaluate('document.querySelector("input[list=phase-branches]").id = "branch-edit"')
    await fill('branch-edit', name)
    await click('[data-save-phase]')
    await rendered('.road-meta')
  }
  await expectBranch('phase-one', true)
  await editBranch('feature/feedback')
  await expectBranch('feature/feedback', false)
  await editBranch('')
  await expectBranch('phase-one', true)
  await click('[data-toggle-phase="01"]')
  await rendered('#children-01[hidden]')
  await click('[data-phase="01"]')
  await editBranch('updated-parent')
  await expectBranch('updated-parent', false)
  await click('[data-toggle-phase="01"]')
  await click('[data-phase="01.1"]')
  await expectBranch('updated-parent', true)
  await until('document.querySelector("#road-phase-title")?.innerText === "Playtest feedback"')
  await click('[data-phase-id="phase-02"]')
  await click('[aria-label="Move phase up"]')
  await until('document.querySelector("[data-phase]")?.dataset.phase === "02"')
  await rendered('#children-01 [data-phase="01.1"]')
  await click('.rail-toggle')
  await rendered('[data-collapsed=true]')
  const saved = await evaluate('window.studio.workspace(' + JSON.stringify(game.id) + ',null)')
  assert.deepEqual(saved, { collapsed: true, page: 'roadmap/phase-02' })
  await switchGame('Moon')
  await rendered('.game-content .project-page h1')
  assert.equal(
    await evaluate('document.querySelector(".game-content").innerText.trim()'),
    'Inspiration & Thoughts',
  )
  await rendered('[data-collapsed=false]')
  await page('roadmap')
  await rendered('[data-new-phase]')
  assert.equal(await evaluate('document.querySelectorAll("[data-phase-id]").length'), 0)
  await click('[data-new-phase]')
  await rendered('input[name=phase-title]')
  await evaluate('document.querySelector("input[name=phase-title]").id = "title-edit"')
  await fill('title-edit', 'First milestone')
  await click('[data-save-phase]')
  await until('document.querySelector("#road-phase-title")?.innerText === "First milestone"')
  const press = async (label) => {
    const target =
      'Array.from(document.querySelectorAll(".game-content button")).find(b => b.innerText.trim() === ' +
      JSON.stringify(label) +
      ' && !b.matches(":disabled"))'
    await until('!!' + target)
    await evaluate(target + '.click()')
    await wait(80)
  }
  await press('Mark complete')
  await rendered('[data-phase-id][data-state=Complete]')
  await press('Reopen')
  await rendered('[data-phase-id][data-state="In progress"]')
  await press('Archive')
  await rendered('[data-phase-id][data-state=Archived]')
  await press('Restore')
  await rendered('[data-phase-id][data-state=Planned]')
  await press('Delete')
  await press('Confirm deletion')
  await until('document.querySelectorAll("[data-phase-id]").length===0')
  await switchGame('Hollow Keep')
  await rendered('[data-phase-id="phase-02"][aria-pressed=true]')
  await reload()
  await rendered('[data-collapsed=true] [data-phase-id="phase-02"][aria-pressed=true]')
  await require('./smoke-skills.cjs').review({
    game, evaluate, page, click, rendered, until, snapshot, reload, fill, window,
  })
  await click('.project-switcher button')
  await until('document.querySelector(".project-switcher a").textContent==="No project open"')
  await action('remove', { id: game.id })
  await action('remove', { id: other })
  await action('resetRoot')
  window.setContentSize(1120, 850)
  console.log('Game workspace smoke passed including setup, Git, conflicts, navigation and reload')
}
