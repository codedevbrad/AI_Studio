import type {} from '../src/renderer/src/env'
import { afterEach, expect, test, vi } from 'vitest'
import { defaults, type IntegrationReply, type IntegrationAction } from '../src/shared/integration'

function deferred() {
  let resolve!: (reply: IntegrationReply) => void
  const promise = new Promise<IntegrationReply>(finish => { resolve = finish })
  return { promise, resolve }
}

afterEach(() => {
  vi.unstubAllGlobals()
  vi.resetModules()
})

test('preferences preserve edits during initial read and serialize rapid changes', async () => {
  const { loadPreferences, usePreferences } = await import('../src/renderer/src/app/preferences')
  const read = deferred()
  const write = deferred()
  const integration = vi.fn<(action: IntegrationAction) => Promise<IntegrationReply>>()
    .mockReturnValueOnce(read.promise)
    .mockReturnValueOnce(write.promise)
    .mockImplementation(async action => {
      if (action.type !== 'save') throw new Error()
      return { ok: true, type: 'preferences', preferences: action.preferences }
    })
  vi.stubGlobal('window', { studio: { integration } })
  const restoring = loadPreferences()
  const { update } = usePreferences.getState()
  update({ width: 38 })
  expect(integration).toHaveBeenCalledTimes(1)
  const stored = { ...defaults, feed: false }
  read.resolve({ ok: true, type: 'preferences', preferences: stored })
  await Promise.resolve()
  await Promise.resolve()
  expect(integration).toHaveBeenLastCalledWith({ type: 'save', preferences: { ...stored, width: 38 } })
  update({ width: 39 })
  update({ width: 40, motion: true })
  expect(integration).toHaveBeenCalledTimes(2)
  write.resolve({ ok: false, error: 'Temporarily unavailable' })
  await restoring
  expect(integration).toHaveBeenCalledTimes(3)
  expect(integration).toHaveBeenLastCalledWith({
    type: 'save', preferences: { ...stored, width: 40, motion: true },
  })
  expect(usePreferences.getState().persistence).toBe('saved')
})

test('a failed read never overwrites storage and a failed write is visible', async () => {
  const { loadPreferences, usePreferences } = await import('../src/renderer/src/app/preferences')
  const integration = vi.fn().mockRejectedValue(new Error('Offline'))
  vi.stubGlobal('window', { studio: { integration } })
  await loadPreferences()
  expect(integration).toHaveBeenCalledExactlyOnceWith({ type: 'preferences' })
  expect(usePreferences.getState().persistence).toBe('error')
  usePreferences.getState().update({ feed: false })
  await vi.waitFor(() => expect(usePreferences.getState().persistence).toBe('error'))
  expect(integration).toHaveBeenCalledTimes(2)
})
