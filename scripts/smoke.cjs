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
      for (let i = 0; i < 100; i++) {
        if (await evaluate('document.querySelector("[data-runtime=ready]") !== null')) break
        await wait(50)
      }
      assert.deepEqual(await evaluate('Array.from(document.querySelectorAll("dd"), el => el.textContent)'),
        [info.electron, info.chromium, info.node, info.sqlite])
      assert.equal(await evaluate('getComputedStyle(document.querySelector("main")).display'), 'grid')
      if (process.argv.includes('--snapshot')) {
        // The hidden compositor can be one frame behind the renderer DOM.
        await wait(250)
        const image = await contents.capturePage()
        require('node:fs').writeFileSync('out/smoke.png', image.toPNG())
      }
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
