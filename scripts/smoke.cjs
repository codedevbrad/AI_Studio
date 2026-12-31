const { app } = require('electron')
const assert = require('node:assert/strict')
const { URL } = require('node:url')
const { setTimeout: wait } = require('node:timers/promises')

const { mkdtempSync, rmSync } = require('node:fs')
const { join } = require('node:path')
const profile = mkdtempSync(join(require('node:os').tmpdir(), 'studio-check-'))
app.setName('AI Studio Smoke')
app.setPath('userData', profile)
app.on('quit', () => {
  try {
    rmSync(profile, { recursive: true, force: true })
  } catch {
    /* Chromium may retain its cache until exit. */
  }
})
app.disableHardwareAcceleration()
app.commandLine.appendSwitch('studio-smoke')
setTimeout(() => {
  console.error('Desktop smoke test timed out')
  app.exit(1)
}, 240000)

app.once('browser-window-created', (_event, window) => {
  const contents = window.webContents
  contents.setBackgroundThrottling(false)
  contents.on('preload-error', (_event, _path, error) => {
    console.error(error)
    app.exit(1)
  })
  contents.on('console-message', (details) => {
    if (details.level === 'error') console.error(details.message)
  })
  contents.once('did-finish-load', async () => {
    try {
      const evaluate = (expression) => contents.executeJavaScript(expression)
      const server = process.env.ELECTRON_RENDERER_URL
      assert.equal(contents.getURL(), server ? new URL(server).href : 'studio://app/index.html')
      assert.equal(await evaluate("typeof require + '/' + typeof process"), 'undefined/undefined')
      assert.deepEqual(await evaluate('Object.keys(window.studio)'), [
        'inspiration',
        'importReferences',
        'ideas',
        'openIdeaSource',
        'controlSession',
        'workSessions',
        'executionBrief',
        'runs',
        'runTimeline',
        'liveReview',
        'projects',
        'onProjectsChanged',
        'workforce',
        'skills',
        'gameFiles',
        'gameBuild',
        'activity',
        'activitySignals',
        'activitySearch',
        'activityAlerts',
        'activityRead',
        'onWorkChanged',
        'onActivityChanged',
        'tasks',
        'team',
        'loft',
        'workspace',
        'repository',
        'getRoadmap',
        'openRoadmapLink',
        'getRuntime',
        'integration',
      ])
      assert.equal(await evaluate('window.studio.activitySignals("no-game").then(r=>r.ok)'),false)
      assert.equal(await evaluate('window.studio.controlSession("no-game",{}).then(r=>r.ok)'),false)
      assert.equal(await evaluate('window.studio.workSessions("no-game",{type:"list"}).then(r=>r.ok)'),false)
      const info = await evaluate('window.studio.getRuntime()')
      assert.equal(info.app, require('../package.json').version)
      assert.equal(info.electron, process.versions.electron)
      assert.match(info.sqlite, /^\d+\.\d+/)
      const until = async (expression) => {
        for (let i = 0; i < 100; i++) {
          if (await evaluate(expression)) return
          await wait(50)
        }
        throw new Error('Timed out checking ' + expression)
      }
      const click = async (selector) => {
        await evaluate('document.querySelector(' + JSON.stringify(selector) + ').click()')
        await wait(60)
      }
      const snapshot = async (name) => {
        if (!process.argv.includes('--snapshot')) return
        // A hidden Chromium window can return the frame preceding its latest paint.
        await contents.capturePage()
        await wait(400)
        const image = await contents.capturePage()
        require('node:fs').writeFileSync('out/' + name + '.png', image.toPNG())
      }
      await until('document.querySelector(".office img")?.naturalWidth > 0')
      await until('!!document.querySelector(".office canvas")')
      await require('./smoke-themes.cjs')({ window, click, until, evaluate, snapshot })
      if (process.argv.includes('--themes-only')) {
        window.close()
        return
      }
      await require('./smoke-loft.cjs')({ evaluate, click, until, snapshot })
      await snapshot('smoke')
      await click('[aria-label="Expand studio"]')
      await until('!!document.querySelector("dialog.office[open] canvas")')
      await snapshot('loft')
      await click('[data-team="1"]')
      await until(
        'document.querySelector(".loft-layers").clientWidth > 3 * document.querySelector(".loft-frame").clientWidth',
      )
      await snapshot('team')
      await click('[aria-label="Restore studio"]')
      await until('!!document.querySelector("section.office canvas")')
      await click('nav a[href="/projects"]')
      await until('!!document.querySelector("[data-projects] .project-card")')
      await snapshot('library')
      const fill = async (id, value) => {
        await evaluate(`(() => {
          const input=document.getElementById(${JSON.stringify(id)})
          Object.getOwnPropertyDescriptor(Object.getPrototypeOf(input),'value').set.call(input,${JSON.stringify(value)})
          input.dispatchEvent(new Event('input',{bubbles:true}))
        })()`)
      }
      const action = async (type, extra = {}) => {
        const reply = await evaluate(
          'window.studio.projects(' + JSON.stringify({ type, ...extra }) + ')',
        )
        assert.equal(reply.ok, true, reply.error)
        return reply.library
      }
      if (process.argv.includes('--orchestration-only')) {
        await require('./smoke-orchestration.cjs')({ profile, action, evaluate, until, click, snapshot, window, fill })
        window.close()
        return
      }
      if (process.argv.includes('--activity-only')) {
        await require('./smoke-activity.cjs')({ profile, action, evaluate, until, click, snapshot, window })
        window.close()
        return
      }
      if (process.argv.includes('--task-scale')) {
        await require('./smoke-task-scale.cjs')({
          profile, window, action, until, click, snapshot, evaluate, fill,
        })
        window.close()
        return
      }
      if (process.argv.includes('--game-only')) {
        await require('./smoke-projects.cjs')(profile, action)
        await require('./smoke-workspaces.cjs')({
          profile, window, action, until, click, snapshot, evaluate, fill,
        })
        console.log('Game project smoke passed')
        window.close()
        return
      }
      assert.equal((await action('refresh')).projects.length, 0)
      assert.equal(await evaluate('(async()=> (await window.studio.workforce()).employees.length)()'), 16)
      await click('a[href="/projects/new"]')
      await until('!!document.querySelector("#project-name")')
      await snapshot('new-project')
      await fill('project-name', 'Northbound')
      await evaluate(`window.savedConfirm = window.confirm
        window.confirm = () => { window.declined = true; return false }
        true`)
      try {
        await click('header button[aria-label="Back"]:enabled')
        assert.equal(await evaluate('window.declined'), true)
        assert.equal(await evaluate('document.querySelector("#project-name")?.value'), 'Northbound')
      } finally {
        await evaluate('window.confirm = window.savedConfirm; delete window.savedConfirm; delete window.declined')
      }
      await click('input[value="plan"]')
      await click('[data-next-step]')
      await fill('project-description', 'A winter exploration game')
      await fill('overview-genre', 'Snowboarding RPG')
      await fill('overview-platform', 'PC')
      await click('[data-previous-step]')
      await click('[data-next-step]')
      assert.equal(await evaluate('document.querySelector("#overview-genre").value'), 'Snowboarding RPG')
      await click('[data-next-step]')
      await until('document.querySelector("[data-staff-count]")?.textContent==="16"')
      await click('[data-next-step]')
      await click('[data-next-step]')
      await click('[data-create-project]')
      await until('!!document.querySelector("[data-project-details]")')
      const id = (await action('refresh')).activeId
      assert.ok(id)
      const activity = (game, before) =>
        evaluate('window.studio.activity(' + JSON.stringify(game) + ',' + JSON.stringify(before) + ')')
      assert.deepEqual(await activity(id), { ok: true, page: { records: [], diagnostics: [] } })
      assert.equal((await activity('unselected')).ok, false)
      assert.equal((await activity(id, -1)).ok, false)
      const teamRequest = (game) => evaluate('window.studio.team(' + JSON.stringify(game) + ',{type:"read"})')
      assert.equal((await teamRequest('wrong-game')).ok, false)
      const buildRequest = (game, data) => evaluate('window.studio.gameBuild(' +
        JSON.stringify(game) + ',' + JSON.stringify(data) + ')')
      assert.equal((await buildRequest('wrong-game', { type: 'read' })).ok, false)
      assert.equal((await buildRequest(id, { type: 'read', extra: true })).ok, false)
      const initial = (await buildRequest(id, { type: 'read' })).build
      const readTasks = (game, data) => evaluate('window.studio.tasks(' +
        JSON.stringify(game) + ',' + JSON.stringify(data) + ')')
      assert.equal((await readTasks('wrong-game', { type: 'read' })).ok, false)
      assert.equal((await readTasks(id, { type: 'read', actor: 'spoof' })).ok, false)
      assert.deepEqual((await readTasks(id, { type: 'read' })).snapshot, {
        projectId: id, version: initial.version, tasks: [], history: [],
      })
      require('./smoke-milestones.cjs').assertDefaults(initial)
      const firstRoster = (await teamRequest(id)).team
      assert.equal(firstRoster.employees.length, 16)
      assert.equal(firstRoster.members.length, 16)
      assert.ok(firstRoster.leadId)
      assert.equal(firstRoster.departments.filter((d) => d.leadId).length, 8)
      await click('[data-edit-project]')
      await fill('project-name', 'Summit')
      await fill('overview-platform', 'Steam Deck')
      await click('[data-save-project]')
      await until('document.querySelector("main h1")?.textContent==="Summit"')
      assert.equal((await action('refresh')).projects[0].overview.platform, 'Steam Deck')
      await until('document.querySelector("[data-overview-field=genre]")?.textContent.includes("Snowboarding RPG")')
      window.setContentSize(1120, 850)
      await snapshot('details')
      await click('[data-provision-project]')
      await until('!!document.querySelector("dialog[open]")')
      await click('dialog button:first-child')
      await until('!document.querySelector("dialog[open]")')
      assert.equal((await action('refresh')).projects[0].kind, 'plan')
      await click('[data-select-project]')
      await until('document.querySelector(".toolbar h1")?.textContent==="Summit"')
      await until('!!document.querySelector(".office canvas")')
      await until(`!!document.querySelector('.loft-frame[data-capacity="24"] [data-seat="4"][data-occupant]')`)
      assert.equal(await evaluate('!!document.querySelector(".office select, [data-open-seating], [data-origin=demo]")'), false)
      await click('[data-seat="4"]')
      await until(`document.querySelector('.loft-status').textContent.includes('Desk 5')`)
      await until('!!document.querySelector("[data-close-profile]")')
      await click('[data-close-profile]')
      assert.equal((await evaluate('window.studio.loft(' + JSON.stringify(id) + ',null)')).desk, 4)
      for (const w of [865, 1120]) {
        window.setContentSize(w, 760)
        await evaluate('window.previousCanvas = document.querySelector(".office canvas"); true')
        await click('nav a[href="/settings"]')
        await until(
          '!window.previousCanvas.isConnected && window.previousCanvas.dataset.released==="true"',
        )
        await click('nav a[href="/studio"]')
        await until(`document.querySelector('.loft-status')?.textContent.includes('Desk 5')`)
        assert.equal(await evaluate('document.querySelectorAll(".office canvas").length'), 1)
      }
      await evaluate('delete window.previousCanvas')
      await click('.project-switcher button')
      await until('document.querySelector(".project-switcher a").textContent==="No project open"')
      await click('nav a[href="/projects"]')
      await until('!!document.querySelector(".project-card")')
      await click('.project-card')
      await until('!!document.querySelector("[data-select-project]")')
      await click('[data-select-project]')
      await until(`document.querySelector('.loft-status')?.textContent.includes('Desk 5')`)
      await require('./smoke-ideas.cjs')({ evaluate, click, until, snapshot })
      await require('./smoke-roadmap.cjs')(window, { evaluate, click, until, snapshot })
      assert.equal((await action('refresh')).activeId, id)
      await click('.project-switcher a')
      await click('[data-archive-project]')
      await until('!!document.querySelector("[data-restore-project]")')
      assert.equal((await action('refresh')).activeId, null)
      await click('[data-restore-project]')
      await until('!!document.querySelector("[data-remove-project]:not(:disabled)")')
      await click('[data-remove-project]')
      await until('!!document.querySelector("dialog[open]")')
      await click('[data-confirm-action]')
      await until('!!document.querySelector("[data-projects]")')
      assert.equal((await action('refresh')).projects.length, 0)
      assert.equal(await evaluate('(async()=> (await window.studio.workforce()).employees.length)()'), 16)
      await require('./smoke-projects.cjs')(profile, action)
      await require('./smoke-workspaces.cjs')({
        profile,
        window,
        action,
        until,
        click,
        snapshot,
        evaluate,
        fill,
      })
      await click('nav a[href="/studio"]')
      await until('!!document.querySelector(".office")')
      const panels = async (workers, feed) => {
        const visible = await evaluate(`[
          !!document.querySelector('section[aria-label="Active workers"]'),
          !!document.querySelector('aside[aria-label="Studio feed"]'),
          !!document.querySelector('[aria-label="Checklist height"]'),
        ]`)
        assert.deepEqual(visible, [workers, feed, false])
      }
      await panels(true, true)
      await click('[aria-label="Collapse active workers"]')
      await panels(false, true)
      await click('[aria-label="Collapse studio feed"]')
      await panels(false, false)
      await click('[aria-label="Expand active workers"]')
      await panels(true, false)
      await click('[aria-label="Expand studio feed"]')
      await panels(true, true)
      await click('[aria-label="Collapse studio feed"]')
      await click('nav a[href="/settings"]')
      await until('!!document.querySelector("[data-runtime=ready]")')
      assert.deepEqual(
        await evaluate('Array.from(document.querySelectorAll("[data-runtime] dd"), el => el.textContent)'),
        [info.electron, info.chromium, info.node, info.sqlite],
      )
      await click('[data-runtime] button')
      await until('!!document.querySelector("[data-runtime=ready]")')
      await until('!!document.querySelector("[data-persistence=saved]")')
      assert.equal(await evaluate('document.querySelector("[data-pref=feed]").checked'), false)
      assert.equal(await evaluate('document.querySelector("[data-pref=workers]").checked'), true)
      await click('[data-pref-reset]')
      await until('!!document.querySelector("[data-pref=feed]:checked")')
      await until('!!document.querySelector("[data-persistence=saved]")')
      await click('[data-pref=motion]')
      await until('document.querySelector(".shell").dataset.reduced === "true"')
      window.setContentSize(1100, 920)
      await snapshot('settings')
      const key = async (keyCode) => {
        contents.sendInputEvent({ type: 'keyDown', keyCode })
        contents.sendInputEvent({ type: 'keyUp', keyCode })
        await wait(80)
      }
      await evaluate('document.querySelector("nav a:nth-child(2)").focus()')
      contents.sendInputEvent({ type: 'keyDown', keyCode: 'Tab', modifiers: ['shift'] })
      contents.sendInputEvent({ type: 'keyUp', keyCode: 'Tab', modifiers: ['shift'] })
      await until('document.activeElement.getAttribute("href") === "/studio"')
      await key('Enter')
      await until('!!document.querySelector(".loft-frame[data-motion=false]")')
      await panels(true, true)
      await until('document.querySelector(".office canvas")?.dataset.playing === "false"')
      assert.equal(await evaluate('document.querySelectorAll(".office canvas").length'), 1)
      await evaluate('document.querySelector(".loft-frame").focus()')
      await key('Left')
      await until(`!!document.querySelector('.loft-frame[data-row="1"] [data-seat="23"]')`)
      assert.equal(await evaluate('!!document.querySelector(".loft-outgoing")'), false)
      await key('Right')
      await until('document.querySelector(".loft-status").textContent === "World Art"')
      await key('Home')
      await until('document.querySelector(".loft-status").textContent === "All teams"')
      await evaluate(`Array.from(document.querySelectorAll('.toolbar button'))
        .find(button => button.textContent.trim() === 'Checklist').click()`)
      await until(`!!document.querySelector('[aria-label="Checklist height"]')`)
      const range = `document.querySelector('[aria-label="Feed width"]')`
      await evaluate(range + '.focus()')
      contents.sendInputEvent({ type: 'keyDown', keyCode: 'Right' })
      contents.sendInputEvent({ type: 'keyUp', keyCode: 'Right' })
      await until(range + '.value === "33"')
      for (const [width, height] of [
        [1440, 900],
        [1024, 640],
        [680, 600],
      ]) {
        window.setContentSize(width, height)
        await wait(200)
        assert.equal(
          await evaluate('document.querySelector("main").scrollWidth <= innerWidth'),
          true,
        )
        assert.equal(await evaluate('document.querySelector(".office").clientHeight >= 210'), true)
        assert.ok(await evaluate(`(() => {
          const workers = document.querySelector('section[aria-label="Active workers"]').getBoundingClientRect()
          const feed = document.querySelector('aside[aria-label="Studio feed"]').getBoundingClientRect()
          return workers.height > 0 && workers.bottom <= feed.top && feed.height > 0
        })()`), 'Worker and feed panels overlap at width ' + width)
        assert.equal(
          await evaluate(
            'document.querySelector(".office").getBoundingClientRect().bottom <= document.querySelector(".center .pane").getBoundingClientRect().top',
          ),
          true,
        )
      }
      await snapshot('compact')
      await evaluate(`document.querySelector('.project-switcher a').textContent = 'LongProject'.repeat(50)
        document.querySelector('aside p').textContent = 'LongEntry'.repeat(100)`)
      contents.setZoomFactor(1.25)
      await wait(250)
      assert.equal(await evaluate('document.querySelector("main").scrollWidth <= innerWidth'), true)
      contents.setZoomFactor(1)
      assert.equal(contents.getURL(), server ? new URL(server).href : 'studio://app/index.html')
      console.log('Desktop smoke passed', contents.getURL(), info.electron, info.sqlite)
      window.close()
    } catch (error) {
      console.error(await contents.executeJavaScript('document.body.innerText.slice(0,500)'))
      console.error(error)
      app.exit(1)
    }
  })
})

try {
  require('../out/main/index.js')
} catch (error) {
  console.error(error)
  app.exit(1)
}
