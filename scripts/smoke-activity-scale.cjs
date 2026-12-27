const assert = require('node:assert/strict')
const { spawnSync } = require('node:child_process')
const { mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } = require('node:fs')
const { tmpdir } = require('node:os')
const { basename, dirname, join } = require('node:path')

// The parent owns the profile across two real app processes. Both stages
// must finish their assertions, even when the timing target is missed.
function checkedProfile(path) {
  const profile = realpathSync.native(path)
  assert.equal(dirname(profile), realpathSync.native(tmpdir()))
  assert.match(basename(profile), /^studio-activity-scale-[a-zA-Z0-9]{6}$/)
  return profile
}

if (!process.versions.electron) {
  const profile = checkedProfile(mkdtempSync(join(tmpdir(), 'studio-activity-scale-')))
  try {
    writeFileSync(
      join(profile, '.gitconfig'),
      '[user]\nname = Studio Fixture\nemail = activity@example.invalid\n',
      { flag: 'wx' },
    )
    for (const stage of ['seed', 'verify']) {
      const child = spawnSync(require('electron'), [process.argv[1], stage, profile], {
        stdio: 'inherit',
        windowsHide: true,
        timeout: 240000,
        env: { ...process.env, HOME: profile, XDG_CONFIG_HOME: join(profile, '.config') },
      })
      if (child.error) throw child.error
      assert.equal(child.status, 0, 'Activity scale failed during ' + stage)
      assert.equal(readFileSync(join(profile, stage + '.done'), 'utf8'), stage)
    }
    const { single, burst } = JSON.parse(readFileSync(join(profile, 'expected.json'), 'utf8'))
    assert.ok(
      single < 1000 && burst < 1000,
      'Missed the subsecond desk target. Single ' + single + ' ms, burst ' + burst + ' ms.',
    )
    console.log('Activity scale passed across three games and two independent Electron launches.')
  } finally {
    assert.equal(checkedProfile(profile), profile)
    rmSync(profile, { recursive: true, force: true, maxRetries: 5 })
  }
} else {
  const { app, shell } = require('electron')
  // Desktop-only guard, installed before loading the application. Creating
  // the three disposable repositories requires Git. Task actions require
  // neither a second application nor an external link.
  const { ChildProcess } = require('node:child_process')
  const spawn = ChildProcess.prototype.spawn
  let unexpected = 0
  function deny() {
    unexpected++
    throw new Error('Unexpected external launch during an activity test.')
  }
  ChildProcess.prototype.spawn = function (options) {
    if (!/^git(?:\.exe)?$/i.test(basename(options.file))) return deny()
    return spawn.call(this, options)
  }
  shell.openPath = deny
  shell.openExternal = deny
  const [stage, path] = process.argv.slice(2)
  assert.ok(['seed', 'verify'].includes(stage))
  const profile = checkedProfile(path)
  app.setName('AI Studio Smoke')
  app.setPath('userData', profile)
  app.disableHardwareAcceleration()
  app.commandLine.appendSwitch('studio-smoke')
  app.once('browser-window-created', (_event, window) => {
    window.webContents.setBackgroundThrottling(false)
    window.webContents.once('did-finish-load', async () => {
      try {
        assert.equal(window.webContents.getURL(), 'studio://app/index.html')
        window.setContentSize(1440, 900)
        await require('./smoke-activity-fixture.cjs')({ stage, profile, window })
        assert.equal(unexpected, 0)
        writeFileSync(join(profile, stage + '.done'), stage, { flag: 'wx' })
        window.close()
      } catch (error) {
        console.error(error)
        app.exit(1)
      }
    })
  })
  require('../out/main/index.js')
}
