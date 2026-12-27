# 05 · Team management

[Roadmap](README.md) · [First subphase](05.1-foundation.md) · [Next phase](06-game-build.md)

**Goal** — Give employees a persistent identity, a place in the animated studio and reusable skills that adapt to each game.

**Depends on** — Phase 03 repositories, Phase 04 office interactions and Phase 04.5 game navigation.

## Deliverables

1. 05.1 · Data model and architecture — Keep shared employee identities separate from each game’s staffing decisions.
2. 05.2 · Employee directory — Recruit a shared employee into a game without duplicating their identity.
3. 05.3 · Departments and leads — Give each game its own departments, reporting structure and leadership.
4. 05.4 · Pixel-art appearance editor — Make each employee recognisable in the directory and the animated attic.
5. 05.5 · Seating and studio integration — Show the selected game’s actual team at their assigned desks in the animated loft.
6. 05.6 · Profiles and camera navigation — Reach the same employee profile from the Team screen or an animated desk.
7. 05.7 · Capacity and status — Show planned workload across games and distinguish it from observed agent activity.
8. 05.8 · Integration and verification — Verify the complete staffing workflow in Electron and document repeatable acceptance checks.
9. 05.9 · Skills Library and agent identities — Give employees reusable expertise across games and apply each game’s instructions only within its own workspace.

## Plan and review order

Start with the shared identity model. Bring employees into the office, verify the staffing workflow in 05.8, then repeat those checks with the Skills Library in 05.9. Track each subphase in the [roadmap index](README.md). The parent stays open until all nine have evidence.

| Subphase | Prerequisites |
| --- | --- |
| [05.1 · Data model and architecture](05.1-foundation.md) | 03, 04, 04.5 |
| [05.2 · Employee directory](05.2-employees.md) | 05.1 |
| [05.3 · Departments and leads](05.3-departments.md) | 05.2 |
| [05.4 · Pixel-art appearance editor](05.4-appearance.md) | 05.2 |
| [05.5 · Seating and studio integration](05.5-seating.md) | 05.3, 05.4 |
| [05.6 · Profiles and camera navigation](05.6-profiles.md) | 05.5 |
| [05.7 · Capacity and status](05.7-capacity.md) | 05.3, 05.6 |
| [05.8 · Integration and verification](05.8-verification.md) | 05.1–05.7 |
| [05.9 · Skills Library and agent identities](05.9-skills.md) | 05.1, 05.2, 05.3, 05.6 |

All nine subphases inherit `phase-five`. Each keeps its own brief, checklist and status on the shared milestone branch.

## Scope

The studio owns employee profiles, permanent [profession skills](../core-team.md), optional specialist workflows and shared reviews. Each game owns its team membership, department structure, leads, desks, capacity allocations and project instructions. A change to a project assignment must leave other games intact. Employee profiles show actual recorded information and explicit empty states.

The technical director reviews changes. Codex can assist with planning and handoff. Task ownership arrives in [Phase 7](07-tasks.md), recorded activity in [Phase 8](08-codex-activity.md), authorised execution in [Phase 9](09-agent-orchestration.md) and measured usage in [Phase 10](10-usage.md). An employee or skill record never starts an agent.

## Phase 5 handoff

All nine subphases are complete on `phase-five`. The team tests cover persistence, desk uniqueness, history and assignment rules. The Electron walkthrough checks an eight-person roster and department transfers. All three onboarding enhancements are complete. 05.4 and 05.5 now share employee appearances across portraits, previews and the active game's assigned desks. The shared profiles, camera, capacity and status views are complete. The [Skills Library](../skills-library.md) supports manual and reviewed file handoff. See the [acceptance walkthrough](../team-review.md).

## Project onboarding

Keep these enhancements on `phase-five` with a separate tested commit per enhancement. They extend 05.1–05.3. Leave 05.4 planned.

1. **Workforce library.** Staff each of the eight departments with a [core pair](../core-team.md). Preserve custom profiles, edits and archives. Keep manual creation and recruitment available.
2. **Game overview.** Combine project details with Unreal selection. Collect genre, perspective, art style, world type, multiplayer, target platform and a description in step two. Support custom values, review and later edits. Give Codex readable project context without overwriting game files. Preserve source control and roadmap setup.
3. **Automatic staffing.** Preview all departments and their leads before saving. Staff every new game, including plans and imports, with a minimum of one employee per default department at creation. Allow changes to department size. Give existing projects an explicit option to fill gaps without replacing assignments. Omit studio size and scoring. Creating records never runs a model.

### Verification

Run `npm run test:team` for shared identities, assignments, alternate leads, upgrades, imports and rollback. `npm test -- tests/project-overview.test.ts tests/workspace.test.ts` checks custom values, editing, migration from version 4 and the local Codex snapshot. `npm run verify` builds and drives the production wizard, including a 16-person plan, a 16-person workspace with a promoted lead, manual recruitment and gap filling.

## Exit checks

- [x] Verify the reusable workforce covers the eight presets and respects existing employees, edits and archives.
- [x] Save and reopen a custom game overview, edit it in Project Settings and verify the Codex handoff.
- [x] Review and customise the team, create a fully staffed game and fill gaps in an existing project without duplicating staff or replacing leads.

- [x] Create eight distinct profiles, assign a lead, move one employee to another department and confirm persistence after restart.
- [x] Prevent duplicate desk assignments and invalid lead relationships. Keep historical references intact when archiving a profile.
- [x] Show cross-project commitments without exposing unrelated task details. Creating a virtual employee never starts a model session.
- [x] Select the same employee from Team and the animated office. Verify appearance, location, status, accessibility and game isolation.
- [x] Assign shared and project-specific skills, switch games and verify that only the correct instructions appear. Review the proposed handoff without executing it.
- [x] Record evidence for 05.1 through 05.9, including the final integrated regression run.
