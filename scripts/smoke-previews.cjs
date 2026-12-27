const assert = require('node:assert/strict')
const { Buffer } = require('node:buffer')
const { mkdirSync, writeFileSync } = require('node:fs')
const { join } = require('node:path')

// One asymmetric triangle, with optional invalid resource references.
function model(extra = {}) {
  const json = JSON.stringify({
    asset: { version: '2.0' },
    buffers: [{ byteLength: 36 }],
    bufferViews: [{ buffer: 0, byteLength: 36 }],
    accessors: [{ bufferView: 0, componentType: 5126, count: 3, type: 'VEC3' }],
    meshes: [{ primitives: [{ attributes: { POSITION: 0 } }] }],
    nodes: [{ mesh: 0 }],
    scenes: [{ nodes: [0] }],
    ...extra,
  })
  const size = Math.ceil(json.length / 4) * 4
  const data = Buffer.alloc(28 + size + 36)
  data.write('glTF')
  data.writeUInt32LE(2, 4)
  data.writeUInt32LE(data.length, 8)
  data.writeUInt32LE(size, 12)
  data.write('JSON', 16)
  data.write(json.padEnd(size), 20)
  data.writeUInt32LE(36, 20 + size)
  data.write('BIN', 24 + size)
  data.writeFloatLE(1, 28 + size + 12)
  data.writeFloatLE(1, 28 + size + 28)
  return data
}

// Called only with the disposable game created by smoke-workspaces.
module.exports = async ({ game, page, until, rendered, click, evaluate, fits, snapshot }) => {
  prepare(game)

  await page('game-build')
  await rendered('[data-game-build] h1')
  await page('game-files')
  await rendered('[data-game-files] h1')
  await rendered('[data-file-tab="assets"]')
  await click('[data-file-tab="assets"]')
  const open = async (file) => {
    const target = '[data-asset="Assets/Preview/' + file + '"]'
    await rendered(target)
    await click(target)
    await rendered('[data-show-preview]')
    await click('[data-show-preview]')
  }
  const close = () => click('[data-close-file]')
  await open('Leaf.png')
  await until(
    'document.querySelector(\'[data-game-files] img[alt="Game asset preview"]\')?.naturalWidth === 1',
  )
  await close()
  await open('Silence.wav')
  await until('document.querySelector("[data-game-files] audio")?.readyState >= 1')
  assert.equal(await evaluate('document.querySelector("[data-game-files] audio").paused'), true)
  await close()
  await open('Cabin.blend')
  const canvas = 'document.querySelector("[data-game-files] figure canvas")'
  // Keep pixel data inside the renderer. Rotation and zoom change the footprint.
  const picture =
    '((c) => { if (!c) return 0; const pixels = c.getContext("2d").getImageData(0,0,c.width,c.height).data; let count = 0; for (let i=3; i<pixels.length; i+=4) if(pixels[i]) count++; return count })(' +
    canvas +
    ')'
  await until(picture + ' > 0')
  const initial = await evaluate(picture)
  await click('[data-game-files] button[aria-label="Rotate left"]')
  await until(picture + ' !== ' + JSON.stringify(initial))
  const rotated = await evaluate(picture)
  await click('[data-game-files] button[aria-label="Zoom in"]')
  await until(picture + ' !== ' + JSON.stringify(rotated))
  await evaluate(
    'Array.from(document.querySelectorAll("[data-game-files] figure button")).find(b => b.textContent === "Fit model").click()',
  )
  await until(picture + ' === ' + JSON.stringify(initial))
  await fits('Static GLB preview')
  await snapshot('game-files-model')
  await close()
  for (const file of ['Invalid.glb', 'Unsupported.glb']) {
    await open(file)
    await rendered('[data-preview-error]')
    assert.equal(await evaluate(canvas + ' === null'), true)
    await close()
  }
  console.log(
    'Preview smoke passed: PNG, WAV, companion GLB, camera controls and unsupported files',
  )
}

function prepare(game) {
  const dir = join(game.root, 'Assets', 'Preview')
  mkdirSync(dir)
  const write = (name, data) => writeFileSync(join(dir, name), data, { flag: 'wx' })
  write(
    'Leaf.png',
    Buffer.from(
      'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=',
      'base64',
    ),
  )
  write(
    'Silence.wav',
    Buffer.from(
      '524946462600000057415645666d74201000000001000100401f0000401f00000100080064617461020000008080',
      'hex',
    ),
  )
  write('Cabin.blend', 'Source file fixture only')
  write('Cabin.glb', model())
  write('Invalid.glb', 'invalid')
  write('Unsupported.glb', model({ images: [{ uri: 'https://example.invalid/blocked.png' }] }))
}

module.exports.prepare = prepare
