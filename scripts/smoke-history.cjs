const assert = require('node:assert/strict')
const { setTimeout: wait } = require('node:timers/promises')
module.exports = async ({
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
}) => {
  const search = (id, query) =>
    evaluate(
      'window.studio.activitySearch(' + JSON.stringify(id) + ',' + JSON.stringify(query) + ')',
    )
  const input = async (selector, value) => {
    await evaluate(
      '(()=>{const el=document.querySelector(' +
        JSON.stringify(selector) +
        ');Object.getOwnPropertyDescriptor(Object.getPrototypeOf(el),"value").set.call(el,' +
        JSON.stringify(value) +
        ');el.dispatchEvent(new Event(el.tagName==="SELECT"?"change":"input",{bubbles:true}))})()',
    )
  }
  const count = (n) =>
    until(
      'document.querySelector(".activity-timeline")?.ariaBusy==="false" && document.querySelectorAll("[data-timeline-event]").length===' +
        n,
    )
  const first = () =>
    evaluate('document.querySelector("[data-timeline-event]")?.dataset.timelineEvent')
  const fit = async (width) => {
    window.setContentSize(width, width < 800 ? 640 : 840)
    await wait(200)
    assert.ok(
      await evaluate(
        'Array.from(document.querySelectorAll(".game-content,.activity-workspace,.activity-timeline")).every(el=>el.scrollWidth<=el.clientWidth+1)',
      ),
      'Activity fits at ' + width,
    )
  }
  await click('[data-feed-history]')
  await shown('[data-activity-workspace="' + game.id + '"]')
  await count(19)
  assert.equal((await search(other.id, {})).ok, false)
  assert.equal((await search(game.id, { before: -1 })).ok, false)
  assert.equal(
    await evaluate('document.querySelector("[data-activity-alerts]").ariaPressed'),
    'false',
  )
  const rows = Array.from({ length: 101 }, (_, i) =>
    make('work.progress', 'Checking collision volume ' + (i + 1)),
  )
  const example = [
    make('files.changed', 'Packed modular walls', { files: ['Assets/Architecture/Wall.blend'] }),
    make('test.passed', 'Front door stops at the door frame'),
    make('work.blocked', 'Choose the interior light temperature'),
    make('delivery.reported', 'Cabin entrance ready for review', {
      files: ['Unreal/Content/Entry.uasset'],
    }),
    make('test.failed', 'Side window has no blocking collision'),
  ]
  await click('[data-activity-pause]')
  await shown('[data-activity-pause][aria-pressed="true"]')
  append([rows[0]])
  await shown('[data-new-activity]')
  await count(19)
  await click('[data-activity-pause]')
  await count(20)
  assert.equal(await first(), rows[0].eventId)
  append([...rows.slice(1), ...example])
  await shown('[data-timeline-event="' + example.at(-1).eventId + '"]')
  await count(50)
  const newest = await first()
  assert.equal(newest, example.at(-1).eventId)
  await fit(1330)
  await snapshot('activity-history')
  await click('[data-timeline-older]')
  await shown('[data-timeline-newer]:enabled')
  const second = await first()
  assert.notEqual(newest, second)
  await click('[data-timeline-older]')
  await count(25)
  const older = await first()
  append([make('work.started', 'New check while reading earlier pages')])
  await shown('[data-new-activity]')
  assert.equal(await first(), older)
  await click('[data-timeline-newer]')
  await count(50)
  assert.equal(await first(), second)
  await click('[data-activity-group="attention"]')
  await count(5)
  await click('[data-clear-activity]')
  await count(50)
  await click('[data-filter-more]')
  await input('[data-filter-source]', 'codex')
  await input('[data-activity-search]', 'Lantern interaction')
  await input('[data-filter-file]', 'Lantern.cpp')
  await count(1)
  const found = await first()
  assert.equal(
    (await search(game.id, { eventId: found })).result.records[0].event.payload.summary,
    'Updated the lantern interaction',
  )
  await fit(680)
  await snapshot('activity-mobile')
  const selector = '[data-timeline-event="' + found + '"]'
  await evaluate('document.querySelector(' + JSON.stringify(selector) + ').focus()')
  await click(selector)
  await shown('[data-activity-details="' + found + '"]')
  const matching = () =>
    make('files.changed', 'Checked the lantern interaction', { files: ['Unreal/Lantern.cpp'] })
  append([matching()])
  await shown('[data-new-activity]')
  await count(1)
  assert.equal(await first(), found)
  await click('[data-activity-close]')
  await until('document.activeElement?.dataset.timelineEvent===' + JSON.stringify(found))
  await count(1)
  await click('[data-new-activity]')
  await count(2)
  const live = matching()
  append([live])
  await count(3)
  assert.equal(await first(), live.eventId)
  await fit(1300)
  await snapshot('activity-filters')
  await click('[data-clear-activity]')
  await count(50)
  console.log(
    'Activity workspace passed with 128 records, pause, live filters, stable paging, focus, privacy and responsive layout',
  )
}
