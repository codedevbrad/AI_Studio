import type { TeamSnapshot } from './team'
export const skillsChannel = 'studio:skills'
export interface SkillFile {
  path: string
  content: string
}
export interface SkillDraft {
  name: string
  description: string
  discipline: string
  instructions: string
  tools: string[]
  files: SkillFile[]
}
export interface SkillVersion extends SkillDraft {
  version: number
  at: string
}
export interface Skill {
  id: string
  archived: boolean
  versions: SkillVersion[] // newest first
  studio: boolean
  employees: string[] // explicit assignments across the studio
  specialist?: boolean // v1 matches the bundled specialist package
  coreEmployees?: string[] // derived from factory identity and profession
}
export interface AgentIdentity {
  employeeId: string
  agentId: string
  instructions: string
  conventions: string
}
export interface SkillOverride {
  employeeId: string
  skillId: string
  instructions: string
}
export interface SkillSnapshot {
  revision: number
  skills: Skill[]
  identities: AgentIdentity[] // including generated defaults
  overrides: SkillOverride[] // selected game only
}
export type SkillMutation =
  | { type: 'save'; skillId: string | null; draft: SkillDraft }
  | { type: 'restore'; skillId: string; version: number }
  | { type: 'archive'; skillId: string; archived: boolean }
  | { type: 'assign'; skillId: string; employeeId: string | null; assigned: boolean } // null means studio
  | ({ type: 'override' } & SkillOverride) // empty removes
  | { type: 'identity'; identity: AgentIdentity }
export type SkillAction =
  | { type: 'read' | 'import' }
  | (SkillMutation & { revision: number })
  | { type: 'preview'; employeeId: string }
  | { type: 'export'; employeeId: string; token: string }
export interface SkillDiff {
  path: string
  before: string | null
  after: string
  conflict: boolean
}
export interface SkillPreview {
  token: string
  diffs: SkillDiff[]
  missing: string[]
}
export type SkillReply =
  | { ok: false; error: string }
  | {
      ok: true
      snapshot: SkillSnapshot
      draft?: SkillDraft
      preview?: SkillPreview
      cancelled?: boolean
    }

export function effectiveSkills(snapshot: SkillSnapshot, employeeId: string) {
  return snapshot.skills.flatMap((skill) => {
    const override = snapshot.overrides.find(
      (o) => o.employeeId === employeeId && o.skillId === skill.id,
    )
    const direct = skill.employees.includes(employeeId)
    const core = skill.coreEmployees?.includes(employeeId)
    if (skill.archived || !(override || core || direct || skill.studio)) return []
    const source = override ? 'Project' : core ? 'Core' : direct ? 'Employee' : 'Studio'
    return [{ skill, version: skill.versions[0]!, source, override: override?.instructions ?? '' }]
  })
}

// Only explicitly selected profile fields and this game's instructions enter the handoff.
export function skillBrief(snapshot: SkillSnapshot, team: TeamSnapshot, employeeId: string) {
  const identity = snapshot.identities.find((i) => i.employeeId === employeeId)
  const employee = team.employees.find((e) => e.id === employeeId)
  const member = team.members.find((m) => m.employeeId === employeeId)
  if (!identity || !employee || employee.archived || !member) return ''
  const skills = effectiveSkills(snapshot, employeeId)
  return [
    employee.name + ' · ' + member.role + ' (' + identity.agentId + ')',
    employee.responsibilities,
    identity.instructions,
    identity.conventions && 'Conventions\n' + identity.conventions,
    ...skills.map(({ version, override }) =>
      [
        '$' + version.name + ' · v' + version.version,
        version.tools.length ? 'Requires ' + version.tools.join(', ') : '',
        version.instructions,
        override && 'Project instructions take precedence\n' + override,
      ]
        .filter(Boolean)
        .join('\n'),
    ),
  ]
    .filter(Boolean)
    .join('\n\n')
}
