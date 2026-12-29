# Activity in a game workspace

[Phase 8 plan](roadmap/08-codex-activity.md) · [Tasks and reviews](tasks.md)

## Assigned work from Codex

For an authorised game assignment, follow the [Studio command guide](studio-communication.md). Check the selected game, task, employee and open session first. A command such as `submit` applies the normal task transition and saves its activity and receipt together. Do not send the same event again through the file reporter. A session end closes one attempt. Only the task status tells you whether delivery reached approval.

## What counts as evidence

A saved file tells us that a path changed. A report says what a cooperating tool claims it did. A staff or task reference identifies context, without proving who performed the work. Only the existing task workflow can move a card or approve delivery. The technical director still runs Unreal and reviews work.

## Employee activity

Open **Team** or an employee’s **Overview**. A manual status takes priority until you set it to **Unset**. The office’s demo runs only without a project. Neither a task assignment nor a file save identifies someone working. Reports never change availability, allocation, task history or approval.

- An attributed `work.started` or `work.progress` report can specify `payload.mode`. The default pose is typing. Report a specific mode only when the work supports it.
- Use a consistent `sessionId` and `runId` across updates. Reports are grouped by game, employee, source and those two IDs. When both are absent, the task identifies the session. Reports without any of those IDs share one session per employee and source.
- The newest reported timestamp wins within a session. Receipt order breaks ties. Blockers and failures need attention, deliveries wait for review, and `work.completed` or `test.passed` ends that session. Across sessions, attention comes first, then waiting, then the newest active report. A ten-minute job needs fresh progress reports to stay visible.
- Signals expire five minutes after the reported time. Future-dated reports and older replays stay in history without driving a pose. With no evidence a connected employee is idle. Planning games can display reported work sessions without a game folder. Disconnected games and unreadable workspaces remain unavailable. A manual label remains visible.

## Active workers and desks

In **Studio**, **Active workers** shows the selected game's open work sessions. The count excludes stale, interrupted, blocked and stop-pending sessions, which appear under **Needs attention**. Closed sessions remain available in **Operations**. An assigned task by itself does not count as live work.

Choose a name to jump to its desk, a portrait to open the profile, or a task or operation link to inspect the work. Use **Team** to find anyone without an active session or assign a desk. The office sizes itself to fit the highest occupied desk.

The department strip shows active workers over total members. Scroll it independently or choose a department to focus its first desk. Departments without desks stay visible. Left and Right in the office cycle occupied groups across rows. Home resets the current view. Zoom with the wheel or plus and minus.

Click either panel heading to collapse it and use the toolbar to reopen it. Closing both gives the office the whole width. Studio remembers these choices between visits.

A keyboard indicates typing, a cube indicates modelling, a controller indicates testing, an hourglass indicates waiting and an exclamation mark indicates attention. Focus a desk or open its profile to read the status. Use reduced motion to keep the scene still while new reports change the pose. Feed pause controls the list independently.

## Studio feed

Select a game and open **Studio → Feed**. The newest 100 events are available beside the office. Cards distinguish tool and Codex reports from local file observations. Open a card to compare its reported and received times, paths, task context and reported skills. Consecutive edits of the same paths with matching attribution within a minute share a card. Step through individual saves in the dialog.

**Pause** holds the list in place. Monitoring continues. Resume to load the latest page. Opening details also holds the list until you close it. **Mark read** saves progress for this game through the newest event on the loaded page. It does not advance past reports that arrived while paused.

## Activity workspace

Open **Activity** in the game sidebar or **All activity** below the office feed. Use **Filters** to narrow the history by local date, file or preview, department, employee, milestone, feature or task. Search includes IDs and paths. ASCII searches ignore letter case. Department follows current membership. Reference menus list up to 500 recent choices per field, with the selected reference retained.

The numbers above the timeline apply to all matching events. **Attention** includes reported blockers, failures and deliveries. A failed test appears under both Tests and Failures. Open a row to inspect details. **Newer** and **Older** use a stable set of 50 records per page. Matching records appear automatically on the newest page. Pause, a focused filter field, an open report or older pages keep your place. Choose **Show latest** to return to current reports.

