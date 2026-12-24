const { dialog } = require('electron')
const assert = require('node:assert/strict')
const { mkdirSync, writeFileSync, existsSync, readFileSync, realpathSync } = require('node:fs')
const { join, resolve } = require('node:path')

// Exercise the bundled main process with real SQLite, disk and Git. Stand in for
// the OS dialog only. Never use an existing project or the default games root.
module.exports = async function checkWorkspace(profile, action) {
  const home = realpathSync.native(profile)
  const root = join(home, 'Games')
  mkdirSync(root)
  process.env.HOME = home
  process.env.XDG_CONFIG_HOME = join(home, '.config')
  writeFileSync(join(home, '.gitconfig'), '[user]\nname = Local Test\nemail = test@example.invalid\n', {
    flag: 'wx',
  })
  const save = dialog.showSaveDialog
  const open = dialog.showOpenDialog
  const backup = join(home, 'snapshot.sqlite')
  const choose = (file) => {
    dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [file] })
  }
  try {
    choose(root)
    const configured = await action('pickRoot')
    assert.equal(configured.gamesRoot, root)
    const state = await action('create', { name: 'Loft', description: '', kind: 'workspace' })
    const id = state.activeId
    const game = state.projects.find((p) => p.id === id)
    assert.equal(game.root, join(root, 'Loft'))
    assert.equal(game.gitIssue, null)
    assert.equal(game.git, true)
    assert.equal(game.status, 'Planning')
    const file = join(game.root, 'Unreal', 'Fixture.uproject')
    const source = JSON.stringify({ FileVersion: 3, EngineAssociation: 'StudioFixture' })
    writeFileSync(file, source, { flag: 'wx' })
    choose(file)
    const linked = await action('link', { id })
    assert.equal(linked.projects[0].status, 'Connected')
    assert.equal(linked.projects[0].engine, 'StudioFixture')
    choose(resolve('docs/design/studiofeel/attic-studio.png'))
    const covered = await action('artwork', { id })
    assert.match(covered.projects[0].artwork, /^data:image\/jpeg;base64,/)
    dialog.showSaveDialog = async () => ({ canceled: false, filePath: backup })
    await action('backup')
    assert.ok(existsSync(backup))
    assert.equal((await action('remove', { id })).projects.length, 0)
    assert.equal(readFileSync(file, 'utf8'), source)
    assert.ok(existsSync(join(game.root, '.git', 'HEAD')))
    await action('resetRoot')
    console.log('Workspace smoke passed: Git, Unreal fixture, cover, backup, safe removal')
  } finally {
    dialog.showOpenDialog = open
    dialog.showSaveDialog = save
  }
}
