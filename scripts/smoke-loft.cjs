const assert = require('node:assert/strict')
const { setTimeout: wait } = require('node:timers/promises')

module.exports = async function checkLoft({ evaluate, click, until }) {
  const playing = 'document.querySelector(".office canvas").dataset.playing === "true"'
  if (!(await evaluate(playing))) await click('[aria-label="Play animation"]')
  await until(playing)
  const sample = () => evaluate(`(() => {
    const c = document.querySelector('.office canvas').getContext('2d')
    return [[90,14,455,52],[203,204,18,33],[401,204,18,33],
      [70,175,115,100],[250,175,110,100],[463,175,110,100],[110,105,300,32]]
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
  console.log('Loft smoke passed: rain, two mugs, three workers, static wall, pause and resume')
}
