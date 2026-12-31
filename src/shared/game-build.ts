export const buildChannel = 'studio:game-build'
export const categories = [
  'Gameplay',
  'Programming',
  'World Design',
  'Level Design',
  'Art & Assets',
  'Artificial Intelligence',
  'Audio',
  'UI & UX',
  'Optimisation',
  'Testing & Bugs',
] as const
export const workTypes = ['Major feature', 'Minor change', 'Asset creation', 'Fix'] as const
export const statuses = ['Planned', 'In progress', 'In review', 'Done'] as const
export type Category = (typeof categories)[number]
export type WorkType = (typeof workTypes)[number]
export type BuildStatus = (typeof statuses)[number]
export interface MilestoneInput {
  title: string
  description: string
}
export interface Milestone extends MilestoneInput {
  id: string
  foundation: boolean
  templateKey?: string | null
  approvedAt?: string | null
}
export interface FeatureInput extends MilestoneInput {
  milestoneId: string | null
  category: Category
  kind: WorkType
  status: BuildStatus
}
export interface Feature extends FeatureInput {
  id: string
  foundation: 'art' | 'gameplay' | null
  suggestionKey?: string | null
}
export interface RevisionInput {
  featureId: string
  title: string
  kind: WorkType
  independent: boolean
  reason: string
  verification: string
  employeeId: string | null
  commit: string | null
  paths: string[]
}
export interface BuildRevision extends RevisionInput {
  number: number
  createdAt: string
  milestoneTitle: string | null
  featureTitle: string
  employeeName: string | null
}
export interface BuildLink {
  featureId: string
  path: string
}
export interface FileNote {
  path: string
  purpose: string
  reason: string
  origin: 'unknown' | 'starter' | 'modified'
  inputs: string[]
}
export interface FileScene {
  featureId: string
  image: string
  pins: { path: string; x: number; y: number }[]
}
export interface BuildSnapshot {
  projectId: string
  version: number
  milestones: Milestone[]
  features: Feature[]
  revisions: BuildRevision[]
  links: BuildLink[]
  packIds?: string[]
  fileNotes?: FileNote[]
  scenes?: FileScene[]
}
export type BuildChange =
  | { type: 'pack'; featureId: string; enabled: boolean }
  | { type: 'file-note'; value: FileNote }
  | { type: 'scene'; featureId: string; value: FileScene | null }
  | { type: 'approve' | 'reopen'; id: string }
  | { type: 'suggest'; id: string; key: string | null }
  | { type: 'milestone'; id: string | null; value: MilestoneInput }
  | { type: 'feature'; id: string | null; value: FeatureInput }
  | { type: 'move'; target: 'milestone' | 'feature'; id: string; direction: -1 | 1 }
  | { type: 'revision'; value: RevisionInput }
  | ({ type: 'link' | 'unlink' } & BuildLink)
export type BuildAction = { type: 'read' } | (BuildChange & { version: number })
export type BuildReply = { ok: true; build: BuildSnapshot } | { ok: false; error: string }
