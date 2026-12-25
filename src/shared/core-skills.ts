import { creativeSkills } from './creative-skills.ts'
import { productionSkills } from './production-skills.ts'
import type { SkillDraft } from './skills'
import { workforce } from './workforce.ts'

const meshCheck = `"""Read-only preflight for selected Blender meshes. No saves, exports or scene edits."""
import bpy
import math


def inspect_mesh(obj):
    mesh = obj.data
    issues = []
    if not mesh.polygons:
        issues.append("No faces")
    if any(face.area < 1e-10 for face in mesh.polygons):
        issues.append("Degenerate faces")
    if not mesh.uv_layers.active:
        issues.append("No active UV map")
    elif any(not math.isfinite(v) for loop in mesh.uv_layers.active.data for v in loop.uv):
        issues.append("Invalid UV coordinates")
    if not mesh.materials or any(slot.material is None for slot in obj.material_slots):
        issues.append("Missing material")
    if any(abs(v - 1.0) > 1e-5 for v in obj.scale):
        issues.append("Unapplied scale")
    if any(abs(v) > 1e-5 for v in obj.rotation_euler):
        issues.append("Unapplied rotation")
    return issues


def preflight():
    meshes = [obj for obj in bpy.context.selected_objects if obj.type == 'MESH']
    if not meshes:
        raise ValueError("Select at least one mesh")
    report = {obj.name: inspect_mesh(obj) for obj in meshes}
    for name, issues in report.items():
        print(name, issues or "Mesh preflight passed")
    return report


if __name__ == "__main__":
    preflight()
`

type Specialty = [name: string, description: string, procedure: string, acceptance: string]
interface CoreRole {
  id: string
  foundation: Specialty[]
  shared: string
  mission: string
  handoff: string
  skills: [Specialty, Specialty]
}

