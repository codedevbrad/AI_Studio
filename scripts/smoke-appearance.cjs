const assert = require('node:assert/strict')
const { setTimeout: wait } = require('node:timers/promises')

module.exports = async ({ click, evaluate, until, snapshot, team, window }) => {
  const original = await team({ type: 'read' })
  const canvas = 'document.querySelector("[data-worker-preview]")'
  const hash = () => evaluate(`(() => {
    const c = ${canvas}
    return c.getContext('2d').getImageData(0,0,c.width,c.height).data
      .reduce((h, n) => Math.imul(h ^ n, 16777619), 0)
  })()`)
  await until('!!' + canvas)
  for (const control of ['colour="Rose"', 'skin="Amber"', 'hair-colour="Copper"',
    'hair="bun"', 'clothing="jacket"', 'headwear="cap"']) {
    await click('[data-' + control + ']')
  }
  for (const option of ['glasses', 'headphones']) {
    if (!await evaluate('document.querySelector("[data-' + option + ']").checked'))
      await click('[data-' + option + ']')
  }
  await click('[data-pose="work"]')
  await click('[data-facing="right"]')
  await click('[data-zoom="1"]')
  if (await evaluate(canvas + '.dataset.paused !== "true"')) {
    const before = await hash()
    await until(`(() => {
      const c = ${canvas}
      return c.getContext('2d').getImageData(0,0,c.width,c.height).data
        .reduce((h, n) => Math.imul(h ^ n, 16777619), 0) !== ${before}
    })()`)
    await click('[data-preview-pause]')
  }
  const frozen = await hash()
  await wait(220)
  assert.equal(await hash(), frozen)
  await click('[data-facing="left"]')
  assert.notEqual(await hash(), frozen)
  const turned = await hash()
  await click('[data-zoom="2"]')
  assert.notEqual(await hash(), turned)
  await click('[data-pose="rest"]')
  await click('[data-pose="idle"]')
  await snapshot('appearance-zoom')
  await click('[data-zoom="1"]')
  await click('[data-facing="right"]')
  await click('[data-pose="work"]')
  for (const width of [680, 1440]) {
    window.setContentSize(width, width === 680 ? 620 : 900)
    await wait(150)
    assert.ok(await evaluate('Array.from(document.querySelectorAll(".emp-dialog[open], .emp-dialog fieldset")).every(d=> d.scrollWidth<=d.clientWidth+1)'))
  }
  await snapshot('employee-appearance')
  assert.deepEqual(await team({ type: 'read' }), original)
}
