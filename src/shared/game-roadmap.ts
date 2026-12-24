export const phaseStates = [
  'Planned',
  'In progress',
  'Blocked',
  'Review',
  'Complete',
  'Archived',
] as const
export type PhaseState = (typeof phaseStates)[number]
export type RoadmapMode = 'empty' | 'unreal' | 'codex'

export interface GamePhaseDraft {
  number: string
  title: string
  description: string
  status: PhaseState
  branch: string
  dependsOn: string[]
  goal: string
  deliverables: string[]
  checks: { done: boolean; text: string }[]
  verification: string
}

export interface GamePhase extends GamePhaseDraft {
  id: string
  created: string | null
  updated: string | null
  completed: string | null
}

export type GameRoadmapAction =
  | { type: 'read' }
  | { type: 'init'; mode: RoadmapMode }
  | { type: 'create'; revision: string; phase: GamePhaseDraft }
  | { type: 'save'; revision: string; id: string; phase: GamePhaseDraft }
  | { type: 'move'; revision: string; id: string; direction: 1 | -1 }
  | { type: 'delete'; revision: string; id: string; confirm: true }

export interface GameRoadmapData {
  initialized: boolean
  brief?: boolean
  revision: string
  phases: GamePhase[]
}
export type GameRoadmapReply =
  | ({ ok: true } & GameRoadmapData)
  | { ok: false; error: string; conflict?: boolean }
