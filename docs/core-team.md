# Core employees

The default project recruits 16 people into eight departments. The first person in each pair leads the department. Production also provides the project lead. Each profile includes operating instructions, delivery conventions, a named review destination, and a permanent set of professional workflows. Fifteen profiles have eight core skills each. Theo has ten. A skill describes when to use it, how to do the work, acceptance checks and the handoff.

| Department | Employee | Core skills | Optional specialisms |
| --- | --- | --- | --- |
| Production | Amelia Carter (lead) | scope-breakdown, capacity-planning, dependency-planning, risk-management, iteration-planning, change-assessment, handoff-coordination, production-reporting | milestone-planning, release-readiness |
| Production | Elena Rossi | story-structure, worldbuilding, character-writing, scene-construction, environmental-storytelling, interactive-writing, localisation-preparation, narrative-revision | branching-quests, dialogue-continuity |
| Game Design | Noah Williams (lead) | design-pillars, gameplay-loops, systems-prototyping, progression-curves, economy-design, level-blockout, player-onboarding, design-tuning | mechanic-design, encounter-balance |
| Game Design | Lucas Reed | ai-state-design, perception-models, decision-scoring, behaviour-tree-authoring, path-planning, crowd-coordination, ai-debugging, ai-performance | npc-behaviour, navigation-testing |
| Engineering | Oliver Hayes (lead) | module-boundaries, object-lifetimes, blueprint-interfaces, asset-loading, runtime-profiling, build-engineering, save-compatibility, engine-diagnostics | unreal-architecture, unreal-asset-integration |
| Engineering | Ethan Brooks | player-input, movement-controls, camera-behaviour, interaction-systems, ability-lifecycle, gameplay-data, network-authority, gameplay-instrumentation | gameplay-components, replication-testing |
| World Art | Maya Chen (lead) | environment-composition, terrain-sculpting, landscape-painting, set-dressing, modular-environment-layout, interior-lighting, atmospheric-depth, environment-streaming | forest-art-direction, landscape-lighting |
| World Art | Theo Kim | blender-modelling, hard-surface-modelling, organic-modelling, procedural-generation, uv-unwrapping, texture-baking, retopology, mesh-optimisation, unreal-preparation, asset-validation | blender-tree-modelling, blender-unreal-export |
| Characters & Animation | Sofia Reyes (lead) | character-silhouettes, anatomical-sculpting, facial-expression-shapes, character-retopology, hair-grooming, garment-construction, character-detail-baking, character-detail-levels | character-modelling, costume-surfacing |
| Characters & Animation | Kai Nakamura | animation-reference, motion-capture-cleanup, animation-retargeting, foot-placement-ik, interaction-animation, action-animation, facial-performance, secondary-motion | skeleton-rigging, locomotion-blending |
| Audio & UI/UX | James Ellis (lead) | sound-event-design, foley-production, ambient-soundscapes, surface-footsteps, dialogue-editing, interface-sound-design, procedural-sound-design, audio-budgeting | spatial-audio, mix-review |
| Audio & UI/UX | Yuki Tanaka | player-flow-design, interface-design-system, controller-navigation, responsive-ui-layout, hud-information-hierarchy, settings-interaction, inventory-interface, interface-localisation | hud-interaction, interface-accessibility |
| QA | Marcus Reed (lead) | test-strategy, boundary-testing, automation-fixtures, automation-assertions, integration-coverage, test-matrix, flaky-test-analysis, quality-gates | regression-design, defect-triage |
| QA | Sam Taylor | playtest-preparation, first-session-review, control-usability, accessibility-playtest, session-recovery, difficulty-playtest, player-defect-reporting, playtest-synthesis | exploratory-testing, performance-playthrough |
| Technical Art & VFX | Alex Morgan (lead) | material-library-design, shader-performance, texture-streaming, layered-surface-blending, decal-authoring, procedural-material-masks, art-pipeline-tools, rendering-quality-tiers | pbr-materials, foliage-shading |
| Technical Art & VFX | Felix Park | effect-timing-design, niagara-emitter-design, weather-effects, surface-impact-effects, ribbon-and-trail-effects, gameplay-telegraphs, flipbook-production, vfx-scalability | niagara-effects, character-effects |

## Which instructions apply?

- **Profession** follows a starter employee across games and survives renaming. Editing a shared definition affects every user of that skill. A custom profile can explicitly receive the same skills.
- **Specialism** is optional. Open **Team → Skills & agent** to assign a workflow to an employee across games. To use it in just one game, add project instructions for that workflow there and leave the employee-wide assignment off.
- **Project instructions** stay with the current employee and game. Use them for art direction, budgets, naming and other local constraints. Removing them restores the underlying assignment, if any. Reviewed exports include that direction in the game's agent file. See the [Skills Library guide](skills-library.md).

For a tree pack, Theo already knows modelling, procedural generation, UVs, baking and Unreal preparation. Enable `blender-tree-modelling` for this game and describe the desired species, silhouette, scale and triangle budget in its instructions. Maya can use `forest-art-direction` and Alex can use `foliage-shading`. Felix owns effects, Oliver reviews integration and QA checks repeatability. A different game can use the same employees without receiving the tree brief.

## Upgrade and checks

Version 10 removes the previous 48 automatic links where the original template matches. Version 9 could not distinguish a removed and re-added default pair from an untouched one. Reassign any such specialist you still need. Previous specialist studio defaults turn off. Other explicit employee assignments, skill revisions and game instructions remain. A custom skill using a reserved name stays in place and prevents installation of that template until the name is freed and defaults restored.

An older library receives a versioned SQLite backup before upgrade. Games with all 12 original department names consolidate onto eight desk banks. Narrative joins Production, AI joins Game Design, character modelling and animation share a department, and Audio joins UI/UX. Technical Art gains a dedicated effects specialist. The retained department lead takes precedence. Desks are regrouped. Personalised games with partial or renamed departments are left for manual review. Inactive games and archived employees stay inactive. Unused retired starters are removed by ID. Linked employees and custom profiles are preserved.

Use the updated build after upgrading. Older builds do not understand the new library version. See [backup and recovery](projects.md#backup-and-recovery).

- `npm run test:skills` checks role configuration, handoffs, migration, package validation and approved exports.
- `npm run test:blender -- "C:\Program Files\Blender Foundation\Blender 5.2\blender.exe"` checks the bundled mesh script on disposable geometry with factory settings. It never executes imported skills.
- `npm run verify` checks the full application and runs the isolated desktop walkthrough.

Skill tests validate instructions, assignments and output files. Human reviewers still need to assess creative output, effect performance and Unreal integration. Creating a roster never starts a provider or spends tokens.
