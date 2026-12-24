# 07 · Codex activity and project events

[Roadmap](README.md) · [Next phase](08-agent-orchestration.md)

**Goal** — Make observed file changes and explicitly reported work visible without requiring chat or voice transcript access.

**Depends on** — Phase 03 project roots, Phase 05 identities and Phase 06 tasks.

## Deliverables

1. Define versioned event records with an event ID, project ID, source, timestamp, type and validated payload. Support optional employee, run and task IDs. Include reported changes, tests, failures and preview references.
2. Add a project-scoped `.ai-studio/activity.jsonl` exchange and a documented writer for cooperating tools. Keep SQLite authoritative for studio history. Treat incoming records as claims and never as privileged commands.
3. Watch selected files with Chokidar in main. Exclude build caches and the app’s own exports. Handle duplicate notifications, partial lines, file rotation and app restarts. Close watchers on project changes.
4. Provide a filterable feed and event details panel. Show evidence source, modified paths and timestamps. Drive office animations from reconciled state and document the Codex reporting workflow.

## Exit checks

- [ ] Append an event, repeat it, interrupt a write and rotate the log. Confirm valid records appear once after restart and bad lines are diagnosable.
- [ ] Switch between two projects while changes arrive. No stale event updates the newly selected project.
- [ ] Reject malformed paths, unrelated project IDs and oversized records. A file observation cannot mark a test passed or approve work.
