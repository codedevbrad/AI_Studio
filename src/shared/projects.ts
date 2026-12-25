import type { StaffingPlan } from './staffing'

export const pathKeys = [
  'unreal',
  'assets',
  'builds',
  'documentation',
  'references',
  'reports',
] as const
export type PathKey = (typeof pathKeys)[number]

export interface SetupOptions {
  mode: 'empty' | 'unreal' | 'codex'
  remote: 'later' | 'create' | 'connect'
  owner: string
  repo: string
  url: string
  visibility: 'private' | 'public'
  push: boolean
  branch: string
}

export type SetupStep = 'roadmap' | 'remote' | 'push' | 'done'
export type GameOverview = Record<
  'genre' | 'perspective' | 'artStyle' | 'worldType' | 'multiplayer' | 'platform',
  string
>

export interface Project {
  overview?: GameOverview
  setup?: SetupOptions
  setupStep?: SetupStep
  id: string
  name: string
  description: string
  artwork: string | null
  kind: 'plan' | 'workspace' | 'import'
  root: string | null
  descriptor: string | null
  engine: string | null
  paths: Partial<Record<PathKey, string>>
  archived: boolean
  createdAt: string
  updatedAt: string
  lastOpenedAt: string | null
  gitIssue: string | null
}

export interface ProjectView extends Project {
  status: 'Planning' | 'Connected' | 'Attention' | 'Disconnected' | 'Archived'
  issues: string[]
  git: boolean
}

export type ProjectAction =
  | { type: 'refresh' | 'pickRoot' | 'resetRoot' | 'close' | 'backup' }
  | {
      type: 'create'
      kind: Project['kind']
      name: string
      description: string
      staffing?: StaffingPlan
      overview?: GameOverview
      setup?: SetupOptions
    }
  | { type: 'setupStep'; id: string; step: SetupStep }
  | { type: 'edit'; id: string; name: string; description: string; overview?: GameOverview }
  | { type: 'map'; id: string; key: PathKey }
  | {
      type:
        | 'provision'
        | 'select'
        | 'archive'
        | 'restore'
        | 'remove'
        | 'link'
        | 'relinkRoot'
        | 'git'
        | 'artwork'
        | 'clearArtwork'
      id: string
    }

export interface Library {
  projects: ProjectView[]
  activeId: string | null
  gamesRoot: string
  databaseFile: string
  warning: string | null
}

export type ProjectReply =
  | { ok: true; library: Library; cancelled: boolean }
  | { ok: false; error: string }

export const projectChannel = 'studio:projects'
export const changedChannel = 'studio:projects-changed'

export interface WorkspacePreferences {
  collapsed: boolean
  page: string
}
export const workspaceChannel = 'studio:workspace-preferences'
export const gameChannel = 'studio:game-roadmap'
export const repositoryChannel = 'studio:repository'
