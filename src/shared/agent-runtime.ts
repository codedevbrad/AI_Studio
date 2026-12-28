export const employeeRuntimeChannel = 'studio:agent-runtime'

// Requested capabilities only. These names never grant access or identify
// a command, executable, credential or location on the user's machine.
export const runtimeTools = [
  'Blender',
  'Python',
  'Mesh validation',
  'Image tools',
  'Audio tools',
  'Build tools',
  'Unreal tools',
  'Automated tests',
] as const
export type RuntimeTool = (typeof runtimeTools)[number]

export interface RuntimePreferences {
  provider: 'inherit' | 'manual' | 'codex' | 'disabled'
  model: string
  effort: 'default' | 'low' | 'medium' | 'high' | 'xhigh'
  minutes: number
  tools: RuntimeTool[]
  scope: 'read-only' | 'staged'
  approval: 'always' | 'per-action'
}

export const defaultRuntime: RuntimePreferences = {
  provider: 'inherit',
  model: '',
  effort: 'default',
  minutes: 20,
  tools: [],
  scope: 'read-only',
  approval: 'always',
}

export interface RuntimeProfile {
  revision: number
  employeeId: string
  preferences: RuntimePreferences
  custom: boolean
}

export type RuntimeAction =
  | { type: 'read'; employeeId: string }
  | { type: 'save'; employeeId: string; revision: number; preferences: RuntimePreferences }
  | { type: 'reset'; employeeId: string; revision: number }

export type RuntimeReply = { ok: true; profile: RuntimeProfile } | { ok: false; error: string }
