// Exercise the public desktop UI and import client against one disposable,
// project-free profile. Never read a live library or call a media provider.
const { app, clipboard, dialog, nativeImage } = require('electron')
const assert = require('node:assert/strict')
const { Blob, Buffer } = require('node:buffer')
const { execFile } = require('node:child_process')
const { once } = require('node:events')
const { mkdirSync, mkdtempSync, rmSync, writeFileSync } = require('node:fs')
const { tmpdir } = require('node:os')
const { join, resolve } = require('node:path')
const { setTimeout: wait } = require('node:timers/promises')

const temp = mkdtempSync(join(tmpdir(), 'studio-inspiration-'))
const profile = join(temp, 'AI Studio')
mkdirSync(profile)
app.setName('AI Studio Inspiration Smoke')
app.setPath('userData', profile)
app.disableHardwareAcceleration()
app.commandLine.appendSwitch('studio-smoke')
app.on('quit', () => {
  try {
    rmSync(temp, { recursive: true, force: true, maxRetries: 3 })
  } catch {
    // Chromium can still have cache files open until exit.
  }
})

const prompt = 'Study contrasting silhouettes in motion.'
function importFile(name, title, bytes, tags) {
  const path = join(temp, name)
  writeFileSync(path, bytes, { flag: 'wx' })
  return new Promise((done, fail) => {
    const child = execFile(process.execPath, [
      '--disable-warning=MODULE_TYPELESS_PACKAGE_JSON', resolve('scripts/inspiration.mjs'), 'import',
    ], {
      windowsHide: true, timeout: 15000,
      env: { ...process.env, APPDATA: temp, ELECTRON_RUN_AS_NODE: '1' },
    }, error => error ? fail(error) : done())
    child.stdin.end(JSON.stringify({ path, title, categories: ['Characters'], prompt, ...tags }))
  })
}

// Record a few coloured frames using the actual Chromium WebM encoder.
// No external codecs, user content or recording devices are needed.
const videoFixture = `(async () => {
  const canvas = document.createElement('canvas')
  canvas.width = 64
  canvas.height = 32
  const pen = canvas.getContext('2d')
  const stream = canvas.captureStream(15)
  try {
    const recorder = new MediaRecorder(stream, { mimeType: 'video/webm;codecs=vp8' })
    const chunks = []
    const complete = new Promise((done, fail) => {
      recorder.ondataavailable = event => chunks.push(event.data)
      recorder.onstop = done
      recorder.onerror = () => fail(Error('Could not record the fixture.'))
    })
    recorder.start()
    for (let index = 0; index < 6; index++) {
      pen.fillStyle = index % 2 ? '#d97122' : '#097b6a'
      pen.fillRect(0, 0, 64, 32)
      await new Promise(done => setTimeout(done, 90))
    }
    recorder.stop()
    await complete
    return new Blob(chunks).arrayBuffer()
  } finally {
    stream.getTracks().forEach(track => track.stop())
  }
})()`

// Stub only the OS pickers and clipboard. All reads, copies, backups and
// restores use the actual bridge and a catalogue checked to be disposable.
async function storage(read) {
  const run = async command => {
    const reply = await read('window.studio.inspiration(' + JSON.stringify(command) + ')')
    assert.equal(reply.ok, true, reply.error)
    return reply.library
  }
  const original = await run({ type: 'read' })
  assert.equal(resolve(original.root), join(profile, 'media'))
  assert.equal(original.items.length, 3)
  const metadata = { ...original.items[0], title: 'Imported sample' }
  const fixture = join(temp, 'import.png')
  const sample = value => nativeImage.createFromBitmap(Buffer.alloc(64, value), { width: 4, height: 4 })
  writeFileSync(fixture, sample(255).toPNG(), { flag: 'wx' })
  const backup = join(temp, 'backup')
  const moved = join(temp, 'moved')
  const restored = join(temp, 'restored')
  for (const path of [backup, moved, restored]) mkdirSync(path)
  const answers = [fixture, backup, moved, backup, restored]
  const { showOpenDialog, showMessageBox } = dialog
  const clipboardRead = clipboard.read
  const readSample = async () => [{ types: ['image/png'], getType: async () => new Blob([sample(128).toPNG()]) }]
  try {
    dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [answers.shift()] })
    dialog.showMessageBox = async () => ({ response: 1 })
    clipboard.read = readSample
    assert.equal(clipboard.read, readSample)
    const picked = await run({ type: 'pick', metadata })
    assert.equal(picked.items.length, 4)
    await run({ type: 'backup' })
    assert.equal((await run({ type: 'move' })).root, moved)
    const pasted = await run({ type: 'paste', metadata: { ...metadata, title: 'Pasted sample' } })
    assert.equal(pasted.items.length, 5)
    const after = await run({ type: 'restore' })
    assert.equal(after.root, restored)
    assert.deepEqual(after.items, picked.items)
    assert.equal(answers.length, 0)
  } finally {
    dialog.showOpenDialog = showOpenDialog
    dialog.showMessageBox = showMessageBox
    clipboard.read = clipboardRead
  }
  const forged = await read(`(async () => {
    try {
      const result = await window.studio.inspiration({ type: 'drop', paths: ['forged'] })
      return result.ok
    } catch { return false }
  })()`)
  assert.equal(forged, false)
  const browserFile = await read(`(async () => {
    try {
      return (await window.studio.importReferences([new File(['bad'], 'sample.png')], {})).ok
    } catch { return false }
  })()`)
  assert.equal(browserFile, false)
}

