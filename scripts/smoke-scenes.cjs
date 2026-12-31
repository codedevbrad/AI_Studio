const assert = require('node:assert/strict')

// Uses the disposable audio, mesh and image written by smoke-previews.
module.exports = async ({ game, feature, page, click, rendered, until, evaluate, fill, choose, read, fits, snapshot, reload }) => {
  const picture = 'Assets/Preview/Leaf.png'
  const model = 'Assets/Preview/Cabin.blend'
  const sound = 'Assets/Preview/Silence.wav'
  const scene = async () => (await read()).scenes.find(s => s.featureId === feature.id)
  const link = async (path, featureId) => {
    const request = { type: 'link', featureId, path, version: (await read()).version }
    const result = await evaluate('window.studio.gameBuild(' + JSON.stringify(game.id) + ',' + JSON.stringify(request) + ')')
    assert.equal(result.ok, true, result.error)
  }
  await page('game-build')
  await rendered('[data-game-build]')
  for (const path of [model, picture, sound]) await link(path, feature.id)
  await page('game-files')
  const select = path => '[data-inspected="' + path + '"]'
  await rendered(select(model))
  await click('[data-file-tab="scene"]')
  await rendered('#scene-reference')
  await rendered(select(model))
  await choose('scene-reference', picture)
  await rendered('[data-use-scene]')
  await click('[data-use-scene]')
  await rendered('[data-place-pin]')
  await click('[data-place-pin]')
  await rendered('#scene-x')
  await fill('scene-x', '21')
  await fill('scene-y', '62')
  await click('[data-save-pin]')
  await rendered('[data-scene-pin="1"]')
  assert.deepEqual((await scene()).pins, [{ path: model, x: 21, y: 62 }])
  await click('[data-scene-file="' + sound + '"]')
  await rendered(select(sound))
  await click('[data-scene-pin="1"]')
  await rendered(select(model))
  await fits('Scene inspector')
  await snapshot('game-files-scene')
  await click('[data-place-pin]')
  await rendered('.gf-scene-target')
  await evaluate(`(() => {
    const btn = document.querySelector('.gf-scene-target')
    const b = btn.getBoundingClientRect()
    btn.dispatchEvent(new MouseEvent('click', { bubbles:true, clientX:b.left + b.width * .63, clientY:b.top + b.height * .4, detail:1 }))
  })()`)
  await click('[data-save-pin]')
  await rendered('[data-place-pin]')
  assert.ok(Math.abs((await scene()).pins[0].x - 63) < 1)
  await click('[data-file-tab="explorer"]')
  await rendered('.fw-info [data-scene-image]')
  await reload()
  await rendered('.fw-info [data-scene-image]')
  await click('[data-file-tab="scene"]')
  await rendered('[data-scene-pin="1"]')
  await click('[data-remove-pin]')
  await until('!document.querySelector("[data-scene-pin]")')
  assert.deepEqual((await scene()).pins, [])
  await click('[data-clear-scene]')
  await until('!document.querySelector("[data-clear-scene]")')
  assert.equal(await scene(), undefined)
  console.log('Scene inspector passed: image, numbered pin, selection, move, reload, clear')
}
