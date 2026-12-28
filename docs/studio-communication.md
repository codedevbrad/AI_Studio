# Studio communication

## Local commands

Run `npm run --silent studio -- project` in the AI Studio checkout to identify the selected game. Open Studio once after an upgrade. The CLI refuses to create or migrate a library. All other commands take one UTF-8 JSON object on standard input (up to 64 KiB). A successful call prints a JSON object with `ok: true`. A rejected command returns a nonzero exit code and `ok: false`.

| Read command | Fields | Returns |
| --- | --- | --- |
| project | None | Selected game identity and overview |
| tasks | projectId, optional offset | Up to 100 tasks in the selected game |
| employees | projectId | Project members and departments |
| skills | projectId, employeeId | Effective professional skills and project overrides |
| context | projectId, taskId | Current assignment, brief, revision and recent task history |

In PowerShell, for a read-only example using the selected game, run

```powershell
$game = npm run --silent studio -- project | ConvertFrom-Json
@{projectId=$game.project.id} | ConvertTo-Json -Compress | npm run --silent studio -- tasks
```

### Reporting authorised work

Read context first. Every change requires `projectId`, `taskId`, `employeeId`, the returned `revision`, a fresh UUID `requestId` and a short `summary` of actual work. Supply the owner ID for production and the assigned reviewer ID for internal review. Use the new revision in the receipt for subsequent work. If the result was lost, repeat the exact request with its original ID. A conflicting retry is rejected. Refresh context before proceeding after an outside edit.

| Command | Extra fields and effect |
| --- | --- |
| start | Optional mode. Start assigned work or record work on the current stage. |
| progress | Optional mode (typing, modelling, testing, waiting, attention) and integer progress from 0 to 100. |
| checklist | Supply one-based arrays of subtasks and/or criteria to mark verified items. Existing marks stay intact. |
| evidence | Supply files as game-relative references to delivered work. The report does not verify file contents or existence. |
| block | Put work on hold with the summary as the reason. Release the hold in Tasks. |
| submit | Include reportIds from the owner's evidence receipts. Existing workflow rules enforce prerequisite and checklist completion. |
| review | Use decision `changes` or `pass` and record independent findings in the summary. Passing stops at Awaiting approval. |

Only report actual work. The CLI accepts no approval, arbitrary SQL, command execution or file content. Activity and task changes persist even when the desktop is closed. Refresh open views if necessary until the live synchronisation work in 10.7.

## Manual handoff

Open an assigned task and review the brief before copying it. Studio shares selected relative path names in the brief. The clipboard action does not read the files or grant permission to act. Review previous provider attempts and simulations under Operations. They cannot dispatch work or animate an active desk.

[Phase 10](roadmap/10-ai-orchestration-redesign.md) · [Tasks](tasks.md) · [Activity](activity.md)

## Design

An active Codex conversation coordinates authorised work. Studio stores the selected game's assignments, reports and evidence. Opening Studio does not launch a worker. A session identifies an attempt, a task describes the assignment and a review records a decision. Missing reports cannot establish whether an external process is still working.

The first batch retires provider and rehearsal entry points, introduces a local command interface and records work sessions. The next two batches cover employee handoffs, task and Operations views, live synchronisation, settings and end-to-end verification. Approval stays with the technical director. Game assets and game repositories remain separate.