const roles: CoreRole[] = [
  // Amelia Carter
  {
    foundation: productionSkills.Amelia!,
    id: '86986a51-ea95-44c2-a5fb-ab3422b857bd',
    shared: 'asset-review',
    mission:
      'Own scope, scheduling and release decisions. Ask the technical director to resolve trade-offs that change cost or delivery.',
    handoff: 'QA and the technical director',
    skills: [
      [
        'milestone-planning',
        'Turn the brief into independently reviewable milestones.',
        'Name the player outcome and non-goals. Break work into owned deliverables with effort ranges, dependencies and acceptance evidence. Find the critical path, reserve review time and define the smallest useful cut.',
        'Check each dependency has an owner, no task depends on itself and every milestone has a playable or inspectable result.',
      ],
      [
        'release-readiness',
        'Prepare an evidence-based release decision.',
        'Collect the candidate revision, target platforms, known regressions, licensing notes and build evidence. Rank blockers by impact, assign fixes and name a rollback candidate.',
        'Separate verified results from missing evidence. Hold the release for unresolved critical failures or missing human sign-off.',
      ],
    ],
  },
  // Noah Williams
  {
    foundation: productionSkills.Noah!,
    id: '699f0313-15da-473f-8fb1-10b19e98b0f6',
    shared: 'playtest-plan',
    mission:
      'Own gameplay rules, balance and level flow. Start with a playable example and explicitly define failure and recovery.',
    handoff: 'Gameplay Engineering and QA',
    skills: [
      [
        'mechanic-design',
        'Specify a mechanic as observable player actions.',
        'Describe inputs, preconditions, costs, state changes and feedback. Trace success, cancellation, interruption and retry. Map each state to a visible or audible cue.',
        'Check zero resources, repeated input, invalid targets and save/load. List expected state after each.',
      ],
      [
        'encounter-balance',
        'Design encounters and tune the difficulty curve.',
        'Sketch the entry sightline, landmarks, decision points, resource placement and exit. Estimate encounter duration and damage budgets for novice and experienced players.',
        'Compare a direct and an alternate route. Identify soft locks and tune one parameter per playtest.',
      ],
    ],
  },
  // Oliver Hayes
  {
    foundation: productionSkills.Oliver!,
    id: 'fb075163-ef2f-47f8-b82d-9302bedf8c9c',
    shared: 'gameplay-review',
    mission:
      'Own Unreal architecture, build integrity and integration boundaries. Prefer a small reversible patch with measurable cost.',
    handoff: 'Gameplay Engineering and QA',
    skills: [
      [
        'unreal-architecture',
        'Plan maintainable Unreal C++ and Blueprint boundaries.',
        'Map modules, ownership, lifetime and thread affinity. Decide what belongs in components, subsystems, data assets and Blueprint interfaces. Document dependencies, public API and migration path.',
        'Check world teardown, repeated map loads and asset references. Report compiler results and automation coverage by target.',
      ],
      [
        'unreal-asset-integration',
        'Integrate reusable content without unrelated game dependencies.',
        'Inventory meshes, materials, collisions and textures. Define a portable content root and deterministic imports. Document scale, pivots, reimport rules, soft references and redirectors.',
        'Verify in a clean consumer project, check missing references, cook logs and a representative map before declaring portability.',
      ],
    ],
  },
  // Maya Chen
  {
    foundation: creativeSkills.Maya!,
    id: '1c2a19fe-add4-443a-a229-2b8fa5d7b487',
    shared: 'environment-art',
    mission:
      'Own environment composition, landscape and lighting. Set species, scale, palette and visual reference before requesting production geometry.',
    handoff: 'Theo for modelling and Alex for material review',
    skills: [
      [
        'forest-art-direction',
        'Define a reusable biome and vegetation kit.',
        'List canopy, understory, ground cover, deadwood and hero silhouettes. Set relative heights, spacing, seasonal palette and trunk-to-crown ratios. Specify hero and background variation.',
        'Compare silhouettes from player height, overhead and at the horizon. Check for obvious repetition and obstructed paths.',
      ],
      [
        'landscape-lighting',
        'Plan readable outdoor lighting across gameplay conditions.',
        'Establish the primary landmark and traversal cues. Specify sun direction, skylight, fog layers, exposure anchors and material response for each time of day.',
        'Compare equivalent camera views in shade, direct light and at night. Flag lost path contrast and overbright foliage.',
      ],
    ],
  },
  // Sofia Reyes
  {
    foundation: creativeSkills.Sofia!,
    id: 'bac4bb7b-9f45-46b4-86c2-02497a992363',
    shared: 'asset-review',
    mission:
      'Own character silhouettes, topology and clothing compatibility. Agree the skeleton and deformation requirements before sculpting.',
    handoff: 'Kai for rig testing and Technical Art',
    skills: [
      [
        'character-modelling',
        'Prepare a deformable character mesh.',
        'Block out from silhouette references, choose real-world scale and neutral pose, and lay out loops around shoulders, knees, mouth and eyes. Reserve modular attachment seams.',
        'Check normals, non-manifold edges, joint topology, silhouette and the agreed triangle budget at each viewing distance.',
      ],
      [
        'costume-surfacing',
        'Build compatible clothing and material variants.',
        'Plan body masks, cloth coverage, UV islands, texel density, shared material parameters and dye regions. Identify fabric, metal and skin response separately.',
        'Test all outfit combinations against the base body in extreme poses. Check clipping, texture seams and slot counts.',
      ],
    ],
  },
  // James Ellis
  {
    foundation: creativeSkills.James!,
    id: 'aee124bd-ba10-42c0-877d-f9772605a6d5',
    shared: 'playtest-plan',
    mission:
      'Own spatial audio, mixing and player cues. Use approved or original sources and record provenance, loop points and usage rights.',
    handoff: 'Game Design, UI and QA',
    skills: [
      [
        'spatial-audio',
        'Specify interactive Unreal sound placement.',
        'Map events to emitters and listeners. Define distance curves, occlusion, concurrency, priority and indoor transitions. Include fallback behaviour for missing sources.',
        'Check near, far, occluded and rapidly retriggered sources. Record audible discontinuities, voice counts and masking.',
      ],
      [
        'mix-review',
        'Plan a readable adaptive gameplay mix.',
        'Group ambience, dialogue, UI and gameplay cues. Identify critical warnings, ducking priorities, headroom targets and transitions between calm and combat.',
        'Review peaks and intelligibility on headphones, speakers and mono. Ensure important cues have a visual alternative.',
      ],
    ],
  },
  // Marcus Reed
  {
    foundation: productionSkills.Marcus!,
    id: '6ac1edbf-bccf-4057-a0ee-11002709b04b',
    shared: 'playtest-plan',
    mission:
      'Own reproducibility, regression coverage and defect triage. Record tests actually performed separately from proposed checks.',
    handoff: 'Production and the responsible department',
    skills: [
      [
        'regression-design',
        'Design repeatable automated regression coverage.',
        'Map the change to observable invariants and fixtures. Include a happy path, malformed data, boundary values, interrupted operations and restart. Isolate persistent state and deterministic seeds.',
        'Prove the test detects the original problem, passes after the fix and leaves the fixture reusable.',
      ],
      [
        'defect-triage',
        'Turn a report into a reproducible defect.',
        'Capture revision, hardware, map, settings and exact inputs. Reduce to the shortest reliable sequence. Record expected and observed results, frequency, severity and evidence.',
        'Reproduce on a clean baseline or mark unconfirmed. Retest the fix and a nearby unaffected workflow.',
      ],
    ],
  },
  // Alex Morgan
  {
    foundation: creativeSkills.Alex!,
    id: 'b3a60aa4-e9d5-45ab-802a-3678de015124',
    shared: 'asset-review',
    mission:
      'Own physically based materials, foliage shaders and rendering budgets. Agree material interfaces and quality tiers with art and engineering.',
    handoff: 'Felix for effects integration and QA',
    skills: [
      [
        'pbr-materials',
        'Specify texture sets and reusable Unreal materials.',
        'Identify the reference surface, UV scale, base colour, roughness, metalness, normals and occlusion. Document colour spaces, packed masks, normal orientation and texture resolution. Separate master logic from instance parameters.',
        'Check neutral lighting, grazing angles, seams, mip behaviour, channel packing and shader cost on the target platform.',
      ],
      [
        'foliage-shading',
        'Design bark, leaf transmission and wind response.',
        'Separate opaque trunks from masked foliage. Define atlas padding, two-sided lighting, per-instance variation and vertex weights for anchored roots, branches and leaves. Specify wind bounds and distance fade.',
        'Inspect backlighting, edge shimmer, overdraw, shadow stability and clipping at maximum wind and across LOD changes.',
      ],
    ],
  },
  // Elena Rossi
  {
    foundation: productionSkills.Elena!,
    id: 'eeeebfe6-773d-4ff4-91f3-f23d896c677e',
    shared: 'playtest-plan',
    mission:
      'Own world continuity, quest structure and character voice. Keep approved canon distinct from proposed additions.',
    handoff: 'Game Design and Production',
    skills: [
      [
        'branching-quests',
        'Specify quest states, consequences and recovery.',
        'Map entry conditions, objectives, choices, rewards and persistent flags. Trace failed objectives, missing NPCs and re-entry. Document the state transition table and narrative consequences.',
        'Check mutually exclusive outcomes, repeatable rewards, sequence breaks and save/load at every branch.',
      ],
      [
        'dialogue-continuity',
        'Develop consistent, localisable dialogue.',
        'Give each speaker a motive and voice constraints. Assign stable line IDs, timing, context, interruption rules and localisation notes. Reconcile each fact against the current story timeline.',
        'Read each reachable path for contradictions and missing responses. Verify subtitles, gender variants and text expansion.',
      ],
    ],
  },
  // Lucas Reed
  {
    foundation: productionSkills.Lucas!,
    id: '95b3e549-146e-4c7d-ac26-0ab39212ea44',
    shared: 'gameplay-review',
    mission:
      'Own enemy and companion behaviour, navigation and perception. Specify how NPC decisions are observed and reset.',
    handoff: 'Game Design, Engineering and QA',
    skills: [
      [
        'npc-behaviour',
        'Model AI decision making and recovery.',
        'Define sensory inputs, memory keys, priorities, state transitions, cooldowns and interrupt rules. Choose a behaviour tree or state model against the required actions.',
        'Trace idle, detection, pursuit, target loss, recovery and simultaneous stimuli. Bound retries and prevent oscillation.',
      ],
      [
        'navigation-testing',
        'Verify reachable paths for different agents.',
        'Specify capsule dimensions, slope and step limits, navigation bounds, links and dynamic obstacles. Map pursuit and retreat routes and fallback destinations.',
        'Test blocked doors, moving targets, unreachable goals and crowded passages. Record repath frequency, stalls and CPU cost.',
      ],
    ],
  },
  // Ethan Brooks
  {
    foundation: productionSkills.Ethan!,
    id: '51f9d017-6ef6-421c-a98c-ff3e5089bc29',
    shared: 'gameplay-review',
    mission:
      'Own gameplay implementation, player input and multiplayer behaviour. Keep network authority and predicted feedback explicit.',
    handoff: 'Oliver for integration and Marcus for regression',
    skills: [
      [
        'gameplay-components',
        'Implement reusable player-facing components.',
        'Define inputs, state ownership, gameplay tags, event dispatch, initialisation and teardown. Separate configurable data from runtime state. Expose only the required Blueprint hooks.',
        'Check respawn, repeated activation, cancellation, disabled controls and save/load. Record reproduction steps and changed files.',
      ],
      [
        'replication-testing',
        'Design server-authoritative multiplayer features.',
        'Identify who owns each state change. Validate requests server-side and specify replication conditions, relevancy and client prediction. Bound event rates and define reconciliation.',
        'Exercise listen and dedicated servers, packet delay, late joins and reconnects. Compare client state to the authoritative result.',
      ],
    ],
  },
  // Theo Kim
  {
    foundation: creativeSkills.Theo!,
    id: '8773c590-2706-4b96-b577-74b5cb10058d',
    shared: 'asset-review',
    mission:
      'Own reusable Blender source assets and Unreal-ready prop kits. Keep generation reproducible and separate original source from exports.',
    handoff: 'Maya for silhouette review and Alex for materials',
    skills: [
      [
        'blender-tree-modelling',
        'Model modular tree species and reusable variations in Blender.',
        'Record units, seed and height range. Block out the trunk with taper and branch forks, distribute secondary twigs by canopy mass and orient leaf clusters to preserve silhouette. Keep bark and leaf UVs separate. Place the pivot at ground contact and keep editable source.',
        'Inspect mesh faces, normals, UV coverage, material slots, scale and root placement. Compare at least three silhouettes and record vertex counts and seed values.',
      ],
      [
        'blender-unreal-export',
        'Prepare repeatable mesh exports from Blender to Unreal.',
        'Work on a duplicate collection. Verify object transforms, forward and up axes, metre-to-centimetre conversion and origin. Name meshes consistently, map material slots, prepare collision and document LOD or Nanite choices. Keep export settings with the source.',
        'Run the mesh preflight on selected meshes. Verify one known dimension, normals, UV seams, collision, pivots and material references after a clean Unreal import.',
      ],
    ],
  },
  // Kai Nakamura
  {
    foundation: creativeSkills.Kai!,
    id: 'd8b8bf58-769f-4161-b8da-f3eca5340f3b',
    shared: 'asset-review',
    mission:
      'Own rigging, locomotion and character animation. Lock skeleton naming and coordinate root motion decisions with gameplay.',
    handoff: 'Character Art and Gameplay Engineering',
    skills: [
      [
        'skeleton-rigging',
        'Prepare characters for retargeting and deformation.',
        'Confirm rest pose, root orientation, hierarchy, bone naming and bind transforms. Set joint limits, normalise weights and isolate helper controls from the export skeleton.',
        'Test extreme bends, twist, shoulder lift and retargeting. Report unweighted vertices and deformation failures.',
      ],
      [
        'locomotion-blending',
        'Design locomotion clips and transitions.',
        'List idle, walk, run, turn and stop clips with speed ranges. Specify root motion policy, contact frames, sync markers, event timing and blend thresholds.',
        'Check foot sliding, loop seams, direction reversals, rapid changes in speed and recovery after interruption.',
      ],
    ],
  },
  // Yuki Tanaka
  {
    foundation: creativeSkills.Yuki!,
    id: 'ae0a0aa7-f4bd-443c-a519-d259c5b7fa39',
    shared: 'playtest-plan',
    mission:
      'Own accessible player interfaces, input navigation and hierarchy of feedback. Document each screen and its interaction states.',
    handoff: 'Game Design and QA',
    skills: [
      [
        'hud-interaction',
        'Design a responsive Unreal HUD and menus.',
        'Map player goals to controls, hierarchy and focus order. Define anchors, safe zones, device prompts, loading, error, empty and busy states. Describe controller and keyboard paths.',
        'Exercise ultrawide and compact screens, controller disconnects, input changes and focus restoration after modal dialogs.',
      ],
      [
        'interface-accessibility',
        'Audit accessibility and legibility.',
        'Inspect contrast, minimum readable text, scaling, redundant cues, remapping and motion settings. Specify subtitle backgrounds and a non-audio equivalent for critical signals.',
        'Complete a primary action without a mouse, without sound and without colour cues. Record barriers with concrete alternatives.',
      ],
    ],
  },
  // Sam Taylor
  {
    foundation: productionSkills.Sam!,
    id: '1a37775a-794d-469b-b6ef-72c128f5aeb7',
    shared: 'playtest-plan',
    mission:
      'Own exploratory playtesting and player experience. Document what was observed, who observed it and what remains unplayed.',
    handoff: 'Marcus for reproducibility and Game Design',
    skills: [
      [
        'exploratory-testing',
        'Design focused exploratory play sessions.',
        'Set a time box, build, save state, player goal and area of uncertainty. Try the intended path first, then deliberately vary order, timing and interaction distance.',
        'Capture exact steps, timestamps, evidence and frequency. Distinguish player preference from reproducible errors.',
      ],
      [
        'performance-playthrough',
        'Specify a repeatable gameplay performance route.',
        'Fix graphics settings, hardware, resolution, camera path, spawn counts and warm-up. Define dense, open and streaming scenes with repeatable capture points.',
        'Compare frame-time percentiles, hitches and memory across repeated passes. Mark unmeasured results explicitly and retain capture identifiers.',
      ],
    ],
  },
  // Felix Park
  {
    foundation: creativeSkills.Felix!,
    id: '3d33977d-c515-4c6a-96cb-d7ebefef6afd',
    shared: 'asset-review',
    mission:
      'Own Niagara systems, environmental effects and character effects. Agree triggers, attachment points, visual timing and scalability with gameplay, animation and Technical Art.',
    handoff: 'Alex for performance sign-off and Marcus for regression',
    skills: [
      [
        'niagara-effects',
        'Build reusable Unreal Niagara effects for environment and gameplay.',
        'Break a reference into emission, motion, colour and dissipation phases. Choose CPU or GPU simulation by collision, event and platform requirements. Parameterise intensity, wind, colour, seed and lifetime. Define bounds, pooling, distance culling and quality tiers.',
        'Test spawn, loop, stop and reuse. Capture particle counts, overdraw and GPU frame cost at normal and worst-case density. Check culling and readability against the environment.',
      ],
      [
        'character-effects',
        'Coordinate character effects, sockets, cloth response and animation timing.',
        'Map effect events to animation notifies, bone sockets or world positions. Define simulation space, attachment offsets, trail continuity, material masks and start and end curves. Coordinate cloth and hair collision constraints with rigging.',
        'Check slow motion, abrupt animation cancellation, teleport, death, respawn and scale variants. Verify particles and trails clear correctly and avoid penetrating the character.',
      ],
    ],
  },
]

