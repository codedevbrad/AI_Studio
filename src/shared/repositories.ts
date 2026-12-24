export type RepositoryAction =
  | { type: 'status' | 'account' | 'open' }
  | { type: 'push'; repo?: string; branch?: string; hash?: string }
  | { type: 'create'; owner: string; name: string; visibility: 'private' | 'public' }
  | { type: 'connect' | 'check'; repo: string }
  | { type: 'branch'; branch: string }

export type BranchState = 'local' | 'published' | 'ahead' | 'behind' | 'diverged' | 'unavailable'

export interface RepositoryInfo {
  git: boolean
  branch: string | null
  head: string | null
  origin: string | null
  hasOrigin: boolean
  localBranches: string[]
  trackedBranches: string[]
  branches: { name: string; state: BranchState; ahead: number | null; behind: number | null }[]
  changes: { status: string; path: string }[]
  commits: { hash: string; subject: string; date: string }[]
  lfs: boolean
  lfsConfigured: boolean
  warning: string | null
  cli: boolean | null
  account: string | null
  accountError: string | null
}

export type RepositoryReply =
  | { ok: true; cancelled: boolean; info: RepositoryInfo; message: string }
  | { ok: false; error: string }
