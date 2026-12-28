# 10 · AI Orchestration Redesign

[Roadmap](README.md) · [Next phase](11-usage.md)

**Goal** — Let an active Codex conversation coordinate assigned work while AI Studio displays progress, evidence and decisions for the selected game.

**Depends on** — Phase 07 assignments and approval, Phase 08 activity and Phase 09 review evidence. Branch `phase-ten`.

## Delivery sequence

- Batch 1 · [10.1 · Architecture Cleanup](10.1-cleanup.md), [10.2 · Studio Communication](10.2-communication.md), [10.3 · Work Sessions](10.3-sessions.md).
- Batch 2 · [10.4 · Employee Orchestration](10.4-employees.md), [10.5 · Task Execution](10.5-tasks.md), [10.6 · Operations Redesign](10.6-operations.md).
- Batch 3 · [10.7 · Live Studio Integration](10.7-studio.md), [10.8 · Settings Redesign](10.8-settings.md), [10.9 · Integration Testing](10.9-verification.md).

Each subphase shares `phase-ten` and has its own verification and commit. See the [integration guide](../studio-communication.md).

## Batch 1 handoff

The desktop retains manual handoff and historical Operations. Use the [local commands](../studio-communication.md) to inspect the selected game, report actual work and reconcile a session. The CLI shares the task, activity and approval rules with the application. Batch 3 adds automatic refresh across open views.

## Batch 2 handoff

The owner and reviewer receive separate guidance. Open Tasks for the evidence and decision history, or Operations to filter work across the current game, inspect a session and request a stop. The [recovery guide](../studio-communication.md#operations-and-stop-requests) explains acknowledgement and confirmed release. Use Refresh to recover missed updates. No real game trial is included in this batch.

## Batch 3 handoff

[Live updates](10.7-studio.md) now follow committed reports. [Settings](10.8-settings.md) shows workspace health, local diagnostics and the last report. A quiet or stale attempt needs an explicit decision. An active Codex conversation still coordinates the work.

The [integration replay and scale results](../studio-verification.md) cover interruption, delivery, review, restart and the technical approval gate. The design was a disposable fixture. A real game trial needs separate authorisation. Approval and manual playtesting remain with the technical director.

## Starting point

The [T-001 trial](09.10-live-codex.md#chat-led-trial) needed explicit updates from a coordinator. The task and activity history showed the work, but Operations had no corresponding entry. An open task could show its previous stage until refreshed.

## Deliverables

1. Define a supported way for an active conversation to read a scoped assignment and report changes. Validate the selected game, task, owner, reviewer, pinned skills and current revision.
2. Show the same work in Operations, Tasks, Activity and the animated studio. Preserve the origin of each report, the handoff between employees and the distinction between sessions, rehearsals and provider attempts.
3. Clarify Settings so the technical director can see which workflow is in use, what access it requires and whether a session is active. Opening Studio must never start a paid request.
4. Keep submitted evidence and independent review separate from technical director approval. Make interrupted work recoverable without duplicate actions or automatic retries.

## Exit checks

- [x] Replay the design handoff in a disposable game. Verify the owner, reviewer, skills, subtasks, evidence and live stage changes across all four views without a manual refresh.
- [x] Reject stale and cross-game updates. Replay duplicate reports and restart mid-task without losing evidence, starting another attempt or advancing unrelated work.
- [x] Verify that Settings and Operations distinguish chat-led work, local rehearsals and failed provider attempts. Show what happens when the conversation stops.
- [x] Stop at Awaiting approval after internal review. Confirm only the technical director can sign off and no dependent task, game build or playtest starts automatically.
