# 06 · Tasks, milestones and assignments

[Roadmap](README.md) · [Next phase](07-codex-activity.md)

**Goal** — Track ownership, dependencies and acceptance from backlog through technical review.

**Depends on** — Phase 03 project persistence and Phase 05 employee identities.

## Deliverables

1. Add tasks, subtasks, dependencies, priorities, milestones, due dates, estimated effort, optional token estimates, acceptance criteria and completion evidence.
2. Implement a shared transition policy for Backlog → Planning → Assigned → In progress → Internal review → Awaiting approval → Completed. Record blocking reasons, rejected work, revision requests and reopen events.
3. Provide a Kanban board with drag-and-drop and keyboard controls, employee queues and a milestone view. Compute progress from recorded work and show how each total is calculated.
4. Record the actor, timestamp and reason for each change. Apply related task, capacity and history changes in a single transaction.

## Exit checks

- [ ] Exercise a task through assignment, review, revision and approval. Restore board order and audit history on restart.
- [ ] Reject dependency cycles, cross-project references, stale edits and invalid transitions. Flag over-capacity assignments.
- [ ] Verify a blocked dependency keeps dependent work out of the runnable queue. Completing a task never signs off a human playtest.
