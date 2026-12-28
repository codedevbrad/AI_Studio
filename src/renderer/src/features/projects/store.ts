import { loadPreferences } from '@/app/preferences'
import { create } from 'zustand'
import type { Library, ProjectAction } from '../../../../shared/projects'

export * from '../../../../shared/projects'

interface State extends Library {
  busy: boolean
  loaded: boolean
  error: string | null
  run: (action: ProjectAction) => Promise<boolean>
  clearError: () => void
}

let refreshDue = false
export const useLibrary = create<State>((set, get) => ({
  projects: [],
  activeId: null,
  gamesRoot: '',
  databaseFile: '',
  warning: null,
  busy: false,
  loaded: false,
  error: null,
  clearError: () => set({ error: null }),
  async run(action) {
    if (get().busy) {
      if (action.type === 'refresh') refreshDue = true
      return false
    }
    set({ busy: true, error: null })
    try {
      const reply = await window.studio.projects(action)
      if (!reply.ok) {
        set({ error: reply.error })
        return false
      }
      if (!get().loaded) await loadPreferences()
      set({ ...reply.library, loaded: true })
      return !reply.cancelled
    } catch {
      set({ error: 'Unable to contact the project library. Try again or restart AI Studio.' })
      return false
    } finally {
      set({ busy: false })
      if (refreshDue) {
        refreshDue = false
        void get().run({ type: 'refresh' })
      }
    }
  },
}))

export function observeLibrary() {
  const refresh = () => {
    void useLibrary.getState().run({ type: 'refresh' })
  }
  const unsubscribe = window.studio.onProjectsChanged(refresh)
  refresh()
  return unsubscribe
}
