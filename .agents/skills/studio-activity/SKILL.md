---
name: studio-activity
description: Use when reporting real progress, changes, blockers or failures from a cooperating tool in a managed AI Studio game.
---

# Report game activity

1. Read the [reporting guide](../../../docs/activity.md#report-a-change). Verify the game manifest using the context command. Stop on a mismatch. Use only the workspace the user selected for this work.
2. Choose one event for a meaningful change. Use `work.started` when work actually starts, `work.progress` for a concrete step, `files.changed` for authored files, or `work.blocked` and `work.failed` with a short actionable explanation. Report completion of the requested work separately from technical approval.
3. Prepare one JSON object with a short factual summary. Include IDs only when confirmed for this game. Use relative paths and never send credentials, terminal output, prompts or transcripts.
4. Append with the documented command. Save its event ID and timestamp for an identical retry. A successful append only confirms the local handoff. If reporting fails, state that fact and keep the work intact.
