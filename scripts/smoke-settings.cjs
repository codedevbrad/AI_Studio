const assert = require('node:assert/strict')
const { randomUUID } = require('node:crypto')
const { once } = require('node:events')
const { mkdirSync, realpathSync, writeFileSync } = require('node:fs')
const { basename, dirname, join } = require('node:path')
const { tmpdir } = require('node:os')
const { dialog } = require('electron')

const defaults = {
  feed: true, workers: true, checklist: false, motion: false, width: 32, height: 26,
  expandWork: true, operationsFilter: 'all',
  base: 'Mineral', accent: '#64f4fa',
}
const query = input => 'window.studio.integration(' + JSON.stringify(input) + ')'
const find = selector => 'document.querySelector(' + JSON.stringify(selector) + ')'

async function empty({ profile, window, evaluate, until, show, click, snapshot, action }) {
  const home = realpathSync.native(profile)
  assert.equal(dirname(home), realpathSync.native(tmpdir()))
  assert.match(basename(home), /^studio-check-[a-zA-Z0-9]{6}$/)
  const library = await action('refresh')
  assert.equal(realpathSync.native(library.databaseFile), join(home, 'studio.sqlite'))
  assert.equal(library.projects.length, 0)
  const check = async (key, value) => {
    await until(query({ type: 'preferences' }) + '.then(r => r.ok && r.preferences.' + key +
      ' === ' + JSON.stringify(value) + ')')
    await show('[data-persistence=saved]')
  }
  const reload = async () => {
    const loaded = once(window.webContents, 'did-finish-load')
    window.webContents.reload()
    await loaded
    await show('nav a[href="/settings"]')
    await click('nav a[href="/settings"]')
    await show('[data-persistence=saved]')
    await show('[data-integration=ready]')
  }

  await show('[data-integration-status=None]')
  await show('[data-diagnostics=idle]')
  await show('[data-persistence=saved]')
  const prefs = () => evaluate(query({ type: 'preferences' }) + '.then(r => r.preferences)')
  assert.deepEqual(await prefs(), defaults)
  for (const input of [
    { type: 'diagnose', projectId: randomUUID() }, { type: 'launch' },
    { type: 'save', preferences: { ...defaults, autoApprove: true } },
    { type: 'save', preferences: { ...defaults, operationsFilter: 'unknown' } },
  ]) assert.equal((await evaluate(query(input))).ok, false)
  assert.deepEqual(await prefs(), defaults)
  await click('[data-pref=workers]')
  await check('workers', false)
  await click('[data-pref=expandWork]')
  await check('expandWork', false)
  await click('[data-pref=motion]')
  await check('motion', true)
  await evaluate(`(() => {
    const select = document.querySelector('[data-pref=operationsFilter]')
    select.value = 'attention'
    select.dispatchEvent(new Event('change', { bubbles: true }))
  })()`)
  await check('operationsFilter', 'attention')
  await reload()
  await show('[data-pref=motion]:checked')
  await show('[data-pref=workers]:not(:checked)')
  await show('[data-pref=expandWork]:not(:checked)')
  await show('.shell[data-reduced=true]')
  assert.equal(await evaluate(find('[data-pref=operationsFilter]') + '.value'), 'attention')
  assert.deepEqual(await prefs(), { ...defaults, workers: false, expandWork: false, motion: true, operationsFilter: 'attention' })
  await click('[data-pref-reset]')
  await check('motion', false)
  assert.deepEqual(await prefs(), defaults)
  await snapshot('settings-empty')

  // Stand in only for the native descriptor picker. The test owns the entire
  // temporary folder and never launches Unreal or selects an existing game.
  const folder = join(home, 'SettingsFixture')
  mkdirSync(folder)
  const file = join(folder, 'SettingsFixture.uproject')
  writeFileSync(file, JSON.stringify({ FileVersion: 3, EngineAssociation: 'Fixture' }), { flag: 'wx' })
  const open = dialog.showOpenDialog
  let created
  try {
    dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [file] })
    created = await action('create', { kind: 'import', name: 'Settings fixture', description: '' })
  } finally {
    dialog.showOpenDialog = open
  }
  const id = created.activeId
  assert.ok(id)
  assert.equal(created.projects.find(project => project.id === id).descriptor, file)
  await reload()
  await show('[data-integration-status=Connected]')
  await show('[data-diagnostics=idle]')
  assert.deepEqual((await evaluate(query({ type: 'status', projectId: id }))).status.diagnostics, [])
  await click('[data-diagnose]')
  await show('[data-diagnostics=ready]')
  await show('[data-diagnostic=pass]')
  assert.equal(await evaluate('document.querySelectorAll("[data-diagnostic=pass]").length'), 3)
  await snapshot('settings-connected')
  writeFileSync(file, '{')
  await click('[data-integration-refresh]')
  await show('[data-integration-status=Disconnected]')
  await click('[data-diagnose]')
  await show('[data-diagnostic=fail]')
  await snapshot('settings-disconnected')
  assert.deepEqual((await evaluate('window.studio.workSessions(' + JSON.stringify(id) +
    ', {type:"list"})')).sessions, [])
  await action('remove', { id })
  await reload()
  await show('[data-integration-status=None]')
  assert.deepEqual(await prefs(), defaults)
  console.log('Settings passed across reload, defaults, local checks and disconnected fixture.')
}

async function active({ game, call, click, show, evaluate, until, snapshot }) {
  const before = await call('workSessions', { type: 'list' })
  const original = (await call('tasks')).snapshot
  await click('nav a[href="/settings"]')
  await show('[data-integration-game="' + game + '"]')
  await show('[data-integration-status=Planning]')
  await show('[data-diagnostics=idle]')
  const current = () => evaluate(query({ type: 'status', projectId: game }) + '.then(r => r.status)')
  const { lastReportAt } = await current()
  assert.ok(lastReportAt)
  await show('[data-integration-report]')
  assert.equal(await evaluate(find('[data-integration-report]') + '.dateTime'), lastReportAt)
  for (const [key, expected] of Object.entries({ open: 1, stale: 0, blocked: 0, pendingStops: 0 })) {
    await until(find('[data-integration-count=' + key + ']') + '?.textContent.trim() === "' + expected + '"')
  }
  await click('[data-diagnose]')
  await show('[data-diagnostics=ready]')
  await show('[data-diagnostic=pass]')
  await snapshot('settings-active')
  assert.equal((await current()).lastReportAt, lastReportAt)
  assert.deepEqual(await call('workSessions', { type: 'list' }), before)
  assert.deepEqual((await call('tasks')).snapshot, original)
  await click('[data-settings-team]')
  await show('[data-team-page=team]')
  await click('nav a[href="/settings"]')
  await show('[data-settings-skills]')
  await click('[data-settings-skills]')
  await show('[data-team-page=skills]')
  console.log('Settings diagnostics preserved the active employee attempt and task stage.')
}

module.exports = { empty, active }
