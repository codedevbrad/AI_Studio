# Activity in a game workspace

[Phase 8 plan](roadmap/08-codex-activity.md) · [Tasks and reviews](tasks.md)

## What counts as evidence

A saved file tells us that a path changed. A report says what a cooperating tool claims it did. A staff or task reference identifies context, without proving who performed the work. Only the existing task workflow can move a card or approve delivery. The technical director still runs Unreal and reviews work.

## Delivery plan

The first batch adds local history, a reporting command and monitoring. SQLite owns the history. Managed games use `.ai-studio/local/activity.jsonl` for transport because existing workspace templates already exclude that directory from Git. This avoids changing existing game instructions and publication checks. Imports can be observed without writing support files into them. A project without a local root has no file activity.

The second batch adds the Studio feed, Activity workspace and evidence links. The last batch connects reconciled activity to employees and animation and verifies the whole workflow. Execution belongs to Phase 9, usage to Phase 10 and conversation access to Phase 11.

## Privacy

Use short descriptions, relative file names and explicit IDs. Omit credentials, raw commands, transcripts and build logs. Treat game files and incoming text as untrusted input. Keep diagnostics limited to actionable reasons. Never infer a test result, skill use or an approval from a file save.
