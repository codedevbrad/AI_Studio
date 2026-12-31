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
  for (const width of [1440, 1024, 768, 640]) {
    window.setContentSize(width, 620)
    await until('innerWidth === ' + width)
    const layout = await evaluate(`(() => {
      const header = document.querySelector('.shell > header')
      const strip = document.querySelector('.app-navigation')
      const crumb = strip.querySelector('${current}')
      const project = header.querySelector('.project-switcher a')
      const links = Array.from(header.querySelectorAll(':scope > nav a'))
      const brand = header.querySelector(':scope > strong')
      const rect = node => node.getBoundingClientRect()
      const row = rect(strip)
      const label = crumb.textContent
      const name = project.textContent
      try {
        crumb.textContent = label.repeat(100)
        project.textContent = name.repeat(100)
        return {
          fits: [header, strip].every(el => el.scrollWidth <= el.clientWidth + 1),
          inset: row.left > 0 && row.right < innerWidth &&
            row.left === rect(document.querySelector('.surface')).left,
          compact: !!header.querySelector('.compact-menu').getClientRects().length,
          secondRow: [brand, ...links, project].every(el => rect(el).bottom <= row.top) &&
            rect(strip.querySelector('button')).top >= row.top && rect(crumb).top >= row.top,
          visible: rect(crumb).width > 60 && rect(project).width > 20 &&
            rect(brand.querySelector("svg")).width > 0 &&
            links.length === 5 && links.some(el => el.getAttribute('href') === '/inspiration') &&
            links.every(el =>
              el.getAttribute('aria-label') && rect(el.querySelector('svg')).width > 0),
          menu: !!strip.querySelector('${menu}')?.getClientRects().length,
          label,
        }
      } finally {
        crumb.textContent = label
        project.textContent = name
      }
    })()`)
    assert.deepEqual(layout, {
      fits: true, inset: true, compact: width <= 940, secondRow: true, visible: true, menu: width === 640, label: 'Tasks',
    }, 'Shared header at ' + width + 'px: ' + JSON.stringify(layout))
  }
  await key('Enter', menu)
  await rendered('[role=menuitem]')
  await key('Down')
  await until(`document.activeElement.matches('[role="menuitem"]') && document.activeElement.textContent.includes('Moon')`)
  await key('Escape')
  await until('document.activeElement.matches(' + JSON.stringify(menu) + ')')
  await key('Space', '.compact-menu')
  await rendered('#sidebar:popover-open')
  await key('Space', '.game-identity')
  await rendered('.game-picker[open]')
  await until('document.querySelector(".game-picker").getBoundingClientRect().height > 50')
  await key('Escape')
  await until('!document.querySelector(".game-picker[open], #sidebar:popover-open")')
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
