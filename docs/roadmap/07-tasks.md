# 07 · Tasks, milestones and assignments

[Roadmap](README.md) · [Next phase](08-codex-activity.md)

**Goal** — Track work on Game Build cards from backlog through technical review.

**Depends on** — Phase 03 project persistence, Phase 05 employee identities and Phase 06 Game Build cards.

## Handoff from Phase 6

Use the existing project and feature IDs in the [Game Build contract](../../src/shared/game-build.ts). A feature may have no milestone. Keep task state, intended assignment and approval separate from immutable revision credits. Preserve the original milestone context when work moves. Read [the game workflow](../game-build.md) before extending it.

## Workflow

See [Tasks and assignments](../tasks.md). Batch 1 covers 07.1–07.3, batch 2 covers 07.4–07.6 and batch 3 covers 07.7–07.9. Each subphase has its own commit on `phase-seven`.

## Phase requirements

1. Link tasks to feature cards, milestones and permanent categories. Add subtasks, dependencies, priorities, due dates, estimated effort, optional token estimates, acceptance criteria and completion evidence.
2. Implement a shared transition policy for Backlog → Planning → Assigned → In progress → Internal review → Awaiting approval → Completed. Record blocking reasons, rejected work, revision requests and reopen events.
3. Provide a Kanban board with drag-and-drop and keyboard controls, employee queues and a milestone view. Compute progress from recorded work and show how each total is calculated.
4. Record the actor, timestamp and reason for each change. Apply related task, capacity and history changes in a single transaction.

## Deliverables

1. [SQLite task storage](07.1-storage.md) — Persist task records and history against existing projects and features.
2. [Task creation and editing](07.2-editor.md) — Plan work from a Game Build feature, including independent work.
3. [Employee assignments and skills](07.3-assignments.md) — Choose an owner and reviewer with visible skill matches and workload warnings.
4. [Dependencies and workflow](07.4-workflow.md) — Enforce task transitions, dependencies, blockers and reasons.
5. [Task workspace and Kanban](07.5-board.md) — Open Tasks from the game sidebar and organise work in overview, board and list views.
6. [Employee queues and office](07.6-queues.md) — Show assignments, reviews and capacity from Team and the animated office.
7. [Feature and milestone progress](07.7-progress.md) — Summarise tasks on features and milestones while preserving independent work.
8. [Reviews and Codex planning](07.8-reviews.md) — Review evidence, request changes and preview proposed task plans.
9. [Integration and handoff](07.9-verification.md) — Prove the task lifecycle and publish repeatable tests before activity tracking.

## Verification

Run `npm run verify:tasks` from the repository root. See [the test matrix and manual steps](../tasks.md#verification) for individual checks. The [final handoff](07.9-verification.md) covers restart, workload, isolation and recovery. Observed activity is next in [Phase 8](08-codex-activity.md).

## Exit checks

- [x] 07.1 · SQLite task storage
- [x] 07.2 · Task creation and editing
- [x] 07.3 · Employee assignments and skills
- [x] 07.4 · Dependencies and workflow
- [x] 07.5 · Task workspace and Kanban
- [x] 07.6 · Employee queues and office
- [x] 07.7 · Feature and milestone progress
- [x] 07.8 · Reviews and Codex planning
- [x] 07.9 · Integration and handoff

- [x] Exercise a task through assignment, review, revision and approval. Restore board order and audit history on restart.
- [x] Reject dependency cycles, cross-project references, stale edits and invalid transitions. Flag over-capacity assignments.
- [x] Verify a blocked dependency keeps dependent work out of the runnable queue. Completing a task never signs off a human playtest.
