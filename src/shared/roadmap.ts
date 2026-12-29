export const roadmapChannel = 'studio:roadmap'
export const roadmapLinkChannel = 'studio:roadmap-link'

export interface PhasePlan {
  number: string
  title: string
  outcome: string
  dependsOn: string
  status: 'Complete' | 'Current' | 'Planned'
  branch: string
  file: string
  goal: string
  deliverables: string[]
  checks: { done: boolean; text: string }[]
}

export interface BranchReport {
  available: boolean
  originMatches: boolean
  branches: Record<string, { local: boolean; tracked: boolean }>
}

export type RoadmapReply =
  | { ok: true; plans: PhasePlan[]; git: BranchReport }
  | { ok: false; error: string }

export type RoadmapTarget = 'repository' | `phase:${string}` | `plan:${string}`
export type RoadmapLinkReply = { ok: true } | { ok: false; error: string }