async function exercise(window) {
  const contents = window.webContents
  const read = source => contents.executeJavaScript(source, true)
  const get = selector => 'document.querySelector(' + JSON.stringify(selector) + ')'
  async function until(expression) {
    for (let i = 0; i < 160; i++) {
      if (await read(expression)) return
      await wait(50)
    }
    throw Error('Timed out checking ' + expression)
  }
  const show = selector => until('!!' + get(selector))
  async function click(selector) {
    await show(selector)
    await read(get(selector) + '.click()')
    await wait(40)
  }
  async function fill(selector, text) {
    await show(selector)
    await read(`(() => {
      const input = ${get(selector)}
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(input, ${JSON.stringify(text)})
      input.dispatchEvent(new Event('input', { bubbles: true }))
    })()`)
  }
  async function snapshot(name) {
    if (!process.argv.includes('--snapshot')) return
    await contents.capturePage()
    await wait(400)
    writeFileSync(join('out', name + '.png'), (await contents.capturePage()).toPNG())
  }
  async function fits(width, height) {
    window.setContentSize(width, height)
    await until('Math.abs(innerWidth - ' + width + ') <= 1')
    await wait(150)
    const sizes = await read(`[document.scrollingElement, document.querySelector('main'), ...document.querySelectorAll('dialog[open]')]
      .map(el => [el.clientWidth, el.scrollWidth])`)
    for (const [client, content] of sizes) assert.ok(content <= client + 1, JSON.stringify(sizes))
  }
  const open = async () => {
    await click('nav a[href="/inspiration"]')
    await show('[data-ins-ready]')
  }
  const tab = name => click('button[data-ins-tab="' + name + '"]')
  const card = name => '[data-ins-open][aria-label="Open ' + name + '"]'
  const close = () => click('[data-ins-viewer] button[aria-label="Close viewer"]')
  const title = 'Dusk study'

  await open()
  const initial = await read('window.studio.inspiration({type:"read"})')
  assert.equal(initial.ok, true)
  assert.equal(resolve(initial.library.root), join(profile, 'media'))
  assert.deepEqual(initial.library.items, [])
  await fits(1280, 820)
  await snapshot('inspiration-empty')
  await importFile('study.png', title, Buffer.from(
    'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=',
    'base64',
  ), { categories: ['Characters', 'Lighting'], styles: ['Cel-Shaded'], themes: ['Industrial'] })
  // Do not change tabs or press refresh. The CLI import should appear automatically.
  await show(card(title))
  await until(get('[data-ins-card] canvas') + '?.width === 1')
  await click(card(title))
  await until(get('[data-ins-viewer] img') + '?.naturalWidth === 1')
  await until(get('[data-ins-viewer]') + '.textContent.includes(' + JSON.stringify(prompt) + ')')
  await click('[data-ins-viewer] [aria-label="Zoom in"]')
  await until(get('[data-ins-viewer] [aria-label="Fit image"]') + '.textContent.includes("150%")')
  await close()
  await click('[data-ins-favourite]')
  await show('[data-ins-favourite][aria-pressed="true"]')

  const reloaded = once(contents, 'did-finish-load')
  contents.reload()
  await reloaded
  await open()
  await tab('Favourites')
  await show('[data-ins-favourite][aria-pressed="true"]')
  await show(card(title))
  await tab('Discover')

  const gif = Buffer.from('47494638396101000100800000000000ffffff' +
    '21f904000a0000002c0000000001000100000202440100' +
    '21f904000a0000002c00000000010001000002024c01003b', 'hex')
  await importFile('motion.gif', 'Motion', gif, { styles: ['Cel-Shaded'], themes: ['Gothic'] })
  await click(card('Motion'))
  await click('[aria-label="Play GIF"]')
  await until(get('[data-ins-viewer] img') + '?.naturalHeight === 1')
  await close()
  await importFile('clip.webm', 'Clip', Buffer.from(await read(videoFixture)), {
    styles: ['Cartoon'], themes: ['Industrial'],
  })
  await click(card('Clip'))
  await click('[aria-label="Play video"]')
  await until(get('[data-ins-viewer] video') + '?.videoWidth === 64')
  await until(get('[data-ins-viewer] video') + '?.currentTime > 0')
  await close()
  await snapshot('inspiration')
  await click('[data-ins-layout="grid"]')
  await fits(680, 640)
  await tab('Categories')
  await fits(680, 640)
  assert.equal(await read('document.querySelectorAll("[data-ins-category]").length'), 16)
  assert.equal(await read(get('[data-ins-category="Art Direction"]')), null)
  await fits(1280, 820)
  await snapshot('inspiration-categories')
  assert.equal(await read(get('[data-ins-tab="Art direction"]')), null)
  const characters = '[data-ins-category="Characters"]'
  const lighting = '[data-ins-category="Lighting"]'
  const count = (selector, number) => until(get(selector) + '?.textContent.includes("' + number + ' reference")')
  await count(characters, 3)
  await count(lighting, 1)
  await click(lighting)
  await show(card(title))
  assert.equal(await read('document.querySelectorAll("[data-ins-card]").length'), 1)
  await click('[data-ins-all-categories]')
  await click(characters)
  await show(card(title))
  await click('[data-ins-all-categories]')
  await until('document.activeElement === ' + get(characters))
  await click('[data-ins-category="Animation"]')
  await show('.ins-gallery-empty')
  await fill('[data-ins-search]', title)
  await click('[data-ins-reset]')
  await show('.ins-gallery-empty')
  await click('[data-ins-generate]')
  await until(get('dialog[open] .ins-fields + .ins-fields select') + '?.value === "Animation"')
  const options = await read('Array.from(' + get('dialog[open] .ins-fields + .ins-fields select') + '.options, o => o.value)')
  assert.equal(options.length, 16)
  assert.ok(!options.includes('Art Direction'))
  await click('dialog[open] button[type="button"]')
  await click('[data-ins-all-categories]')

  const style = '[data-ins-picker="style"]'
  const theme = '[data-ins-picker="theme"]'
  const group = name => click('dialog[open] [data-ins-group="' + name + '"]')
  const option = name => click('dialog[open] [data-ins-option="' + name + '"]')
  async function finishPicker(action) {
    await click('dialog[open] [data-ins-' + action + ']')
    await until('!' + get('dialog[open]'))
  }
  // The previous card had focus farther down the page. Exercise keyboard dismissal
  // from the actual picker, keeping the selection and the focus return target.
  await read(get('.ins-page') + '.scrollIntoView({block:"start"})')
  await read(get(style) + '.focus()')
  await click(style)
  await group('Realism')
  await option('Photorealistic')
  await read('document.querySelector("dialog[open]").requestClose()')
  await until('document.activeElement === ' + get(style))
  await count(characters, 3)
  await click(style)
  await group('Stylised 3D')
  await click('dialog[open] [data-ins-whole-family]')
  await finishPicker('apply')
  await until(get(style) + '.textContent.includes("Stylised 3D")')
  await count(characters, 3)
  await click(style)
  await group('Stylised 3D')
  await option('Cel-Shaded')
  await fits(680, 640)
  await fits(1280, 820)
  await snapshot('inspiration-style-picker')
  await finishPicker('apply')
  await count(characters, 2)

  // Previewing a change must not alter either applied filter.
  await click(theme)
  await group('Places & eras')
  await option('Industrial')
  await fits(680, 640)
  await fits(1280, 820)
  await snapshot('inspiration-theme-picker')
  await finishPicker('cancel')
  await count(characters, 2)
  await click(theme)
  await group('Places & eras')
  await option('Industrial')
  await finishPicker('apply')
  await count(characters, 1)
  await count(lighting, 1)
  await read(get('.ins-page') + '.scrollIntoView({block:"start"})')
  await snapshot('inspiration-categories-filtered')
  await click(characters)
  await show(card(title))
  assert.equal(await read('document.querySelectorAll("[data-ins-card]").length'), 1)
  const previousWrite = clipboard.writeText
  let copied = ''
  try {
    clipboard.writeText = async text => { copied = text }
    await click('[data-ins-generate]')
    const dialog = 'dialog[aria-label="Generate with Codex"]'
    await fill(dialog + ' input', 'Test concept')
    await read(`(() => {
      const prompt = document.querySelector('dialog[open] textarea')
      Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value').set.call(prompt, 'Explore bold shadows')
      prompt.dispatchEvent(new Event('input', { bubbles: true }))
    })()`)
    await click(dialog + ' button[type=submit]:enabled')
    await until('!' + get(dialog))
    assert.ok(['Characters', 'Cel-Shaded', 'Industrial', 'Explore bold shadows'].every(text => copied.includes(text)))
  } finally {
    clipboard.writeText = previousWrite
  }
  await click('[data-ins-all-categories]')
  await count(characters, 1)
  await tab('Discover')
  await until('document.querySelectorAll("[data-ins-card]").length === 3')
  await tab('Categories')
  await count(characters, 1)
  await click('[data-ins-clear-styles]')
  await count(characters, 3)
  await click(theme)
  await group('Places & eras')
  await option('Industrial')
  await finishPicker('apply')
  await count(characters, 2)
  await click(characters)
  await show(card('Clip'))
  await show(card(title))
  assert.equal(await read('document.querySelectorAll("[data-ins-card]").length'), 2)
  await click('[data-ins-all-categories]')
  await click('[data-ins-clear-styles]')
  await fits(680, 640)
  await tab('Collections')
  await fits(680, 640)
  await click('[data-ins-new-collection]')
  await fill('[data-ins-collection-dialog] input[name=name]', 'Mood')
  await click('[data-ins-collection-dialog] [data-ins-save]')
  await show('[data-ins-collection="Mood"][aria-pressed=true]')
  await click('[data-ins-collection=""]')
  await fill('[data-ins-search]', 'dusk')
  await until('document.querySelectorAll("[data-ins-card]").length === 1')
  await show(card(title))
  await click('[data-ins-edit]')
  await show('[data-ins-editor]')
  assert.equal(await read('document.querySelectorAll("[data-ins-editor] input[name=categories]").length'), 16)
  assert.equal(await read(get('[data-ins-editor] input[value="Art Direction"]')), null)
  await click('[data-ins-editor] input[name=collections][value=Mood]')
  await click('[data-ins-editor] [data-ins-save]')
  await until('!' + get('[data-ins-editor]'))
  await click('[data-ins-reset]')
  await until('document.querySelectorAll("[data-ins-card]").length === 3')
  await click('[data-ins-collection="Mood"]')
  await until('document.querySelectorAll("[data-ins-card]").length === 1')
  await show(card(title))
  await tab('Discover')
  await click('.compact-menu')
  await click('#sidebar:popover-open button[title="Mood"]')
  await show('[data-ins-collection="Mood"][aria-pressed=true]')
  await until('document.querySelectorAll("[data-ins-card]").length === 1')
  await show(card(title))
  await tab('Favourites')
  assert.equal(await read('document.querySelectorAll("[data-ins-card]").length'), 1)
  await show(card(title))
  await click('nav a[href="/settings"]')
  await show('[data-ins-storage]')
  await fits(680, 640)
  await storage(read)
  assert.deepEqual(await read('window.studio.projects({type:"refresh"}).then(r => r.library.projects)'), [])
}

setTimeout(() => {
  console.error('Inspiration desktop test timed out')
  app.exit(1)
}, 90000)

app.once('browser-window-created', (_event, window) => {
  const contents = window.webContents
  contents.setBackgroundThrottling(false)
  contents.on('console-message', details => {
    if (details.level === 'error') console.error(details.message)
  })
  contents.once('did-finish-load', async () => {
    try {
      await exercise(window)
      console.log('Inspiration passed with CLI import, live update, PNG, GIF, WebM, favourites, reload, search, category filters, style and theme pickers, brief, collections, tabs, settings, picker, clipboard, drop rejection, move and restore')
      window.close()
    } catch (error) {
      console.error(await contents.executeJavaScript('document.body.innerText.slice(0, 700)').catch(() => ''))
      console.error(error)
      app.exit(1)
    }
  })
})
require('../out/main/index.js')
