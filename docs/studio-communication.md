# Studio communication

## Local commands

To save an AI Studio suggestion, follow [Save a Dev idea](codex.md#save-a-dev-idea). The `idea` command works independently of the game commands below.

Run `npm run --silent studio -- project` in the AI Studio checkout to identify the selected game. Open Studio once after an upgrade. The CLI refuses to create or migrate a library. All other commands take one UTF-8 JSON object on standard input (up to 64 KiB). A successful call prints a JSON object with `ok: true`. A rejected command returns a nonzero exit code and `ok: false`.

| Read command | Fields | Returns |
| --- | --- | --- |
| project | None | Selected game identity and overview |
| tasks | projectId, optional offset | Up to 100 tasks in the selected game |
| employees | projectId | Project members and departments |
| skills | projectId, employeeId | Effective professional skills and project overrides |
| context | projectId, taskId | Current assignment, brief, revision, open session ID and recent task history |
| session | projectId with optional filters or a sessionId | Attempts or one attempt and its history |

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
| submit | Include one to eight distinct reportIds from the current owner session's evidence receipts. Existing workflow rules enforce prerequisite and checklist completion. |
| review | Use decision `changes` or `pass` and record independent findings in the summary. Passing stops at Awaiting approval. |

At submission, Studio links supported files and previews in the selected reports to the task’s feature. Studio checks the workspace identity, path and regular file metadata. An offline workspace, missing output or unsupported format stays in the report for follow-up. Include each delivered path in the selected evidence, including any preview you want linked. Declaring an output, sending a progress update or dropping a report in the game folder does not attach a file.

Only report actual work. The CLI accepts no approval, arbitrary SQL, command execution or file content. Activity and task changes persist even when the desktop is closed. Open views follow committed changes for the selected game. Reopening a view reads the latest saved state. A paused feed or selected historical page keeps its position until you resume or choose the latest records.

### Review rounds

During Internal review and Awaiting approval, `context.submission` shows the latest submission note and linked report IDs with safe file references. Check the actual evidence before deciding. A `review` with decision `changes` sends work back for revision. Start a fresh owner attempt, check the findings in history and use new `evidence` receipts for resubmission. An imported activity or an earlier session’s receipt cannot be submitted through the CLI. A checklist update must confirm at least one unchecked row. Critical work requires an acceptance criterion and a verification subtask.

### Employee instructions and credit

Read `context.handoff` for the owner, reviewer, departments, roles, agent names and skill versions. Follow the assigned person's scoped `brief.text` only within the authorised request. During Internal review, the reviewer receives their own guidance and effective skills. The owner’s pinned versions remain part of the assignment. Changes to applicable instructions require a fresh handoff. The assignment by itself creates no session.

Choose the origin when starting an attempt. Later commands inherit it and cannot replace it.

| execution | When to use | Task history |
| --- | --- | --- |
| coordinated | Codex carried out or coordinated the work in this conversation | Codex |
| delegated | A separate worker actually received the handoff | Delegated |
| manual | A person performed the work and it is being recorded here | Manual |
| external | The report came from another tool or workflow | External |

The role, original credit and skill version references remain available in the session detail. The two Codex origins use the Codex activity source. Manual and external reports use the tool source. None of these labels grant authority to run a tool or approve delivery.

### Work sessions

A session belongs to one game, task and assigned person. Starting a session records work authorised in the active conversation. It does not call Codex, launch an employee or open a tool. Use `execution: "coordinated"` for work directed here (the default). Use `"delegated"` only when the work has actually been handed to a worker.

1. Read `context`. Use its **top-level** `revision` for `start`. Omit `sessionId` on start. Supply `preparing: true` if preparation is still under way.
2. Store the returned `sessionId` and include it in every later change, with the latest top-level revision and a new request ID. The receipt's `eventId` identifies the report. Replaying a request returns its original receipt, so check fresh context before continuing after a lost response.
3. Report completed steps, progress and evidence. When the owner submits, that attempt closes. During Internal review the **reviewer** starts a separate session. A review requesting changes closes the review attempt and returns work to the owner for a new attempt. A pass leaves the task at Awaiting approval.
4. Use `finish` to close a work session without submitting or approving the task. Use `cancel` to record a stopped attempt. Both free reservations and leave the current task stage intact.

Declare the necessary game-relative file paths in `inputs` and `outputs`, and exclusive tool names in `tools` on start. All three are optional arrays. Studio coordinates declared resources between participating sessions. External tools and undeclared paths remain outside these reservations. Two sessions cannot share an employee, task, declared file, split Unreal package or exclusive tool. Tool names are Blender, Python, Mesh validation, Image tools, Audio tools, Build tools, Unreal tools and Automated tests.

### Inspecting and recovering a session

Run `npm run --silent studio -- session` with `projectId` and optionally `taskId` and `offset` to list 100 attempts at a time, open attempts first. For example, after the read-only project command above, run

```powershell
@{projectId=$game.project.id} | ConvertTo-Json -Compress | npm run --silent studio -- session
```

Supply `projectId` and `sessionId` instead for the original assignment, reservations requested, current state and latest 50 reports. Use the earliest returned sequence as `before` for the preceding page.

- Five minutes without an update marks an open attempt stale. Silence never confirms that a worker stopped. Use `interrupt` for a known interruption. A stale, blocked or interrupted attempt keeps its reservations across restarts.
- Check the actual work and the last accepted report. Supply the session's `lastEventId` and `decision` with the normal change fields to `reconcile`. Choose `resume` only for the same attempt and assignment. Remove any task hold in Tasks first.
- Once work has stopped, choose `release` to close that attempt as Cancelled and free its reservations. Use the original session's employee ID and the current assignment revision, even after reassignment. If Tasks shows the task has been unassigned, use `revision: null`. A release never changes the task or starts a replacement.

### Operations and stop requests

Open **Operations** for the selected game. Search by task number, title, employee or feature. Open includes every unfinished attempt. Attention includes stale, blocked, interrupted and stop-pending attempts. Closed keeps previous decisions and evidence. Expand an attempt to see the latest reported progress, work history, file references and navigation back to the task and desk. The history tab holds the older provider reviews and rehearsals. The list follows local reports automatically. Refresh is also available for manual recovery.

Operations and Tasks show **100%** when an owner finishes a session or submits work. This describes the session only. Check the task stage for approval. A finished reviewer session shows **Passed**, **Changes requested** or **No decision** for that review round. Open, interrupted and cancelled sessions keep the last percentage reported. Expand the session to see the original estimates.

1. **Request stop** records your request in SQLite. The desktop cannot send a kill signal to this chat, Blender or Unreal. Tell the active conversation to stop as well. The session retains its last worker state and reservations.
2. For active work, check `context.stopRequestedAt` or `session.stopRequestedAt` before each next step. A pending request prevents further ordinary reports and submissions. When it is safe to stop, verify the actual work has ceased and record what remains.
3. Send `acknowledge-stop` with the normal change fields, fresh revision and the session's latest `lastEventId`. This closes only the attempt and frees its reservations. An unassigned task uses the original employee ID and a null revision. An interrupted conversation never automatically retries.
4. If the conversation cannot respond, check that all work has stopped before confirming **Release** in Operations. This option is available for stale, blocked, interrupted or stop-pending work. Release keeps the task stage, holds, evidence and approval unchanged. A new attempt is always explicit.

For a recoverable interruption with **no** pending stop, use the normal `reconcile` command above. The desktop never auto-resumes a worker.

## Manual handoff

Open an assigned task and review the brief before copying it. Studio shares selected relative path names in the brief. The clipboard action does not read the files or grant permission to act. Review previous provider attempts and simulations under Operations. They cannot dispatch work or animate an active desk.

[Phase 10](roadmap/10-ai-orchestration-redesign.md) · [Tasks](tasks.md) · [Activity](activity.md)

## Testing in isolation

Run `npm run test:chat` from the checkout to exercise the commands, upgrade, reservations, recovery and review against temporary libraries. The tests set their own profile directories for command processes. Use `npm run verify:chat` for the full [restart and scale checks](studio-verification.md). The read-only examples above use the real selected game.

## Local Settings

Settings shows the selected game's workspace health separately from the local Studio interface. Check the **last report** time and the open attempts. A disconnected game can retain its history. A planning game can receive design work before Unreal is linked. Counts can overlap if a blocked attempt becomes stale or has a pending stop. See Operations for the individual attempts. A healthy local check establishes neither a live conversation nor provider access.

Use the diagnostics button to inspect SQLite integrity, links between records and the selected workspace. No command, sign-in, repair, build or approval is issued. Use Team to configure employees and their skills. Older rehearsals and failed provider attempts remain in Operations history.

Panel sizes, visibility, reduced motion, the initial Operations filter and whether a focused task opens its work history are saved across restarts for this desktop library. Changing these defaults leaves existing work and approvals intact.

## Design

An active Codex conversation coordinates authorised work. Studio stores the selected game's assignments, reports and evidence. Opening Studio does not launch a worker. A session identifies an attempt, a task describes the assignment and a review records a decision. Missing reports cannot establish whether an external process is still working.

The first two batches cover the local command interface, work sessions, employee handoffs, task evidence and Operations. Batch 3 covers live synchronisation, Settings and end-to-end verification. Approval stays with the technical director. Game assets and game repositories remain separate.
