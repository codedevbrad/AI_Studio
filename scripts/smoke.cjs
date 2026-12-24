const { app } = require('electron')
const assert = require('node:assert/strict')
const { URL } = require('node:url')
const { setTimeout: wait } = require('node:timers/promises')

app.setName('AI Studio Smoke')
app.disableHardwareAcceleration()
app.commandLine.appendSwitch('studio-smoke')
setTimeout(() => {
  console.error('Desktop smoke test timed out')
  app.exit(1)
}, 20000)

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
      assert.deepEqual(await evaluate('Object.keys(window.studio)'), ['getRuntime'])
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
        await wait(600)
        const image = await contents.capturePage()
        require('node:fs').writeFileSync('out/' + name + '.png', image.toPNG())
      }
      await until('document.querySelector(".office img")?.naturalWidth > 0')
      await snapshot('smoke')
      await click('.caption button')
      await until('document.querySelector("dialog").open')
      await click('dialog button')
      await until('!document.querySelector("dialog").open')
      await click('.toolbar button:last-child')
      assert.equal(await evaluate('!!document.querySelector("aside")'), false)
      await click('.toolbar button:first-of-type')
      assert.equal(await evaluate('document.querySelectorAll(".pane").length'), 0)
      await click('nav a[href="/settings"]')
      await until('!!document.querySelector("[data-runtime=ready]")')
      assert.deepEqual(
        await evaluate('Array.from(document.querySelectorAll("dd"), el => el.textContent)'),
        [info.electron, info.chromium, info.node, info.sqlite],
      )
      await click('[data-runtime] button')
      await until('!!document.querySelector("[data-runtime=ready]")')
      assert.equal(await evaluate('document.querySelector("input").checked'), false)
      await click('main section button')
      await click('main label:last-child input')
      await until('document.querySelector(".shell").dataset.reduced === "true"')
      window.setContentSize(1120, 840)
      await snapshot('settings')
      const key = async (keyCode) => {
        contents.sendInputEvent({ type: 'keyDown', keyCode })
        contents.sendInputEvent({ type: 'keyUp', keyCode })
        await wait(80)
      }
      await evaluate('document.querySelector("nav a:last-child").focus()')
      contents.sendInputEvent({ type: 'keyDown', keyCode: 'Tab', modifiers: ['shift'] })
      contents.sendInputEvent({ type: 'keyUp', keyCode: 'Tab', modifiers: ['shift'] })
      await until('document.activeElement.getAttribute("href") === "/studio"')
      await key('Enter')
      await until('document.querySelectorAll(".pane").length === 2')
      const range = 'document.querySelector("aside input")'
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
        assert.equal(await evaluate('document.querySelector("main").scrollWidth <= innerWidth'), true)
        assert.equal(await evaluate('document.querySelector(".office").clientHeight >= 210'), true)
        assert.equal(
          await evaluate(
            'document.querySelector(".office").getBoundingClientRect().bottom <= document.querySelector(".center .pane").getBoundingClientRect().top',
          ),
          true,
        )
      }
      await snapshot('compact')
      await evaluate(`document.querySelector('header .truncate').textContent = 'LongProject'.repeat(50)
        document.querySelector('aside p').textContent = 'LongEntry'.repeat(100)`)
      contents.setZoomFactor(1.25)
      await wait(250)
      assert.equal(await evaluate('document.querySelector("main").scrollWidth <= innerWidth'), true)
      contents.setZoomFactor(1)
      assert.equal(contents.getURL(), server ? new URL(server).href : 'studio://app/index.html')
      console.log('Desktop smoke passed', contents.getURL(), info.electron, info.sqlite)
      window.close()
    } catch (error) {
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