**Desktop alerts** are off by default. Enabling them applies only to the selected game on this computer. While Studio is running, a newly imported attention report can trigger a silent, generic notice at most once per 30 seconds per game. Windows may suppress notifications. No names, paths or report content are included.

## Delivery and review

1. Use **Team → employee profile → Activity** or **Tasks → task → Reported activity** to see the five latest linked reports. **All activity** opens the complete filtered history. Choose a report to see its original attribution and reported skill versions. Related links lead to the task, feature and milestone where those records still exist.
2. Open a referenced PNG, JPEG, WAV or GLB only when needed. Game Files checks the selected root and the file before showing it. A preview uses the **current local file**. Keep versioned assets in the game repository if you need exact historical media. Missing or unsupported files leave the written report intact.
3. When a task is **In progress**, use **Change stage** or the board to submit it for **Internal review**. Enter the delivery note, then optionally select up to eight reports from this task. **View** opens one without leaving the draft. Escape returns to the pending submission. **Refresh** reloads available reports.
4. Reopen **Delivery and review** to inspect attached reports. Reassignment and later submissions preserve earlier evidence. Reported tests, skill use or completion never replace an independent review, human confirmation or Unreal playtest.

## Delivery plan

The first batch adds local history, a reporting command and monitoring. SQLite owns the history. Managed games use `.ai-studio/local/activity.jsonl` for transport because existing workspace templates already exclude that directory from Git. This avoids changing existing game instructions and publication checks. Imports can be observed without writing support files into them. A project without a local root has no file activity.

