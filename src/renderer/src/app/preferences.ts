import { create } from 'zustand'
import { defaults, type StudioPreferences } from '../../../shared/integration'

export { defaults }

interface PreferenceStore extends StudioPreferences {
  persistence: 'loading' | 'saving' | 'saved' | 'error'
  update: (values: Partial<StudioPreferences>) => void
}

let hydrating = true
let pending: Partial<StudioPreferences> | undefined
let saving = false

export const usePreferences = create<PreferenceStore>((set) => ({
  ...defaults,
  persistence: 'loading',
  update(values) {
    pending = { ...pending, ...values }
    set({ ...values, persistence: 'saving' })
    void flush()
  },
}))

// Serialize writes and coalesce slider events while one is in flight.
async function flush() {
  if (hydrating || saving) return
  saving = true
  try {
    while (pending) {
      pending = undefined
      const { base, accent, width, height, workers, feed, checklist, motion, expandWork, operationsFilter } = usePreferences.getState()
      const result = await window.studio.integration({
        type: 'save', preferences: { base, accent, width, height, workers, feed, checklist, motion, expandWork, operationsFilter },
      }).catch(() => null)
      if (!pending) {
        usePreferences.setState({ persistence: result?.ok && result.type === 'preferences' ? 'saved' : 'error' })
      }
    }
  } finally {
    saving = false
  }
}

export async function loadPreferences() {
  const result = await window.studio.integration({ type: 'preferences' }).catch(() => null)
  const saved = result?.ok && result.type === 'preferences' ? result.preferences : null
  hydrating = false
  usePreferences.setState({
    ...saved, ...pending, persistence: pending ? 'saving' : saved ? 'saved' : 'error',
  })
  await flush()
}
