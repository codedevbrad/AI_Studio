import { specialistTemplates } from './core-skills.ts'

const specialists = new Set(specialistTemplates.map(({ name }) => name))

export function isSpecialist(name: string) {
  return specialists.has(name)
}
