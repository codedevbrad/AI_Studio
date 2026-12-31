import type { WorkFilter } from './work-sessions'

export const integrationChannel = 'studio:integration'

export const themeBases = ['Mineral', 'Midnight', 'Graphite', 'Dusk'] as const
export interface Theme {
  base: typeof themeBases[number]
  accent: string
}

export const defaultTheme: Theme = { base: 'Mineral', accent: '#64f4fa' }

export interface StudioPreferences extends Theme {
  workers: boolean
  feed: boolean
  checklist: boolean
  motion: boolean
  width: number
  height: number
  expandWork: boolean
  operationsFilter: WorkFilter
}

export const defaults: StudioPreferences = {
  ...defaultTheme,
  workers: true, feed: true, checklist: false, motion: false, width: 32, height: 26,
  expandWork: true, operationsFilter: 'all',
}

export interface IntegrationStatus {
  projectId: string | null
  projectName: string | null
  status: 'None' | 'Planning' | 'Connected' | 'Attention' | 'Disconnected' | 'Archived'
  checkedAt: string
  lastReportAt: string | null
  open: number
  stale: number
  blocked: number
  pendingStops: number
  schemaVersion: number
  diagnostics: { label: string; ok: boolean; detail: string }[]
}

export type IntegrationAction =
  | { type: 'status' | 'diagnose'; projectId: string | null }
  | { type: 'preferences' }
  | { type: 'save'; preferences: StudioPreferences }

export type IntegrationReply =
  | { ok: true; type: 'status'; status: IntegrationStatus }
  | { ok: true; type: 'preferences'; preferences: StudioPreferences }
  | { ok: false; error: string }
