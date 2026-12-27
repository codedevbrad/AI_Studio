# 06 · Game Build

[Roadmap](README.md) · [Next phase](07-tasks.md)

**Goal** — See the whole game's development, drill into individual features and follow their decisions to the files they affect.

**Depends on** — Project persistence, workspace navigation and the studio team. All nine subphases share `phase-six`.

## Deliverables

1. [SQLite storage](06.1-storage.md) — Persist each game’s milestones, features and stable identities in the studio database.
2. [Milestones and feature cards](06.2-milestones.md) — Create, edit, order and move game work in Game Build.
3. [Project timeline](06.3-timeline.md) — Record changes with explanations, owners, checks and milestone context at the time of the change.
4. [Project overview and categories](06.4-categories.md) — Show the whole game, its current work and ten permanent disciplines.
5. [Game Files and Unreal structure](06.5-files.md) — Explore the registered game’s relevant content from a separate project page.
6. [Decisions and game logic](06.6-decisions.md) — Connect design and engineering decisions to the files, features and revisions they explain.
7. [Asset gallery and previews](06.7-previews.md) — Review game assets and their source locations inside the project.
8. [Git and employee contributions](06.8-history.md) — Relate reported work to real staff identities and local repository evidence.
9. [Integration and handoff](06.9-verification.md) — Prove the complete workflow in isolated projects and publish repeatable checks.

## Product decisions

Use the studio’s SQLite library for project-owned records, transactional writes and restart recovery. Game files and local Git stay authoritative for actual content and commits. Export readable records into the game on request. Preserve the game’s own history. Never populate a real project with the Zombie Survival example.

Group work by milestone or keep it independent. A feature retains its identity when its milestone changes. Record work type separately from discipline. A later bug fix can reference a released feature without reopening its earlier milestone. Keep the first two planning cards pinned. Use [eight default milestones](../game-build.md#default-milestones-and-approval), seven planning cards and optional suggestions for later milestones. Require explicit approval for completion. Separate reported progress from tests, staff attribution, Git evidence and Unreal playtesting.

The ten categories are Gameplay, Programming, World Design, Level Design, Art & Assets, Artificial Intelligence, Audio, UI & UX, Optimisation and Testing & Bugs. Task scheduling follows in Phase 7. Execution, formal asset approvals and Unreal launches remain separate.

## Exit checks

- [x] Open the initial Game Build sidebar entry and the two starter cards.
- [x] 06.1 · SQLite storage
- [x] 06.2 · Milestones, suggested cards and approval
- [x] 06.3 · Project timeline
- [x] 06.4 · Project overview and categories
- [x] 06.5 · Game Files and Unreal structure
- [x] 06.6 · Decisions and game logic
- [x] 06.7 · Asset gallery and previews
- [x] 06.8 · Git and employee contributions
- [x] 06.9 · Integration and handoff

## Verification

Use disposable projects, local repositories and isolated SQLite files. Check the shared contract in main and exercise the real desktop bridge. Preserve user workspaces and avoid live GitHub calls. Each child brief records its own evidence.
