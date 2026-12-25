# 06 · Game Build

[Roadmap](README.md) · [Next phase](07-tasks.md)

**Goal** — Organise each game's work by milestone and feature so the team can find the brief, design references and decisions for a feature in one place.

**Depends on** — Project records, project navigation and the team directory. Work on `phase-six`.

## Deliverables

1. Replace Inspiration & Thoughts with a project-specific Game Build screen. Open Concept & Planning with Game Art Direction and Core Gameplay Ideas as the two starter cards.
2. Give each game durable milestone and card records. Support new workspaces, linked games and planning-only projects without duplicating starter cards.
3. Support adding, arranging and editing milestones and feature cards. Keep the two foundation cards available as work progresses. Preserve feature history across milestones.
4. Link design images, documents, decisions and asset locations to their feature. Report missing files and preserve source files when removing links.
5. Establish the category view for Gameplay, Programming, World Design, Level Design, Art & Assets, Artificial Intelligence, Audio, UI & UX, Optimisation and Testing & Bugs. Phase 7 will connect individual tasks and assignments.

## First increment

Only the sidebar, screen and read-only starter cards are in scope. The cards reference the selected game's overview. The illustrations are interface artwork. They do not represent approved game art. There are no saved milestones, generated documents, assigned employees or progress estimates in this increment.

## Exit checks

- [x] Open Game Build from the expanded and collapsed sidebar. Check both starter cards, keyboard access, narrow layouts, project switches and reload.
- [ ] Save milestones and cards independently in two games. Reopen a planning project after linking it and verify that its starter cards still appear exactly once.
- [ ] Edit and reorder milestones and cards without losing the foundation cards or previous work.
- [ ] Open references from a feature, handle missing locations and confirm that removing a link leaves the original file intact.
- [ ] Browse all ten categories without duplicating feature records. Confirm project isolation and document the handoff to Tasks and assignments.

## Verification

The [Electron walkthrough](../../scripts/smoke-workspaces.cjs) opens Game Build in two disposable projects, one with a blank overview. It exercises the collapsed sidebar, saved navigation, milestone toggle, Space and Enter on the cards, the settings link and layout at 680, 1024 and 1440 pixels. The [project tests](../../tests/projects.test.ts) cover resuming a previously saved Inspiration page. Next, define durable milestone and card records for each game.
