const assert = require('node:assert/strict')
const { randomUUID } = require('node:crypto')
const { setTimeout: wait } = require('node:timers/promises')

module.exports = async ({ game, other, window, evaluate, click, until, snapshot, report }) => {
  const json = JSON.stringify
  const query = (s) => 'document.querySelector(' + json(s) + ')'
  const shown = (s) => until('!!' + query(s))
  const select = async (s, value) => {
    await shown(s)
    await evaluate(
      '(()=>{const el=' +
        query(s) +
        ';el.value=' +
        json(value) +
        ';el.dispatchEvent(new Event("change",{bubbles:true}))})()',
    )
  }
  const press = async (s, keyCode) => {
    await evaluate(query(s) + '.focus()')
    for (const type of ['keyDown', 'keyUp']) window.webContents.sendInputEvent({ type, keyCode })
  }
  const switchGame = async (target) => {
    await click('.game-identity')
    await shown('.game-picker[open]')
    await evaluate(
      'Array.from(document.querySelectorAll("button.game-option")).find(b=>b.innerText.trim()===' +
        json(target.name) +
        ').click()',
    )
    await shown('[data-activity-feed="' + target.id + '"]')
  }
  const team = async () =>
    (await evaluate('window.studio.team(' + json(game.id) + ',{type:"read"})')).team
  const employeeId = (await team()).members.find((m) => m.desk === 1).employeeId
  const occupant = '[data-occupant="' + employeeId + '"]'
  const page = name => click('.game-pages a[href$="/' + name + '"]')
  const pose = (mode) => occupant + '[data-origin="report"][data-mode="' + mode + '"]'
  const examples = {
    modelling: 'Shaping the cabin door frame',
    testing: 'Checking clearance around the door',
    typing: 'Updating the interaction notes',
    waiting: 'Waiting for the next review',
  }
  const update = (type, mode) =>
    report({
      employeeId,
      sessionId: 'desk',
      type,
      payload: {
        summary:
          examples[mode] ??
          (type === 'work.blocked' ? 'Door swing needs a decision' : 'Door check complete'),
        ...(mode && { mode }),
      },
    })
  await click('nav a[href="/settings"]')
  await shown('[data-runtime=ready]')
  if (!(await evaluate('document.querySelector(".shell").dataset.reduced==="true"')))
    await click('[data-pref=motion]')
  await shown('.shell[data-reduced="true"]')
  await click('nav a[href="/studio"]')
  await shown('.office canvas[data-playing="false"]')
  await shown(occupant + '[data-origin="idle"]')
  await shown('[data-activity-feed="' + game.id + '"]')
  await evaluate(
    'window.checkedCanvas=document.querySelector(".office canvas");window.beforeFrame=checkedCanvas.toDataURL();void 0',
  )
  const marker = update('work.started', 'modelling')
  await shown(pose('modelling') + '[data-event-id="' + marker.eventId + '"]')
  await until('window.beforeFrame!==window.checkedCanvas.toDataURL()')
  assert.match(await evaluate(query(occupant) + '.ariaLabel'), /Reported · Modelling/)
  await until(query('[data-active-workers] [role=status]') + '?.textContent.includes("No active workers")')
  assert.equal(await evaluate('!!' + query('[data-worker-session]')), false)
  await click(occupant)
  await shown(occupant + '[aria-pressed="true"]')
  await select('[data-manual-status]', 'offline')
  await shown(occupant + '[data-origin="manual"][data-worker-pose="rest"]')
  await select('[data-manual-status]', '')
  await shown(pose('modelling'))
  await click('[data-close-profile]')
  update('work.progress', 'testing')
  await shown(pose('testing'))
  await snapshot('activity-office')
  assert.equal(await evaluate('window.checkedCanvas===document.querySelector(".office canvas")'), true)
  const place = async desk => {
    await page('team')
    await shown('[data-open-seating]:enabled')
    await click('[data-open-seating]')
    await select('[data-seat-select="' + employeeId + '"]', desk)
    await click('[data-seat-save="' + employeeId + '"]')
    await shown('[data-saved=true]')
    if (desk === '') {
      await click('[data-seat-close]')
      await page('studio')
    } else {
      await click('[data-seat-find="' + employeeId + '"]')
    }
  }
  await place('')
  await shown('[data-seat="1"]:not([data-occupant])')
  assert.equal((await team()).members.find(m => m.employeeId === employeeId).desk, null)
  assert.equal(await evaluate('!!' + query(occupant)), false)
  await place('47')
  await shown(pose('testing') + '[data-seat="47"][aria-pressed="true"]')
  await shown('.loft-frame[data-capacity="48"][data-row="3"]')
  await shown('.office canvas[data-playing=false]')
  await evaluate('window.checkedCanvas=document.querySelector(".office canvas");void 0')
  update('work.blocked')
  await shown(pose('attention'))
  await snapshot('activity-desk')
  await press('.loft-frame', 'Right')
  await shown('[data-seat="0"]')
  await press('.loft-frame', 'Left')
  await shown(pose('attention') + '[data-seat="47"]')
  update('work.progress', 'typing')
  await shown(pose('typing') + '[data-worker-pose="work"]')
  await shown('.loft-frame[data-motion=false] canvas[data-playing=false]')
  assert.equal(await evaluate('!!document.querySelector(".loft-outgoing")'), false)
  update('work.completed')
  await shown(occupant + '[data-origin="idle"][data-worker-pose="idle"]')
  assert.equal(
    await evaluate('window.checkedCanvas===document.querySelector(".office canvas")'),
    true,
  )
  // End a separate session by clock alone, without navigating or writing another event.
  const expiring = report({
    employeeId,
    sessionId: 'time-limit',
    eventId: randomUUID(),
    timestamp: new Date(Date.now() - 297000).toISOString(),
    type: 'work.progress',
    payload: { summary: 'Checking a short-lived report', mode: 'testing' },
  })
  await shown(pose('testing') + '[data-event-id="' + expiring.eventId + '"]')
  await shown(occupant + '[data-origin="idle"][data-worker-pose="idle"]')
  update('work.progress', 'waiting')
  await shown(pose('waiting'))
  window.setContentSize(680, 640)
  await wait(250)
  const widths = await evaluate(`Array.from(
    document.querySelectorAll('.office,.loft-scene,.caption,.loft-options,.dept-bar,.dept-strip,.loft-actions'),
    el => [el.className, el.clientWidth, el.scrollWidth]
  )`)
  assert.ok(widths[0][2] <= widths[0][1] + 1, 'Compact studio overflow ' + JSON.stringify(widths))
  await snapshot('activity-desk-small')
  window.setContentSize(1300, 850)
  await switchGame(other)
  await until('window.checkedCanvas.dataset.released==="true"')
  await shown(occupant + '[data-origin="idle"]')
  await shown('.loft-frame[data-row="0"][data-capacity="24"]')
  await switchGame(game)
  await shown(pose('waiting') + '[data-seat="47"]')
  console.log(
    'Office activity passed: raw reports, reduced motion, manual status, unseated, fourth row, keyboard, idle, isolation and disposal',
  )
}
