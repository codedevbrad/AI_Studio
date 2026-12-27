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
  const follow = '[data-follow-select]'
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
    await click('main label:last-child input')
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
  await click('[aria-label="Simulate worker activity"]')
  await shown(occupant + '[data-origin="demo"][data-worker-pose="preview"]')
  await click('[aria-label="Simulate worker activity"]')
  await shown(pose('modelling'))
  await select(follow, employeeId)
  await shown(occupant + '[aria-pressed="true"]')
  await shown('.loft-status [data-mode="modelling"]')
  await click(occupant)
  await select('[data-manual-status]', 'offline')
  await shown(occupant + '[data-origin="manual"][data-worker-pose="rest"]')
  await select('[data-manual-status]', '')
  await shown(pose('modelling'))
  await click('[data-close-profile]')
  update('work.progress', 'testing')
  await shown(pose('testing'))
  await snapshot('activity-office')
  const place = async (desk) => {
    await click('[data-open-seating]')
    await select('[data-seat-select="' + employeeId + '"]', desk)
    await click('[data-seat-save="' + employeeId + '"]')
    await shown('[data-saved=true]')
    await click('[data-seat-close]')
  }
  await place('')
  await until(query('.loft-status') + '.textContent.includes("Unseated")')
  await shown('.loft-status [data-mode="testing"]')
  assert.equal(await evaluate('!!' + query(occupant)), false)
  await place('47')
  await shown(pose('testing') + '[data-seat="47"][aria-pressed="true"]')
  assert.equal(await evaluate(query('[aria-label="Floor and row"]') + '.value'), '3')
  update('work.blocked')
  await shown(pose('attention'))
  await snapshot('activity-follow')
  await press('.loft-frame', 'Right')
  await until(query(follow) + '.value===""')
  await shown('[data-seat="0"]')
  await select(follow, employeeId)
  await shown(pose('attention'))
  update('work.progress', 'typing')
  await shown(pose('typing') + '[data-worker-pose="work"]')
  await click('[aria-label="Play animation"]')
  await shown('canvas[data-playing=true]')
  await click('[aria-label="Pause animation"]')
  await shown('canvas[data-playing=false]')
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
  await click('[aria-label="Stop following"]')
  assert.equal(await evaluate('document.activeElement.matches("[data-follow-select]")'), true)
  await select(follow, employeeId)
  update('work.progress', 'waiting')
  await shown(pose('waiting'))
  window.setContentSize(680, 640)
  await wait(250)
  assert.equal(
    await evaluate(
      'document.querySelector(".caption").scrollWidth<=document.querySelector(".caption").clientWidth+1',
    ),
    true,
  )
  await snapshot('activity-follow-small')
  window.setContentSize(1300, 850)
  await switchGame(other)
  await until('window.checkedCanvas.dataset.released==="true"')
  await shown(occupant + '[data-origin="idle"]')
  assert.equal(await evaluate(query(follow) + '.value'), '')
  await switchGame(game)
  await shown(follow)
  await select(follow, employeeId)
  await shown(pose('waiting') + '[data-seat="47"]')
  console.log(
    'Office activity passed: reports, static frame, manual and demo, follow, unseated, floor two, keyboard, idle, isolation and disposal',
  )
}
