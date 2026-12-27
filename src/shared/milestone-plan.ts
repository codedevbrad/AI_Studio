import type { Category, Feature, Milestone, WorkType } from './game-build'

interface SuggestedCard {
  key: string
  title: string
  category: Category
  description: string
  kind: WorkType
}

interface PlanStage {
  key: string
  title: string
  description: string
  criteria: string
  cards: readonly SuggestedCard[]
}

function card(
  key: string,
  title: string,
  category: Category,
  description: string,
  kind: WorkType = 'Major feature',
): SuggestedCard {
  return { key, title, category, description, kind }
}

// Keys survive title edits, translation and changes to display order. Never reuse a retired key.
export const milestonePlan: readonly PlanStage[] = [
  {
    key: 'planning',
    title: 'Concept & Planning',
    description: 'Define the game, its audience and what the team can deliver.',
    criteria:
      'Agree on a player experience, visual direction, technical approach and scope for the first release.',
    cards: [
      card(
        'art',
        'Game Art Direction',
        'Art & Assets',
        'What should the world look and feel like? Collect visual references, colours and style rules.',
      ),
      card(
        'gameplay',
        'Core Gameplay Ideas',
        'Gameplay',
        'What will players do, and what keeps them coming back? Describe the central choices and rewards.',
      ),
      card(
        'design-doc',
        'Game Design Document',
        'Gameplay',
        'Describe the audience, player goals, rules, progression and a typical session.',
      ),
      card(
        'architecture',
        'Technical Architecture',
        'Programming',
        'Outline the Unreal modules, Blueprint and C++ responsibilities, data ownership and technical risks.',
      ),
      card(
        'setting',
        'Game World & Setting',
        'World Design',
        'Describe the setting, tone and rules of the play space. Include any constraints on how players move through it.',
      ),
      card(
        'platforms',
        'Target Platforms',
        'Optimisation',
        'Choose launch platforms, minimum hardware, input devices and performance targets.',
      ),
      card(
        'scope',
        'Project Scope & Requirements',
        'Gameplay',
        'List launch essentials, exclusions, dependencies and what can wait until after release.',
      ),
    ],
  },
  {
    key: 'prototype',
    title: 'Playable Prototype',
    description: 'Test the core loop using a small playable build and temporary content.',
    criteria:
      'A player can complete the loop and the team has recorded what works and what to change.',
    cards: [
      card(
        'setup',
        'Unreal Project Setup',
        'Programming',
        'Create and link the Unreal project. Check that it opens from a clean checkout.',
      ),
      card(
        'loop',
        'Core Gameplay Loop',
        'Gameplay',
        'Implement one repeatable sequence of actions, feedback and outcomes.',
      ),
      card(
        'controls',
        'Player Controls & Input',
        'Gameplay',
        'Map essential actions to the intended devices and test responsiveness.',
      ),
      card(
        'camera',
        'Camera System',
        'Programming',
        'Frame the play space and check visibility during critical actions.',
      ),
      card(
        'interaction',
        'Interaction Framework',
        'Programming',
        'Define how actions select valid targets and report success or failure.',
      ),
      card(
        'test-space',
        'Prototype Test Environment',
        'Level Design',
        'Build the smallest space that exercises the core loop.',
      ),
      card(
        'first-test',
        'Initial Playtesting',
        'Testing & Bugs',
        'Observe a short session and record confusion, enjoyment and blockers.',
      ),
    ],
  },
  {
    key: 'slice',
    title: 'Vertical Slice',
    description: 'Finish one representative experience at the intended quality.',
    criteria:
      'A playable sample demonstrates the quality target, production workflow and performance budget.',
    cards: [
      card(
        'sample',
        'Representative Gameplay Experience',
        'Gameplay',
        'Connect one complete encounter or session with a clear beginning and outcome.',
      ),
      card(
        'benchmark',
        'Visual Quality Benchmark',
        'Art & Assets',
        'Compare a finished scene with the art direction and document the quality bar.',
        'Asset creation',
      ),
      card(
        'pipeline',
        'Asset Production Pipeline',
        'Art & Assets',
        'Take one asset from its source file through export, import and in-game validation.',
      ),
      card(
        'lighting',
        'Lighting & Atmosphere',
        'World Design',
        'Test mood, readability and lighting cost in the sample.',
      ),
      card(
        'audio-direction',
        'Audio Direction',
        'Audio',
        'Define how sound supports player actions and the setting.',
      ),
      card(
        'ui-direction',
        'User Interface Direction',
        'UI & UX',
        'Prototype the main screens and check legibility during play.',
      ),
      card(
        'baseline',
        'Performance Baseline',
        'Optimisation',
        'Measure frame time, memory and loading on representative hardware.',
      ),
    ],
  },
  {
    key: 'production',
    title: 'Production',
    description: 'Build and integrate the systems, content and tools needed for launch.',
    criteria:
      'The planned systems and content are integrated in a playable build for the alpha review.',
    cards: [
      card(
        'systems',
        'Gameplay Systems',
        'Gameplay',
        'Implement the agreed mechanics and their interactions.',
      ),
      card(
        'levels',
        'World & Level Production',
        'Level Design',
        'Build the planned play spaces and test transitions.',
      ),
      card(
        'assets',
        'Asset Production',
        'Art & Assets',
        'Produce reusable assets and verify their appearance and collision.',
        'Asset creation',
      ),
      card(
        'animation',
        'Character & Animation Production',
        'Art & Assets',
        'Create the required models, rigs and animation transitions.',
        'Asset creation',
      ),
      card(
        'ai',
        'Artificial Intelligence',
        'Artificial Intelligence',
        'Implement behaviours and test responses to changing game states.',
      ),
      card(
        'audio',
        'Audio Production',
        'Audio',
        'Integrate sound effects, ambience and mix controls.',
        'Asset creation',
      ),
      card(
        'ui',
        'User Interface & Experience',
        'UI & UX',
        'Complete menus, feedback and navigation across input devices.',
      ),
      card(
        'save',
        'Save & Persistence Systems',
        'Programming',
        'Save progress, restore it and handle missing or outdated saves.',
      ),
    ],
  },
  {
    key: 'alpha',
    title: 'Alpha',
    description: 'Check that all essential features work together.',
    criteria:
      'The intended experience is playable from start to finish, with outstanding content and polish documented.',
    cards: [
      card(
        'scope-review',
        'Feature Completeness Review',
        'Gameplay',
        'Compare the build with launch requirements and record gaps.',
      ),
      card(
        'integration',
        'Systems Integration',
        'Programming',
        'Check interactions across systems, loading and state changes.',
      ),
      card(
        'progression',
        'Gameplay Progression',
        'Gameplay',
        'Verify unlocks, pacing and recovery from failure.',
      ),
      card(
        'end-to-end',
        'End-to-End Playtesting',
        'Testing & Bugs',
        'Play through the intended experience on a clean profile.',
      ),
      card(
        'missing',
        'Missing Content Review',
        'Art & Assets',
        'Identify placeholders and missing or broken assets.',
      ),
      card(
        'critical',
        'Critical Bug Resolution',
        'Testing & Bugs',
        'Resolve blockers and retest the steps that reproduced them.',
        'Fix',
      ),
    ],
  },
  {
    key: 'beta',
    title: 'Beta',
    description: 'Finish launch content and refine the experience with player feedback.',
    criteria:
      'Launch content is present and the remaining workload is limited to stability and quality improvements.',
    cards: [
      card(
        'content',
        'Content Completeness Review',
        'Testing & Bugs',
        'Verify that all intended launch content is accessible.',
      ),
      card(
        'balance',
        'Gameplay Balancing',
        'Gameplay',
        'Review difficulty, pacing and rewards against playtest results.',
      ),
      card(
        'performance',
        'Performance Optimisation',
        'Optimisation',
        'Profile bottlenecks and compare improvements against the baseline.',
      ),
      card(
        'access',
        'Accessibility Review',
        'UI & UX',
        'Review contrast, captions, remapping and alternatives to sensory cues.',
      ),
      card(
        'hardware',
        'Hardware Compatibility',
        'Testing & Bugs',
        'Test representative devices and supported configurations.',
      ),
      card(
        'feedback',
        'Player Feedback',
        'UI & UX',
        'Summarise player observations and prioritise changes.',
      ),
      card(
        'regression',
        'Bug Fixing & Regression Testing',
        'Testing & Bugs',
        'Retest fixed defects and neighbouring features.',
        'Fix',
      ),
    ],
  },
  {
    key: 'candidate',
    title: 'Release Candidate',
    description: 'Validate a specific distributable build for release.',
    criteria: 'A named build passes the agreed release checks and receives technical sign-off.',
    cards: [
      card(
        'qa',
        'Final Quality Assurance',
        'Testing & Bugs',
        'Run the release checklist on the exact packaged build.',
      ),
      card(
        'shipping',
        'Shipping Build Configuration',
        'Programming',
        'Check shipping settings, diagnostics and packaged dependencies.',
      ),
      card(
        'packaging',
        'Packaging & Installation',
        'Testing & Bugs',
        'Check clean install, update, launch and uninstall.',
      ),
      card(
        'compliance',
        'Platform Compliance',
        'Testing & Bugs',
        'Review relevant platform requirements and required notices.',
      ),
      card(
        'store',
        'Store Assets & Marketing',
        'Art & Assets',
        'Prepare accurate store imagery, descriptions and promotional materials.',
        'Asset creation',
      ),
      card(
        'release-docs',
        'Release Documentation',
        'Programming',
        'Record the version, known issues and recovery procedure.',
      ),
      card(
        'technical',
        'Final Technical Approval',
        'Testing & Bugs',
        'Record the reviewed build identifier and the technical director’s decision.',
      ),
    ],
  },
  {
    key: 'release',
    title: 'Release',
    description: 'Verify availability to players and organise launch support.',
    criteria:
      'The published game is available to its intended audience and launch checks are recorded.',
    cards: [
      card(
        'publish',
        'Game Publication',
        'Programming',
        'Record where and when the approved build was published.',
      ),
      card(
        'launch',
        'Launch Verification',
        'Testing & Bugs',
        'Install from the player distribution channel and check the first session.',
      ),
      card(
        'monitor',
        'Crash & Performance Monitoring',
        'Optimisation',
        'Review launch stability, performance and urgent issues.',
      ),
      card(
        'launch-feedback',
        'Player Feedback Collection',
        'UI & UX',
        'Group player reports by impact and frequency.',
      ),
      card(
        'hotfixes',
        'Launch Fixes',
        'Testing & Bugs',
        'Verify priority fixes and document any patch releases.',
        'Fix',
      ),
      card(
        'follow-up',
        'Post-Launch Development Plan',
        'Gameplay',
        'Prioritise maintenance and decide what to explore next.',
      ),
    ],
  },
]

const normalise = (text: string) => text.trim().replace(/\s+/g, ' ').toLowerCase()

export function availableCards(milestone: Milestone, features: readonly Feature[]) {
  if (milestone.foundation || milestone.approvedAt) return []
  const stage = milestonePlan.find((entry) => entry.key === milestone.templateKey)
  if (!stage || stage.key === 'planning') return []
  const used = new Set(features.map((feature) => feature.suggestionKey))
  const titles = new Set(
    features.filter((f) => f.milestoneId === milestone.id).map((f) => normalise(f.title)),
  )
  return stage.cards.filter((item) => !used.has(item.key) && !titles.has(normalise(item.title)))
}

export function readyForApproval(milestone: Milestone, features: readonly Feature[]) {
  if (milestone.approvedAt) return false
  const members = features.filter((f) => f.milestoneId === milestone.id)
  return members.length > 0 && members.every((f) => f.status === 'Done')
}
