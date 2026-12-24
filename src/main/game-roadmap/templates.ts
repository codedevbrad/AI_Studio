import type { GamePhase, RoadmapMode } from '../../shared/game-roadmap'
import { renderPhase } from './markdown'

const branches = 'one two three four five six seven eight nine ten eleven twelve'
  .split(' ')
  .map((word) => 'phase-' + word)
const unreal = [
  [
    'Game concept and requirements',
    'Define the player fantasy and scope the first playable loop.',
    'One-page pitch and audience',
    'Success criteria and exclusions',
    'Agree the core loop and target platform.',
    'List risks and unresolved decisions.',
  ],
  [
    'Unreal project foundation',
    'Set up a reproducible engine project and a safe asset workflow.',
    'Engine version and project descriptor',
    'Source control and build instructions',
    'Open the startup map from a clean checkout.',
    'Verify generated caches stay outside source control.',
  ],
  [
    'Core gameplay prototype',
    'Test the primary interaction in a small greybox.',
    'Playable test map',
    'Success, failure and restart loop',
    'Play the loop without editor intervention.',
    'Record feedback on timing and clarity.',
  ],
  [
    'Character and camera systems',
    'Make movement, framing and input predictable.',
    'Input mappings and movement tuning',
    'Camera transitions and collision handling',
    'Test movement on slopes and near walls.',
    'Check camera comfort on the target display.',
  ],
  [
    'Core game mechanics',
    'Connect the prototype to progression and player choices.',
    'Rules and tuning data',
    'Progress and reset behaviour',
    'Verify expected outcomes at rule boundaries.',
    'Confirm resets clear temporary state.',
  ],
  [
    'World and level design',
    'Build a readable route from the start to the objective.',
    'Playable route and landmarks',
    'Lighting and encounter layout',
    'Traverse the route without getting stuck.',
    'Check sight lines at major decisions.',
  ],
  [
    'AI and game systems',
    'Make world actors react consistently to the player.',
    'Behaviour states and transitions',
    'Spawn, navigation and recovery rules',
    'Check behaviour on a blocked route.',
    'Test repeated encounters and state resets.',
  ],
  [
    'Art and visual effects',
    'Establish a coherent visual style within the frame budget.',
    'Representative final-quality art pass',
    'Materials, effects and budgets',
    'Inspect readability during action.',
    'Capture cost on target hardware.',
  ],
  [
    'UI and user experience',
    'Help players understand goals and control the game.',
    'Menus, HUD and feedback states',
    'Input navigation and accessibility settings',
    'Navigate without a mouse.',
    'Check long labels and scaled displays.',
  ],
  [
    'Audio and sound design',
    'Make key events audible and keep the mix comfortable.',
    'Audio event list and asset provenance',
    'Mix controls and caption coverage',
    'Verify volume and mute controls.',
    'Check cues during overlapping events.',
  ],
  [
    'Testing and optimisation',
    'Measure stability and performance across supported setups.',
    'Regression matrix and issue history',
    'Profile captures and optimisation notes',
    'Run the priority regression scenarios.',
    'Compare frame times and memory to the agreed budgets.',
  ],
  [
    'Packaging and release',
    'Produce a repeatable distribution and recovery process.',
    'Packaged build with version and release notes',
    'Installation and rollback procedure',
    'Launch on a machine without the editor.',
    'Verify upgrade, rollback and save compatibility.',
  ],
] as const

export function seedRoadmap(
  mode: RoadmapMode,
  name: string,
  created: string | null = null,
  firstBranch = 'phase-one',
): Record<string, string> {
  const prefix = 'Documentation/Roadmap/'
  const result: Record<string, string> = {}
  const ids: string[] = []
  if (mode === 'unreal')
    for (const [index, items] of unreal.entries()) {
      const [title, goal, first, second, checkOne, checkTwo] = items
      const number = String(index + 1).padStart(2, '0')
      const id = 'phase-' + number
      const branch =
        index === 0
          ? firstBranch
          : branches[index] === firstBranch.toLowerCase()
            ? 'phase-one'
            : branches[index]!
      const phase: GamePhase = {
        id,
        number,
        title,
        description: '',
        status: 'Planned',
        branch,
        dependsOn: ids.slice(-1),
        created,
        updated: created,
        completed: null,
        goal,
        deliverables: [first, second],
        checks: [checkOne, checkTwo].map((text) => ({ text, done: false })),
        verification: '',
      }
      ids.push(id)
      result[prefix + id + '.md'] = renderPhase(phase)
    }
  result[prefix + 'README.md'] =
    '# ' +
    name +
    ' · Game roadmap\n\n' +
    'Each phase lives in phase-<id>.md. Keep its YAML id and filename stable when renaming or reordering. ' +
    'Use phase IDs for depends_on. Keep one deliverable or exit check per line. Add custom notes under their own second-level heading. ' +
    'Checking every item does not complete the phase. Record evidence under Verification before explicitly completing work.\n\n' +
    'The optional order marker lists preferred IDs. Other phases follow in creation order.\n\n<!-- studio-order: ' +
    ids.join(' ') +
    ' -->\n'
  if (mode === 'codex')
    result[prefix + 'Planning.md'] =
      '# ' +
      name +
      ' · Planning brief for Codex\n\n' +
      'Review this brief with the technical director. Propose milestones before writing phase files. No agent runs automatically.\n\n' +
      '## Player experience\n\nDescribe the core loop, audience and success criteria.\n\n' +
      '## Constraints\n\nRecord target devices, engine version, budgets and risks.\n\n' +
      '## First playable milestone\n\nAgree a small playable slice, deliverables, dependencies and manual checks.\n'
  return result
}