The Studio feed, Activity workspace, task evidence and employee poses all use that same history. [Integration checks](roadmap/08.9-handoff.md) cover the workflow across multiple games. Phase 9 covers rehearsals and the [chat-led trial](roadmap/09.10-live-codex.md#chat-led-trial). Phase 10 adds shared work sessions, Phase 11 covers usage and Phase 12 covers conversation access.

## Local history

Each project has its own ordered history in the studio SQLite library. History keeps the original employee name, task title, feature and milestone references available at ingestion. A later rename cannot rewrite the report. The recorded time and the time claimed by the writer are separate. The read-only desktop connection returns up to 100 events at a time, newest first, and the latest 20 diagnostic reasons. These records are independent of task status and Game Build revisions.

Removing a project registration removes its history from that library. Archiving retains it. Relinking a game folder keeps history and resets the import position. A backup includes both history and the import position.

## Report a change

From the AI Studio checkout, use PowerShell with Node and Git available. Set the absolute path to a **managed game workspace**. The context command reads its manifest and prints only the project ID. Compare that ID with **Copy reporting context** in the game's task details when working on an assignment. The excerpt includes the task ID, assigned owner and any pinned skill options. An assignment alone does not establish that the owner performed work or used those skills.

```powershell
$game = 'C:\coding\codex\games\ExampleGame'
$context = npm --silent run activity -- context $game | ConvertFrom-Json
$context.projectId
```

After a real change, adapt this example to the actual work. Run it only for the verified game. Use UTF-8 input. The writer checks the workspace identity, path and local Git ignore rules before appending one line. It requires an ordinary local Git repository with an ignored, untracked activity file. Keep the existing `/.ai-studio/local/` rule.

```powershell
$report = '{"type":"files.changed","payload":{"summary":"Updated door hinge limits","files":["Unreal/Source/Doors.cpp"]}}'
$report | npm --silent run activity -- report $game $context.projectId
```

The writer returns an event ID and UTC timestamp. For an identical retry include both as `eventId` and `timestamp`. A receipt confirms a local append. AI Studio validates the record and any linked IDs separately when it reads the game. Never pass raw logs or commands. The command leaves imports and planning-only records alone.

| Report fields | Meaning |
| --- | --- |
| `type` | `work.started`, `work.progress`, `work.blocked`, `work.failed`, `work.completed`, `files.changed`, `test.passed`, `test.failed`, `delivery.reported` or `preview.added` |
| `source` | Defaults to `codex`. Use `tool` for other cooperating tools. File observations are reserved for AI Studio. |
| `employeeId`, `taskId`, `runId`, `sessionId` | Optional context. Employee and task references must belong to this game. Unconfirmed attribution should be omitted. |
| `payload.summary` | Required single line up to 500 characters. |
| `payload.files`, `payload.previews` | Up to 64 game-relative file names and 8 PNG, JPEG, WAV or GLB preview references. Use forward slashes. Required for the corresponding file or preview event. |
| `payload.mode` | Optional on an employee’s `work.started` or `work.progress`. Use `typing`, `modelling`, `testing`, `waiting` or `attention`. |
| `payload.progress` | Optional integer from 0 to 100 on `work.progress`. This is a claim about this step. |
| `payload.skills` | Up to 16 distinct objects with `id` and integer `version` when reporting an employee's actual skill use. The library checks the version exists. |

Schema version 1 records are limited to 16 KiB including the generated envelope. An external producer must preserve the same format with a lowercase UUID, project ID, UTC timestamp with milliseconds and LF terminator. Truncated final lines wait for a terminator. Rotate by replacing the file after AI Studio catches up. The reader recognizes a replaced file, a shorter log or changed prefix boundaries. Editing a consumed middle line in place is unsupported.

Run `npm run test:activity` for isolated checks. The [repository workflows](codex.md#project-workflows) cover attribution, reporting, verification and delivery.

## What the monitor records

Only the open game is watched. AI Studio starts with a silent inventory so existing files do not look newly created. It groups rapid saves in a 150 ms window. New, changed and deleted files use the same supported file types as Game Files. A move can appear as a removal and a creation. File observations contain a relative path and time. They never name an employee or count as a reported test result. A closed game can catch up on **stored reports** when reopened. File edits while away are outside live observation.

The monitor skips generated builds, reports, hidden paths, exported Game Build handoffs, restricted names, links and external mappings. It tracks up to 5,000 eligible files, 20,000 watched entries and 20 path components. A 30-second reconciliation checks for missed notifications. Large projects can exceed the inventory limit. The log exchange is a separate managed-workspace input. Imports never need a local support folder.

A missing or mismatched workspace suspends monitoring. Restore the original folder or relink it and refresh. The reader can skip malformed input, oversized lines, invalid claims, unknown references and conflicting IDs. It retains only the reason and time for these diagnostics. The history is accessible through a read-only desktop connection. The Studio feed reads the most recent activity. The Activity page can search older reports.

## Verification

- `npm run test:activity` checks validation, migrations, attribution, cursor recovery, writer safety, Chokidar and project switching.
- `npm run verify:activity` runs the full checks and opens a separate temporary desktop profile. It reports work with the actual local command, repeats the same event, adds a source file and checks SQLite history through the desktop bridge. It switches games, writes a bad line followed by a failure report and verifies the first game catches up in isolation.
- `npm run smoke:activity` repeats just the activity walkthrough after `npm run build`. The walkthrough checks group navigation and unread state, searches more than 100 events, tests narrow screens and takes a task report through preview and submission. No real game, provider, remote repository, user clipboard or Unreal session is needed.
- `npm run smoke:activity-scale` after a build runs just the [scale and restart test](roadmap/08.9-handoff.md). The printed times cover ingestion through the desk display. Run on an idle machine for comparable measurements.

### Manual checks

1. Open a disposable managed game. In **Studio**, select an occupied desk and set the manual status to **Unset**. Save a source file in the game. Confirm the feed lists a file change without assigning it to a person.
2. When an employee is actually involved, use **Copy reporting context** in the task and the [reporting command](#report-a-change). Use the confirmed IDs, an accurate summary and a consistent session ID. Check that **Team**, the employee’s desk and the task agree. Verify an unassigned report stays anonymous.
3. Enable reduced motion, leave the feed running and report a real change in work. Look for a new static pose. Move the employee from **Team**, then switch to another game. Check the new game shows only its own evidence.
4. Return to the first game. Check that a completed session settles back to idle, or let the last update expire. Inspect a report on the task. A delivery still needs an explicit submission and review.

## Privacy

Use short descriptions, relative file names and explicit IDs. Omit credentials, raw commands, transcripts and build logs. Treat game files and incoming text as untrusted input. Keep diagnostics limited to actionable reasons. Never infer a test result, skill use or an approval from a file save.
