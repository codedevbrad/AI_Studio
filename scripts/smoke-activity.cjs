const assert = require('node:assert/strict')
const { execFileSync } = require('node:child_process')
const { appendFileSync, writeFileSync, mkdirSync, realpathSync } = require('node:fs')
const { join } = require('node:path')
const { dialog } = require('electron')

// Run the real writer against an ignored game file in an isolated Electron
// profile. The only way to inspect the result here is the read-only bridge.
module.exports = async function activity({
  profile,
  action,
  evaluate,
  until,
  click,
  snapshot,
  window,
}) {
  const open = dialog.showOpenDialog
  const home = realpathSync.native(profile)
  const root = join(home, 'Games')
  mkdirSync(root)
  process.env.HOME = home
  process.env.XDG_CONFIG_HOME = join(home, '.config')
  writeFileSync(
    join(home, '.gitconfig'),
    '[user]\nname = Activity Test\nemail = activity@example.invalid\n',
    { flag: 'wx' },
  )
  try {
    dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [root] })
    assert.equal((await action('pickRoot')).gamesRoot, root)
  } finally {
    dialog.showOpenDialog = open
  }
  const create = async (name) => {
    const library = await action('create', { name, kind: 'workspace', description: '' })
    const game = library.projects.find((p) => p.id === library.activeId)
    assert.equal(game.root, join(root, name))
    assert.equal(game.gitIssue, null)
    return game
  }
  const game = await create('Lantern')
  const request = 'window.studio.activity(' + JSON.stringify(game.id) + ')'
  const hasCount = (n) => until(request + '.then(r => r.ok && r.page.records.length === ' + n + ')')
  const report = (data) =>
    JSON.parse(
      execFileSync(
        process.env.npm_node_execpath || 'node',
        [
          '--disable-warning=MODULE_TYPELESS_PACKAGE_JSON',
          'scripts/activity.mjs',
          'report',
          game.root,
          game.id,
        ],
        { windowsHide: true, encoding: 'utf8', input: JSON.stringify(data) },
      ),
    )
  const message = { type: 'work.started', payload: { summary: 'Checking an isolated example' } }
  const receipt = report(message)
  await hasCount(1)
  report({ ...message, ...receipt })
  writeFileSync(join(game.root, 'Unreal', 'Lantern.cpp'), '// test\n', { flag: 'wx' })
  await hasCount(2)
  const { page } = await evaluate(request)
  assert.deepEqual(
    page.records.map((r) => r.event.source),
    ['filesystem', 'codex'],
  )
  assert.deepEqual(page.records[0].event.payload.files, ['Unreal/Lantern.cpp'])
  assert.equal(page.records[1].event.eventId, receipt.eventId)
  assert.deepEqual(page.diagnostics, [])
  const other = await create('Fog')
  assert.equal((await evaluate(request)).ok, false)
  appendFileSync(join(game.root, '.ai-studio', 'local', 'activity.jsonl'), 'malformed\n')
  report({ type: 'test.failed', payload: { summary: 'Fixture check failed' } })
  assert.deepEqual(
    (await evaluate('window.studio.activity(' + JSON.stringify(other.id) + ')')).page.records,
    [],
  )
  await action('select', { id: game.id })
  await hasCount(3)
  const result = await evaluate(request)
  assert.equal(result.page.records[0].event.type, 'test.failed')
  assert.equal(result.page.diagnostics[0].reason, 'malformed')
  await require('./smoke-feed.cjs')({
    game,
    other,
    window,
    evaluate,
    click,
    until,
    snapshot,
    request,
    report,
  })
  await require('./smoke-evidence.cjs')({ game, window, evaluate, click, until, snapshot, report })
  await require('./smoke-office-activity.cjs')({
    game,
    other,
    window,
    evaluate,
    click,
    until,
    snapshot,
    report,
  })
  console.log(
    'Activity smoke passed: CLI to SQLite, file changes, replay, diagnostics and game switching',
  )
}
