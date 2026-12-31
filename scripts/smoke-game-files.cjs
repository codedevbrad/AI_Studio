const { writeFileSync, readFileSync, renameSync } = require('node:fs')
const { join } = require('node:path')
const assert = require('node:assert/strict')

module.exports = async ({
  game,
  feature,
  page,
  click,
  rendered,
  until,
  evaluate,
  fill,
  fits,
  reload,
  snapshot,
  choose,
}) => {
  const name = 'Documentation/Noise.md'
  const original = join(game.root, name)
  const notes = '# Sound rules\nUse one penalty per closed door.'
  writeFileSync(original, notes, { flag: 'wx' })
  const get = (id, request) =>
    evaluate('window.studio.gameFiles(' + JSON.stringify(id) + ',' + JSON.stringify(request) + ')')
  assert.equal((await get('another-game', { type: 'catalog' })).ok, false)
  assert.equal((await get(game.id, { type: 'text', path: '../Noise.md' })).ok, false)
  assert.equal((await get(game.id, { type: 'catalog', root: 'C:/' })).ok, false)
  await page('game-files')
  await rendered('[data-game-files] h1')
  await rendered('[data-workspace-view="explorer"]')
  await rendered('[data-pick="' + name + '"]')
  await click('[data-pick="' + name + '"]')
  await click('[data-edit-note]')
  await fill('file-purpose', 'Door sound reference')
  await fill('file-reason', 'Share a single example.')
  await choose('file-origin', 'modified')
  await click('[data-save-note]')
  await until('document.querySelector(".fw-info")?.innerText.includes("Door sound reference")')
  await rendered('[data-folder="starter"][aria-pressed=true]')
  await click('[data-locate]')
  await rendered('[data-file-tree] .gf-selected')
  await click('[data-tree-scope]')
  await rendered('[data-file-tree] .gf-selected')
  await click('[data-return-view]')
  await rendered('[data-inspected="' + name + '"]')
  await fits('Game Files')
  await reload()
  await rendered('[data-game-files] h1')
  await rendered('#file-tools')
  await choose('file-tools', 'tree')
  await rendered('#file-query')
  await fill('file-query', 'noise.md')
  // The selected workspace's watcher should refresh the inventory in place.
  const added = 'Documentation/AmbientNoise.md'
  writeFileSync(join(game.root, added), '# Ambient noise', { flag: 'wx' })
  await rendered('[data-file="' + added + '"]')
  assert.equal(await evaluate('document.getElementById("file-query").value'), 'noise.md')
  await rendered('[data-file="' + name + '"]')
  await click('[data-file="' + name + '"]')
  await rendered('#link-feature')
  await choose('link-feature', feature.id)
  await click('[data-link-file]')
  await rendered('[data-linked-feature]')
  await rendered('[data-file-text]')
  assert.equal(await evaluate('document.querySelector("[data-file-text]").textContent'), notes)
  await snapshot('linked-file')
  await click('[data-linked-feature]')
  await rendered('[data-open-reference]')
  await click('[data-open-folder]')
  await rendered('[data-inspected="' + name + '"]')
  await click('[data-toggle-pack]')
  await rendered('[data-toggle-pack][aria-pressed=true]')
  await fits('Reusable pack')
  await snapshot('folder-explorer')
  await click('[data-inspect-file]')
  await rendered('[data-linked-feature]')
  await click('[data-linked-feature]')
  await rendered('[data-open-reference]')
  await click('[data-new-revision]')
  await fill('revision-title', 'Document attenuation')
  await fill('revision-reason', 'Share the test case with the environment team.')
  await click('.gb-form fieldset fieldset input[type=checkbox]')
  await click('[data-save-revision]')
  await rendered('[data-revision="2"]')
  await page('game-files')
  await rendered('#file-tools')
  await choose('file-tools', 'decisions')
  await rendered('[data-revision="2"]')
  await click('[data-revision="2"]')
  await rendered('[data-revision-file]')
  const renamed = join(game.root, 'Documentation', 'noise.md')
  renameSync(original, renamed)
  await click('[data-revision-file]')
  await rendered('[data-file-revision="2"]')
  await rendered('[data-linked-feature]')
  renameSync(renamed, original)
  await click('[data-linked-feature]')
  await rendered('[data-open-reference]')
  renameSync(original, original + '.old')
  await click('[data-open-reference]')
  await rendered('[data-missing-file]')
  await click('a.gf-link')
  await rendered('[data-unlink-file]')
  await click('[data-unlink-file]')
  await until('!document.querySelector("[data-open-reference]")')
  assert.equal(readFileSync(original + '.old', 'utf8'), notes)
  renameSync(original + '.old', original)
  const code = join(game.root, 'Unreal', 'Noise.cpp')
  writeFileSync(code, '// <img src=x> is data', { flag: 'wx' })
  await page('game-files')
  await rendered('#file-tools')
  await choose('file-tools', 'logic')
  await rendered('[data-file="Unreal/Noise.cpp"]')
  await click('[data-file="Unreal/Noise.cpp"]')
  await rendered('[data-file-text]')
  assert.equal(
    await evaluate('document.querySelector("[data-file-text]").textContent'),
    '// <img src=x> is data',
  )
  assert.equal(await evaluate('document.querySelector("[data-file-text] img")'), null)
  console.log('Game Files passed: selected game, navigation, tree search, missing file and unlink')
}