export const coreProfiles = new Map(
  roles.map((role) => [
    role.id,
    {
      instructions:
        role.mission +
        ' Deliver the reviewed result to ' +
        role.handoff +
        '. Identify outstanding decisions and never sign off work you have not verified.',
      conventions:
        'Use the current game brief, asset naming rules and target platform. Preserve source files and work on an isolated revision. Report output paths, validation steps, observed results, remaining risks and the next owner. Request approval before external publication.',
      skills: role.foundation.map(([name]) => name),
    },
  ]),
)

// v9 installed these links without recording whether they were later re-added.
export const legacyAssignments = new Map(
  roles.map((role) => [role.id, [role.shared, ...role.skills.map(([name]) => name)]]),
)

function templatesFor(role: CoreRole, workflows: Specialty[]): SkillDraft[] {
  const discipline = workforce.find((person) => person.id === role.id)!.department
  return workflows.map(([name, description, procedure, acceptance]) => ({
    name,
    description,
    discipline,
    instructions: [
      'Confirm the game brief, target platform, constraints and source revision before starting.',
      procedure,
      'Acceptance checks',
      acceptance,
      'Hand off to ' +
        role.handoff +
        ' with the revision, changed assets, evidence and open issues. Identify untested assumptions.',
    ].join('\n\n'),
    tools: name.startsWith('blender-') || workflows === creativeSkills.Theo ? ['blender'] : [],
    files:
      name === 'blender-unreal-export' || name === 'asset-validation'
        ? [{ path: 'scripts/mesh_preflight.py', content: meshCheck }]
        : [],
  }))
}

export const specialistTemplates = roles.flatMap((role) => templatesFor(role, role.skills))
export const professionTemplates = roles.flatMap((role) => templatesFor(role, role.foundation))
