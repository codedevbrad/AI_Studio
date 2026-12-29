const assert = require('node:assert/strict')

// The first game opens on Studio with a fresh in-memory history.
module.exports = async ({ window, page, rendered, evaluate, until }) => {
  const back = 'header button[aria-label="Back"]'
  const forward = 'header button[aria-label="Forward"]'
  const menu = 'button[aria-label="Show parent locations"]'
  const current = 'nav[aria-label="Breadcrumb"] [aria-current="page"]'
  const key = async (keyCode, selector, modifiers = []) => {
    if (selector) {
      await rendered(selector)
      await evaluate('document.querySelector(' + JSON.stringify(selector) + ').focus()')
    }
    for (const type of ['keyDown', 'keyUp']) window.webContents.sendInputEvent({ type, keyCode, modifiers })
  }

  await rendered(back + ':disabled')
  await rendered(forward + ':disabled')
  await page('tasks')
  await rendered('[data-tasks-empty]')
  await page('tasks')
  await key('Space', back + ':enabled')
  await rendered('.office canvas')
  await rendered(back + ':disabled')
  await key('Space', forward + ':enabled')
  await rendered('[data-tasks-empty]')
  await rendered(forward + ':disabled')
  window.setContentSize(640, 620)
  await until('document.querySelector(' + JSON.stringify(menu) + ')?.getClientRects().length')
  const layout = await evaluate(`(() => {
    const header = document.querySelector('.shell > header')
    const crumb = header.querySelector('${current}')
    return {
      fits: header.scrollWidth <= header.clientWidth + 1,
      visible: crumb.getBoundingClientRect().width > 0,
      label: crumb.textContent,
    }
  })()`)
  assert.deepEqual(layout, { fits: true, visible: true, label: 'Tasks' })
  await key('Enter', menu)
  await rendered('[role=menuitem]')
  await key('Down')
  await until(`document.activeElement.matches('[role="menuitem"]') && document.activeElement.textContent.includes('Moon')`)
  await key('Escape')
  await until('document.activeElement.matches(' + JSON.stringify(menu) + ')')
  await page('activity')
  await rendered('[data-activity-workspace]')
  await key('Left', null, ['alt'])
  await rendered('[data-tasks-empty]')
  await key('Right', null, ['alt'])
  await rendered('[data-activity-workspace]')
  await key('Space', back + ':enabled')
  await rendered('[data-tasks-empty]')
  await rendered(forward + ':enabled')
  console.log('Navigation passed keyboard history, duplicate visits and compact parent menu')
}
