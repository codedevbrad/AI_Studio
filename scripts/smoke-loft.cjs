const assert = require('node:assert/strict')
const { setTimeout: wait } = require('node:timers/promises')

async function cameraChecks({ evaluate, click, until, snapshot }) {
  const reduced = await evaluate('matchMedia("(prefers-reduced-motion: reduce)").matches')
  const settled = `!document.querySelector('.loft-outgoing, .loft-frame[data-travelling]') &&
    !document.querySelector('.loft-layers').getAnimations().length`
  const focused = team => `!!document.querySelector('[data-team="${(team - 1) % 4}"][aria-pressed=true]') &&
    !!document.querySelector('[data-seat="${(team - 1) * 3}"]')`
  const cross = async (from, to, button, direction) => {
    await until(focused(from) + ' && ' + settled)
    await click('[aria-label="' + button + ' team"]')
    if (!reduced) {
      // Seek the actual animations. A hidden window can miss a frame, so
      // sampling at a fixed delay after the click is unreliable.
      const movement = await evaluate(`['.loft-outgoing', '.loft-layers'].map(selector => {
        const layer = document.querySelector(selector)
        const animation = layer?.getAnimations().find(a => a.effect.getKeyframes().some(k => k.transform))
        if (!animation) return null
        animation.pause()
        const x = fraction => {
          animation.currentTime = animation.effect.getComputedTiming().duration * fraction
          return layer.getBoundingClientRect().left
        }
        const start = x(0.2)
        return Math.sign(x(0.5) - start)
      })`)
      assert.deepEqual(movement, [direction, direction], 'Both loft layers pan from ' + from + ' to ' + to)
      if (from === 4) await snapshot('loft-crossing')
      await evaluate(`document.querySelectorAll('.loft-outgoing, .loft-layers')
        .forEach(layer => layer.getAnimations().forEach(a => a.play()))`)
    }
    await until(focused(to) + ' && ' + settled)
  }

  await click('[data-team="3"]')
  await cross(4, 5, 'Next', -1)
  await cross(5, 4, 'Previous', 1)
  // Select another group during the next crossing. The old layer must clear.
  await click('[aria-label="Next team"]')
  await until(focused(5))
  await click('[data-team="3"]')
  await cross(8, 1, 'Next', 1)
}

module.exports = async function checkLoft({ evaluate, click, until, snapshot }) {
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
  assert.equal(await evaluate('!!document.querySelector(".loft-outgoing")'), false, 'Paused wrap is instant')
  await size(24)
  await click('[aria-label="Play animation"]')
  await until(playing)
  await cameraChecks({ evaluate, click, until, snapshot })
  await click('[aria-label="Reset view"]')
  await size(12)
  await click('[data-seat="7"]')
  await until('document.querySelector("[data-team=\'2\']").getAttribute("aria-pressed")==="true"')
  await click('[aria-label="Reset view"]')
  console.log('Loft smoke passed: rain, two mugs, three workers, static wall, pause, resume and camera navigation')
}
