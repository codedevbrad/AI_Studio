import { ShieldCheck, Sparkles, Layers } from 'lucide-react'
import type { Skill } from '../../../../shared/skills'

export const categories = ['all', 'core', 'specialist', 'shared'] as const
export type Category = (typeof categories)[number]

export function skillLabel(skill: Skill) {
  const name = skill.versions[0]!.name
  // A user package can have the same slug as a built-in definition.
  if (skill.id === 'core-' + name) return 'Core'
  return skill.specialist ? 'Specialist' : 'Shared'
}

export function categoryOf(skill: Skill) {
  const kind = skillLabel(skill)
  return kind === 'Core' ? 'core' : kind === 'Specialist' ? 'specialist' : 'shared'
}

export function skillMatches(skill: Skill, search: string) {
  const version = skill.versions[0]!
  const title = version.name.replaceAll('-', ' ')
  const text = [version.name, title, version.discipline, version.description, categoryOf(skill)]
    .join(' ')
    .toLowerCase()
  return search
    .trim()
    .toLowerCase()
    .split(/\s+/)
    .every((token) => text.includes(token))
}

export function SkillKind({ skill }: { skill: Skill }) {
  const category = categoryOf(skill)
  const Icon = category === 'core' ? ShieldCheck : category === 'specialist' ? Sparkles : Layers
  return (
    <span className="skill-kind" data-kind={category}>
      <Icon aria-hidden="true" size={13} />
      {skillLabel(skill)}
    </span>
  )
}
