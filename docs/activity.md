# Activity in a game workspace

[Phase 8 plan](roadmap/08-codex-activity.md) · [Tasks and reviews](tasks.md)

## What counts as evidence

A saved file tells us that a path changed. A report says what a cooperating tool claims it did. A staff or task reference identifies context, without proving who performed the work. Only the existing task workflow can move a card or approve delivery. The technical director still runs Unreal and reviews work.

## Delivery plan

The first batch adds local history, a reporting command and monitoring. SQLite owns the history. Managed games use `.ai-studio/local/activity.jsonl` for transport because existing workspace templates already exclude that directory from Git. This avoids changing existing game instructions and publication checks. Imports can be observed without writing support files into them. A project without a local root has no file activity.

The second batch adds the Studio feed, Activity workspace and evidence links. The last batch connects reconciled activity to employees and animation and verifies the whole workflow. Execution belongs to Phase 9, usage to Phase 10 and conversation access to Phase 11.

## Local history

Each project has its own ordered history in the studio SQLite library. History keeps the original employee name, task title, feature and milestone references available at ingestion. A later rename cannot rewrite the report. The recorded time and the time claimed by the writer are separate. The read-only desktop connection returns up to 100 events at a time, newest first, and the latest 20 diagnostic reasons. These records are independent of task status and Game Build revisions.

Removing a project registration removes its history from that library. Archiving retains it. Relinking a game folder keeps history and resets the import position. A backup includes both history and the import position.

## Privacy

Use short descriptions, relative file names and explicit IDs. Omit credentials, raw commands, transcripts and build logs. Treat game files and incoming text as untrusted input. Keep diagnostics limited to actionable reasons. Never infer a test result, skill use or an approval from a file save.
