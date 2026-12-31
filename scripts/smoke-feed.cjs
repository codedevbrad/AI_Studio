const assert = require('node:assert/strict')
const { randomUUID } = require('node:crypto')
const { appendFileSync } = require('node:fs')
const { join } = require('node:path')
const { once } = require('node:events')
const { setTimeout: wait } = require('node:timers/promises')

module.exports = async function checkFeed({
  game,
  other,
  window,
  evaluate,
  click,
  until,
  snapshot,
  request,
  report,
}) {
  const shown = (selector) => until('!!document.querySelector(' + JSON.stringify(selector) + ')')
  const cards = () => evaluate('document.querySelectorAll("[data-feed-event]").length')
  const read = (id) => evaluate('window.studio.activityRead(' + JSON.stringify(id) + ')')
  const reload = async () => {
    const loaded = once(window.webContents, 'did-finish-load')
    window.webContents.reload()
    await loaded
    await shown('[data-activity-feed="' + game.id + '"]')
  }
  const select = async (destination) => {
    await click('.game-identity')
    await shown('.game-picker[open]')
    await evaluate(
      'Array.from(document.querySelectorAll("button.game-option")).find(b=>b.innerText.trim()===' +
        JSON.stringify(destination.name) +
        ').click()',
    )
    await shown('[data-activity-feed="' + destination.id + '"]')
  }
  const append = (reports) =>
    appendFileSync(
      join(game.root, '.ai-studio', 'local', 'activity.jsonl'),
      reports.map((row) => JSON.stringify(row)).join('\n') + '\n',
    )
  const make = (type, summary, extra = {}) => ({
    schemaVersion: 1,
    projectId: game.id,
    eventId: randomUUID(),
    source: 'codex',
    timestamp: new Date().toISOString(),
    type,
    payload: { summary, ...extra },
  })
  await reload()
  await shown('[data-feed-event][data-unread="true"]')
  assert.equal(await cards(), 3)
  assert.equal(await read(game.id), 0)
  assert.equal(await read(other.id), null)
  await click('[data-feed-mark-read]')
  await until('!document.querySelector("[data-feed-event][data-unread=true]")')
  const marked = await read(game.id)
  assert.ok(marked > 0)
  await click('[data-feed-pause]')
  await shown('[data-feed-pause][aria-pressed="true"]')
  const burst = Array.from({ length: 13 }, (_, i) =>
    make('work.progress', 'Assembling wall section ' + (i + 1), { progress: (i + 1) * 5 }),
  )
  const files = { files: ['Unreal/Lantern.cpp'] }
  const previous = make('files.changed', 'Adjusted the light switch', files)
  const latest = make('files.changed', 'Updated the lantern interaction', files)
  append([...burst, previous, latest])
  await until(request + '.then(r=>r.page.records.length===18)')
  await wait(200)
  assert.equal(await cards(), 3)
  await click('[data-feed-pause]')
  const button = '[data-feed-event="' + latest.eventId + '"]'
  await shown(button + '[data-feed-count="2"]')
  assert.equal(await cards(), 17)
  await snapshot('activity-feed')
  await click(button)
  await shown('[data-activity-details="' + latest.eventId + '"]')
  await click('[data-activity-older]')
  await shown('[data-activity-details="' + previous.eventId + '"]')
  await click('[data-activity-close]')
  await until('!document.querySelector("[data-activity-details]")')
  await evaluate('document.querySelector("[data-feed-event]").focus()')
  for (const type of ['keyDown', 'keyUp'])
    window.webContents.sendInputEvent({ type, keyCode: 'End' })
  await until(
    'document.activeElement===Array.from(document.querySelectorAll("[data-feed-event]")).at(-1)',
  )
  const saved = await evaluate(
    '(()=>{const list=document.querySelector("[data-feed-list]");const b=list.querySelectorAll("[data-feed-event]");const last=b[b.length-1];return {id:last.dataset.feedEvent,scroll:list.scrollTop}})()',
  )
  assert.ok(saved.scroll > 0)
  window.webContents.sendInputEvent({ type: 'keyDown', keyCode: 'Space' })
  window.webContents.sendInputEvent({ type: 'keyUp', keyCode: 'Space' })
  await shown('[data-activity-details="' + saved.id + '"]')
  const fresh = report({
    type: 'work.blocked',
    payload: { summary: 'Awaiting a door clearance check' },
  })
  await until(request + '.then(r=>r.page.records.length===19)')
  await click('[data-activity-close]')
  await shown('[data-feed-event="' + fresh.eventId + '"]')
  await until('document.activeElement?.dataset.feedEvent===' + JSON.stringify(saved.id))
  assert.ok(
    (await evaluate('document.querySelector("[data-feed-list]").scrollTop')) >= saved.scroll - 2,
  )
  await select(other)
  await shown('[data-feed-empty]')
  assert.equal(await cards(), 0)
  assert.equal(await read(other.id), 0)
  await select(game)
  await shown('[data-feed-event="' + fresh.eventId + '"][data-unread="true"]')
  assert.equal(await read(game.id), marked)
  await click('[data-feed-mark-read]')
  await until('!document.querySelector("[data-feed-event][data-unread=true]")')
  await reload()
  await shown('[data-feed-event="' + fresh.eventId + '"][data-unread="false"]')
  await snapshot('activity-studio')
  const [width, height] = window.getContentSize()
  window.setContentSize(1600, 940)
  await click('[aria-label="Collapse active workers"]')
  await shown('[aria-label="Expand active workers"]')
  await snapshot('mineral-studio')
  await evaluate('document.querySelector("[data-feed-list]").scrollTop = 120')
  await click('button[aria-label="Quick theme"]')
  await click('input[aria-label="Graphite"]')
  await click('input[aria-label="Amber"]')
  await until('document.documentElement.dataset.base === "Graphite"')
  await click('[aria-label="Close theme preview"]')
  await until('document.documentElement.dataset.base === "Mineral"')
  assert.equal(await evaluate('document.querySelector("[data-feed-list]").scrollTop'), 120)
  await click('[aria-label="Expand active workers"]')
  window.setContentSize(width, height)
  await require('./smoke-history.cjs')({
    window,
    game,
    other,
    shown,
    click,
    evaluate,
    until,
    append,
    make,
    snapshot,
  })
  console.log(
    'Studio feed passed: live updates, paused burst, grouped files, drill-down, keyboard, switching and read progress after reload',
  )
}
