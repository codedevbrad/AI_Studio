import { create } from 'zustand'

export const defaults = { feed: true, checklist: true, motion: false, width: 32, height: 26 }
type Preferences = typeof defaults
export const usePreferences = create<Preferences & { update: (values: Partial<Preferences>) => void }>(
  (set) => ({ ...defaults, update: (values) => set(values) }),
)
