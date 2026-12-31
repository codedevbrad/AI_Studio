const assert = require('node:assert/strict')
const { once } = require('node:events')

module.exports = async function checkThemes({ window, click, until, evaluate, snapshot }) {
  const match = (base, accent) => until(`document.documentElement.dataset.base === "${base}" &&
    document.documentElement.dataset.accent === "${accent}"`)
  const stored = (base, accent) => until(`window.studio.integration({type:"preferences"}).then(
    r => r.ok && r.preferences.base === "${base}" && r.preferences.accent === "${accent}")`)
  const quick = '[aria-label="Quick theme"][aria-haspopup]'
  const select = name => click('input[type="radio"][aria-label="' + name + '"]')
  const width = window.getContentSize()[0]
  const height = window.getContentSize()[1]
  await match('Mineral', '#64f4fa')
  await until('!!document.querySelector(".office canvas") && !!document.querySelector(".app-navigation")')
  await evaluate('void (window.originalOffice = document.querySelector(".office canvas"))')
  await click(quick)
  await select('Dusk')
  await select('Iris')
  await match('Dusk', '#bdaaff')
  await until(`getComputedStyle(document.querySelector(".quick-theme [data-theme-apply]")).backgroundColor ===
    getComputedStyle(document.querySelector(".shell > header strong svg")).fill`)
  await stored('Mineral', '#64f4fa')
  assert.ok(await evaluate(`document.querySelector('.quick-theme .theme-check').getBoundingClientRect().width <= 24`),
    'Quick theme check leaves the selected base name visible')
  await snapshot('theme-dusk')
  window.webContents.sendInputEvent({ type: 'keyDown', keyCode: 'Escape' })
  window.webContents.sendInputEvent({ type: 'keyUp', keyCode: 'Escape' })
  await match('Mineral', '#64f4fa')
  assert.ok(await evaluate('window.originalOffice === document.querySelector(".office canvas")'))
  await click('nav a[href="/settings"]')
  await until('!!document.querySelector("[data-persistence=saved]")')
  assert.equal(await evaluate('document.querySelectorAll(".theme-swatches input").length'), 12)
  assert.equal(await evaluate('document.querySelectorAll(".theme-bases input").length'), 4)
  for (const [w, h] of [[1440, 900], [1120, 760], [640, 560]]) {
    window.setContentSize(w, h)
    await until('innerWidth === ' + w)
    await until('document.scrollingElement.scrollHeight <= innerHeight')
    assert.ok(await evaluate(`Array.from(document.querySelectorAll('.theme-bases .theme-sample'))
      .filter(el => el.getBoundingClientRect().width > 80).length === 4`), 'Four theme thumbnails at ' + w)
    assert.ok(await evaluate(`['.shell > header','.appearance','.global-content','.theme-swatches'].every(selector => {
      const el = document.querySelector(selector)
      return el.scrollWidth <= el.clientWidth + 1
    })`), 'Appearance at ' + w)
    await snapshot('theme-' + w)
  }
  // The matchMedia listener installs the popover after the resize event.
  await until('!!document.querySelector("#sidebar[popover]")')
  await click('.compact-menu')
  await until('!!document.querySelector("#sidebar:popover-open")')
  await click('#sidebar button')
  await until('!document.querySelector("#sidebar:popover-open")')
  window.setContentSize(width, height)
  await select('Midnight')
  await click('.appearance .actions button:first-of-type')
  await match('Mineral', '#64f4fa')
  await select('Midnight')
  await evaluate(`(() => {
    const el = document.querySelector('input[type="color"]')
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(el, '#123456')
    el.dispatchEvent(new Event('input', {bubbles:true}))
  })()`)
  await match('Midnight', '#123456')
  await click('[data-theme-apply]')
  await stored('Midnight', '#123456')
  const loaded = once(window.webContents, 'did-finish-load')
  window.webContents.reload()
  await loaded
  await match('Midnight', '#123456')
  await until('!!document.querySelector(".office canvas")')
  await click('nav a[href="/settings"]')
  await until('!!document.querySelector("[data-persistence=saved]")')
  await click('.appearance > .appearance-row:first-child button')
  await match('Mineral', '#64f4fa')
  await click('[data-pref-reset]')
  await until('!!document.querySelector("[data-persistence=saved]")')
  await stored('Midnight', '#123456')
  await click('.appearance .actions button:first-of-type')
  await match('Midnight', '#123456')
  await click('nav a[href="/ideas"]')
  const title = 'input[aria-label="Quick idea title"]'
  await until(`!!document.querySelector('${title}')`)
  const typeTitle = value => evaluate(`(() => {
    const input = document.querySelector('${title}')
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(input, ${JSON.stringify(value)})
    input.dispatchEvent(new Event('input', {bubbles:true}))
  })()`)
  await typeTitle('Keep this draft')
  await click(quick)
  await select('Mineral')
  await select('Cyan')
  await click('[data-theme-apply]')
  await stored('Mineral', '#64f4fa')
  await match('Mineral', '#64f4fa')
  assert.equal(await evaluate(`document.querySelector('${title}').value`), 'Keep this draft')
  await typeTitle('')
  await click('nav a[href="/studio"]')
  await until('!!document.querySelector(".office canvas")')
  console.log('Appearance passed preview, Escape, colour picker, persistence, compact menu, reset and unsaved edits')
}
