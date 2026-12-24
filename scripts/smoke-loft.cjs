const assert = require('node:assert/strict')
const { setTimeout: wait } = require('node:timers/promises')

module.exports = async function checkLoft({ evaluate, click, until }) {
  const playing = 'document.querySelector(".office canvas").dataset.playing === "true"'
  if (!(await evaluate(playing))) await click('[aria-label="Play animation"]')
  await until(playing)
  const sample = () => evaluate(`(() => {
    const c = document.querySelector('.office canvas').getContext('2d')
    return [[490,94,320,138],[205,548,18,42],[584,548,18,42],
      [117,510,91,172],[222,510,91,172],[325,510,91,172],[110,305,300,32]]
      .map(args => c.getImageData(...args).data.reduce((hash,v) => Math.imul(hash ^ v,16777619), 0))
  })()`)
  const first = await sample()
  const changed = new Set()
  // Chromium may throttle a hidden smoke window to one frame per second.
  for (let frame = 0; frame < 36 && changed.size < 6; frame++) {
    await wait(175)
    const next = await sample()
    next.forEach((hash, i) => { if (hash !== first[i]) changed.add(i) })
  }
  assert.deepEqual([...changed].sort(), [0,1,2,3,4,5], 'Rain, both mugs and all workers move, wall stays still')
  await click('[aria-label="Pause animation"]')
  const frozen = await sample()
  await wait(250)
  assert.deepEqual(await sample(), frozen)
  await click('[aria-label="Play animation"]')
  await until(playing)
  const size = async n => {
    await evaluate(`(() => {const select=document.querySelector('[aria-label="Preview seats"]')
      select.value=String(${n})
      select.dispatchEvent(new Event("change",{bubbles:true}))
    })()`)
    await until('document.querySelectorAll("[data-seat]").length === '+Math.min(12,n))
  }
  for (const n of [0,4,8,16]) await size(n)
  await click('[aria-label="Previous team"]')
  await until('!!document.querySelector("[data-seat=\'15\']")')
  await click('[aria-label="Next team"]')
  await until('!!document.querySelector("[data-seat=\'0\']")')
  await click('[aria-label="Reset view"]')
  await size(12)
  await click('[data-seat="7"]')
  await until('document.querySelector("[data-team=\'2\']").getAttribute("aria-pressed")==="true"')
  await click('[aria-label="Reset view"]')
  console.log('Loft smoke passed: rain, two mugs, three workers, static wall, pause and resume')
}
