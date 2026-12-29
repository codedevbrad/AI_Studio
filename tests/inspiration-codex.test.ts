import { spawnSync } from 'node:child_process'
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { expect, it } from 'vitest'
import { InspirationStore } from '../src/main/inspiration/store'
import { creativeBrief } from '../src/shared/inspiration-brief'
import { metadata } from '../src/shared/inspiration'

it('carries the selected classification and prompt through a chat handoff', () => {
  const info = { ...metadata('Cliff'), prompt: 'Paint a cliff', styles: ['Watercolour'] }
  expect(creativeBrief(info, 'Image')).toContain('Watercolour')
  expect(creativeBrief(info, 'GIF')).toContain('Paint a cliff')
  expect(() => creativeBrief(info, 'unknown')).toThrow()
})

it('registers artwork across processes without an open game or a project database', () => {
  const home = mkdtempSync(join(tmpdir(), 'ins-chat-'))
  const profile = join(home, 'AI Studio')
  const path = join(home, 'study.gif')
  const run = (fields: object) => spawnSync(process.execPath, ['scripts/inspiration.mjs', 'import'], {
    env: { ...process.env, APPDATA: home }, encoding: 'utf8', input: JSON.stringify({ path, ...fields }),
  })
  mkdirSync(profile)
  const store = new InspirationStore(join(profile, 'inspiration.sqlite'), join(home, 'media'))
  try {
    writeFileSync(path, Buffer.from('R0lGODlhAQABAIAAAAAAAP///ywAAAAAAQABAAACAUwAOw==', 'base64'))
    expect(run({ root: home }).status).toBe(1)
    const field = { title: 'Signal', prompt: 'Signal fire', themes: ['Gothic'] }
    const result = run(field)
    expect(result.status, result.stderr).toBe(0)
    expect(store.read().items[0]).toMatchObject({ ...field, id: JSON.parse(result.stdout).id, source: 'Codex' })
    expect(run(field).status).toBe(1)
    expect(store.read().items).toHaveLength(1)
  } finally {
    store.close()
    rmSync(home, { recursive: true, force: true })
  }
})
