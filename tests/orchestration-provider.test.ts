import { expect, it, vi } from 'vitest'
import { ProviderController, supportedDirectory } from '../src/main/orchestration/provider'
import { isModelId, type ProviderCheck } from '../src/shared/orchestration'

const ready: ProviderCheck = {
  status: 'ready',
  auth: 'chatgpt',
  models: ['gpt-5.2'],
  truncated: false,
}
function settings() {
  let value: string | null = null
  return {
    getSetting: () => value,
    setSetting: (key: string, v: string) => {
      expect(key).toBe('orchestration:mode')
      value = v
    },
  }
}
it('keeps only the preference across sessions and never enables dispatch', async () => {
  const db = settings()
  const check = vi.fn(async () => ready)
  const controller = new ProviderController(check)
  expect(await controller.request(db, { type: 'read' })).toMatchObject({
    state: { mode: 'disabled', last: null, dispatch: false },
  })
  for (const action of [
    null,
    {},
    { type: 'check', command: 'cmd' },
    { type: 'run' },
    { type: 'set', mode: 'codex' },
    { type: 'set', mode: 'auto' },
  ])
    expect(await controller.request(db, action)).toMatchObject({ ok: false })
  expect(await controller.request(db, { type: 'set', mode: 'manual' })).toMatchObject({
    state: { mode: 'manual' },
  })
  expect(check).not.toHaveBeenCalled()
  expect(await controller.request(db, { type: 'check' })).toMatchObject({
    state: { last: ready, mode: 'manual' },
  })
  expect(await controller.request(db, { type: 'set', mode: 'codex' })).toMatchObject({
    state: { mode: 'codex', dispatch: false },
  })
  expect(check).toHaveBeenCalledTimes(1)
  expect(await new ProviderController(check).request(db, { type: 'read' })).toMatchObject({
    state: { mode: 'codex', last: null, dispatch: false },
  })
})
it('cancels concurrent checks and prevents use after close', async () => {
  const db = settings()
  const controller = new ProviderController(
    (signal) => new Promise((resolve) => signal.addEventListener('abort', () => resolve(ready))),
  )
  const pending = controller.request(db, { type: 'check' })
  expect(await controller.request(db, { type: 'check' })).toMatchObject({ ok: false })
  await controller.request(db, { type: 'cancel' })
  expect(await pending).toMatchObject({ state: { last: { status: 'cancelled', models: [] } } })
  const again = controller.request(db, { type: 'check' })
  controller.close()
  expect(await again).toMatchObject({ ok: false })
  expect(await controller.request(db, { type: 'read' })).toMatchObject({ ok: false })
})
it('reports missing access and hides diagnostic exceptions', async () => {
  const db = settings()
  const controller = new ProviderController(async () => {
    throw Error('private error')
  })
  expect(await controller.request(db, { type: 'check' })).toMatchObject({
    state: { last: { status: 'failed', models: [] } },
  })
  const missing = new ProviderController(async () => ({
    auth: 'unknown',
    models: [],
    truncated: false,
    status: 'unavailable',
  }))
  expect(await missing.request(db, { type: 'check' })).toMatchObject({
    state: { last: { status: 'unavailable' }, dispatch: false },
  })
})
it('restricts executable discovery and model identifiers', () => {
  const dir = String.raw`C:\Program Files\WindowsApps\OpenAI.Codex_26.1218.6710.0_x64__2p2nqsd0c76g0\app\resources`
  expect(supportedDirectory(dir)).toBe(true)
  for (const candidate of [
    dir.replace('C:', '.'),
    dir.replace('OpenAI', 'Other'),
    dir.replace('WindowsApps', 'Temp'),
    '.',
    dir + '\\..\\resources',
  ])
    expect(supportedDirectory(candidate)).toBe(false)
  for (const candidate of ['o4-mini', 'gpt-6.1-sol', 'gpt-5.4', 'codex-mini-latest'])
    expect(isModelId(candidate)).toBe(true)
  for (const candidate of [
    '',
    'gpt-5.4;rm',
    'gpt-5.4\n',
    'gpt-admin',
    'o4/../../file',
    'codex-' + 'a'.repeat(90),
  ])
    expect(isModelId(candidate)).toBe(false)
})
