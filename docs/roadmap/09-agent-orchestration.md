# 09 · Agent orchestration

[Roadmap](README.md) · [Next phase](10-usage.md)

**Goal** — Connect assignments to authorised agent execution where a supported provider permits it.

**Depends on** — Phase 07 queues and Phase 08 event correlation.

## Delivery sequence

- Configuration · [9.1 · Provider foundation](09.1-providers.md), [9.2 · Employee runtime profiles](09.2-runtime.md), [9.3 · Execution briefs](09.3-briefs.md).
- Execution controls · [9.4 · Agent runs and persistence](09.4-runs.md), [9.5 · Scheduler and delegation](09.5-scheduler.md), [9.6 · Workspace and tool control](09.6-workspaces.md).
- Studio and recovery · [9.7 · Live studio integration](09.7-studio.md), [9.8 · Delivery and recovery](09.8-recovery.md), [9.9 · Integration and handoff](09.9-verification.md).
- Live integration · [9.10 · Live Codex integration](09.10-live-codex.md).

All ten share `phase-nine`. See the [orchestration guide](../orchestration.md) and the [Phase 8 handoff](08.9-handoff.md).

## Batch 3 handoff

9.1–9.9 are complete for local rehearsals. Review a task brief, propose a rehearsal and approve it in Operations. Scheduling, scoped staging and reservations are available with the local test adapter only. Live review is a separate 9.10 workflow. Rehearsal approval cannot start it. Follow a run to the studio and inspect it from the feed, a profile or task. Interrupted attempts require reconciliation. Review retained partial evidence and earlier attempts in Operations. The [scale results](09.9-verification.md) and [provider readiness guide](../orchestration.md#provider-readiness) cover verification and the Phase 10 handoff. Phase 9 stays open for a separately authorised live trial.

## Deliverables

1. Verify supported provider interfaces, access, costs, cancellation and concurrency. Record available capabilities. Support manual handover when execution is unavailable. Keep credentials out of renderer state and project files.
2. Map employee profiles to optional runtime configurations. Track each run separately with explicit scope, project, task, inputs, owner, limits, external session ID and terminal outcome.
3. Build a bounded scheduler with project leads, dependency checks, shared resource reservations, cancellation, timeouts and recovery. Isolate parallel writes or serialise overlapping work, especially binary Unreal assets.
4. Reconcile interrupted sessions before retries. Record handovers, output evidence and approval points. Keep dispatch and billable work under explicit user control.

## Exit checks

- [x] Test queued, running, cancelled, failed and interrupted runs with a test adapter. Duplicate acknowledgements cannot create duplicate runs.
- [x] Exercise concurrent tasks with shared and disjoint files. Prove conflicting writes are prevented and stale reservations can be recovered.
- [x] Verify disabled dispatch with missing access.
- [ ] Document a real authorised integration test before marking a provider operational.
