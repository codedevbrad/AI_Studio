# 07 · Tasks, milestones and assignments

[Roadmap](README.md) · [Next phase](08-codex-activity.md)

**Goal** — Track work on Game Build cards from backlog through technical review.

**Depends on** — Phase 03 project persistence, Phase 05 employee identities and Phase 06 Game Build cards.

## Handoff from Phase 6

Use the existing project and feature IDs in the [Game Build contract](../../src/shared/game-build.ts). A feature may have no milestone. Keep task state, intended assignment and approval separate from immutable revision credits. Preserve the original milestone context when work moves. Read [the game workflow](../game-build.md) before extending it.

## Deliverables

1. Link tasks to feature cards, milestones and permanent categories. Add subtasks, dependencies, priorities, due dates, estimated effort, optional token estimates, acceptance criteria and completion evidence.
2. Implement a shared transition policy for Backlog → Planning → Assigned → In progress → Internal review → Awaiting approval → Completed. Record blocking reasons, rejected work, revision requests and reopen events.
3. Provide a Kanban board with drag-and-drop and keyboard controls, employee queues and a milestone view. Compute progress from recorded work and show how each total is calculated.
4. Record the actor, timestamp and reason for each change. Apply related task, capacity and history changes in a single transaction.

## Exit checks

- [ ] Exercise a task through assignment, review, revision and approval. Restore board order and audit history on restart.
- [ ] Reject dependency cycles, cross-project references, stale edits and invalid transitions. Flag over-capacity assignments.
- [ ] Verify a blocked dependency keeps dependent work out of the runnable queue. Completing a task never signs off a human playtest.
