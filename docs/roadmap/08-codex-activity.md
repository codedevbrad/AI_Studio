# 08 · Codex activity and project events

[Roadmap](README.md) · [Next phase](09-agent-orchestration.md)

**Goal** — Make observed file changes and explicitly reported work visible without requiring chat or voice transcript access.

**Depends on** — Phase 03 project roots, Phase 05 identities and Phase 07 tasks.

## Delivery sequence

- Foundation · [8.1 storage](08.1-storage.md), [8.2 reporting](08.2-reporting.md), [8.3 monitoring](08.3-monitoring.md).
- Review · [8.4 feed](08.4-feed.md), [8.5 workspace](08.5-workspace.md), [8.6 delivery](08.6-delivery.md).
- Office · [8.7 employee activity](08.7-state.md), [8.8 animation](08.8-office.md), [8.9 verification](08.9-handoff.md).

All nine share `phase-eight`. Follow the [activity guide](../activity.md) for authority, scope and verification.

## Deliverables

1. Define versioned event records with an event ID, project ID, source, timestamp, type and validated payload. Support optional employee, run and task IDs. Include reported changes, tests, failures and preview references.
2. Add a project-scoped `.ai-studio/local/activity.jsonl` exchange and a documented writer for cooperating tools. Keep SQLite authoritative for studio history. Treat incoming records as claims and never as privileged commands.
3. Watch selected files with Chokidar in main. Exclude build caches and the app’s own exports. Handle duplicate notifications, partial lines, file rotation and app restarts. Close watchers on project changes.
4. Provide a filterable feed and event details panel. Show evidence source, modified paths and timestamps. Drive office animations from reconciled state and document the Codex reporting workflow.

## Exit checks

- [x] Append an event, repeat it, interrupt a write and rotate the log. Confirm valid records appear once after restart and bad lines are diagnosable.
- [x] Switch between two projects while changes arrive. No stale event updates the newly selected project.
- [x] Reject malformed paths, unrelated project IDs and oversized records. A file observation cannot mark a test passed or approve work.
- [ ] Follow a report through the feed, Activity workspace, task review and office. Verify expiry, accessibility and the integrated scale run.

## Verification

The storage, monitoring, feed, search and delivery batches through 8.6 are complete. Run `npm run verify:activity` for the automated checks and [Electron walkthrough](../activity.md#verification). The next open work is [8.7 · Employee activity](08.7-state.md).
