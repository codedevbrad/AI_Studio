import { professionTemplates, specialistTemplates } from './core-skills.ts'
import type { SkillDraft } from './skills'

const templates = [
  [
    'environment-art',
    'World Art',
    'Review an Unreal environment for composition and lighting.',
    'Start with the player viewpoint and identify the focal point. Check silhouettes, material scale, light direction and readability at gameplay distance. List three concrete edits and a repeatable before-and-after review.',
  ],
  [
    'gameplay-review',
    'Engineering',
    'Review an Unreal gameplay change and propose tests.',
    'Identify the affected actors and their lifecycle. Trace input, authority, state changes and cleanup. Call out performance risks, propose a minimal change and include an editor test and a failure case.',
  ],
  [
    'asset-review',
    'Production',
    'Check a proposed asset handoff against project conventions.',
    'Review naming, folder placement, dimensions, source ownership and dependencies. List missing information and affected assets. Ask for approval before moving or replacing files.',
  ],
  [
    'playtest-plan',
    'QA',
    'Turn a mechanic into a repeatable manual playtest plan.',
    'Specify the build, map and starting conditions. Give numbered steps with expected outcomes. Include a boundary case and a recovery path. Keep observed results separate from predictions.',
  ],
] as const

export const skillTemplates: SkillDraft[] = templates
  .map<SkillDraft>(([name, discipline, description, instructions]) => ({
    name,
    discipline,
    description,
    instructions,
    tools: [],
    files: [],
  }))
  .concat(specialistTemplates, professionTemplates)
