# 08 · Agent orchestration

[Roadmap](README.md) · [Next phase](09-usage.md)

**Goal** — Connect assignments to authorised agent execution where a supported provider permits it.

**Depends on** — Phase 06 queues and Phase 07 event correlation.

## Deliverables

1. Verify supported provider interfaces, access, costs, cancellation and concurrency. Record available capabilities. Support manual handover when execution is unavailable. Keep credentials out of renderer state and project files.
2. Map employee profiles to optional runtime configurations. Track each run separately with explicit scope, project, task, inputs, owner, limits, external session ID and terminal outcome.
3. Build a bounded scheduler with project leads, dependency checks, shared resource reservations, cancellation, timeouts and recovery. Isolate parallel writes or serialise overlapping work, especially binary Unreal assets.
4. Reconcile interrupted sessions before retries. Record handovers, output evidence and approval points. Keep dispatch and billable work under explicit user control.

## Exit checks

- [ ] Test queued, running, cancelled, failed and interrupted runs with a test adapter. Duplicate acknowledgements cannot create duplicate runs.
- [ ] Exercise concurrent tasks with shared and disjoint files. Prove conflicting writes are prevented and stale reservations can be recovered.
- [ ] Verify disabled dispatch with missing access. Document a real authorised integration test before marking a provider operational.
