# Verifying chat-led work

[Phase 10](roadmap/10-ai-orchestration-redesign.md) · [Command reference](studio-communication.md)

Run the following from the AI Studio checkout. The automated checks use disposable profiles and games. They do not need an open project, a live Codex turn or Unreal.

| Command | What it verifies |
| --- | --- |
| `npm run test:chat` | Local commands, assignments, recovery, concurrent clients, update notifications, approval and Settings. |
| `npm run verify:chat` | Full checks, production build, Electron walkthroughs, task and activity scale, the three-launch design handoff and SQLite timings. |
| `npm run smoke:chat-restart` | Repeat the handoff against an existing production build. Run `npm run build` first when code has changed. |
| `npm run smoke:chat-scale` | Repeat the local database measurements without opening a window. |

## Three launches of the desktop

1. The fixture creates a temporary game called Timber. It assigns entrance design to Maya Chen, pins a professional skill, assigns Alex Morgan to review and links a second task to the design. An independent client starts the owner attempt and records an interruption.
2. On reopen, replaying the interruption returns the same receipt. The client reconciles that attempt, writes a small Markdown design, checks the parts, records evidence and submits. A separate reviewer attempt records a pass.
3. The next launch verifies the same eight reports, two finished attempts and design file. The task stays **Awaiting approval**. The dependent modelling task stays **Assigned** with an unmet prerequisite. Opening the views adds no work.

| View | What to check |
| --- | --- |
| Tasks | Checked items, delivery evidence, review findings and the approval gate. |
| Activity | Distinct owner and reviewer events with links to the feature and task. |
| Operations | Both attempts retain their original employee, event IDs and evidence. |
| Studio | Reported desk activity during work, idle desks afterwards, both queues showing the pending decision and the feed retaining the handoff. |

A separate migration replay starts with a version 23 library containing a failed provider attempt and a rehearsal. It verifies the original pinned skill despite a newer version, duplicate delivery and review receipts, project isolation and evidence after restart. Competing CLI processes can replay the same request. Of two distinct changes based on the same revision, only one can commit. A rejected client must reread the assignment.

## Scale measurements

The local planning game has 16 employees, eight departments, 50 features and 200 assigned tasks. The fixture inserts 999 closed attempts through the session and activity writers. A final open attempt uses the command layer. Together they have 10,000 reports. Then 500 sequential progress writes use the full command transaction, including assignment validation and receipts. Replaying the last request leaves 10,500 reports. The check also validates pagination, foreign keys, session history and the final state across reads.

Sample from a Windows development run, in milliseconds. Times vary with machine load. The database measurements exclude renderer work, process startup, external tools and provider latency.

| Operation | Mean | 95th percentile |
| --- | ---: | ---: |
| Progress command | 22.15 | 23.03 |
| Operations list | 12.18 | 13.87 |
| Session detail | 0.63 | 0.86 |
| Activity page | 1.25 | 1.66 |
| Employee signals | 28.57 | 31.60 |
| Task board | 3.43 | 4.67 |
| Settings status | 4.87 | 5.62 |
| Idle update check | 0.60 | 0.73 |

The reader reopened in 2.31 ms and returned the first Operations page in 15.67 ms. The full burst took 11.08 seconds. The median write took 15.29 ms and the slowest took 1.14 seconds. The full-suite repeat took 6.95 seconds for the same 500 commits, with an 11.40 ms median and a 782.86 ms maximum. Allow for machine load when comparing runs. The one-second desktop target measures how quickly a committed change becomes visible. The seven [live handoff checks](roadmap/10.7-studio.md) passed that target. A separate activity test measured 75.69 ms for a single file report and 133.83 ms for one batch of 500, from appending the file to confirming the updated desk pixels. That test uses one file append for the batch.

## Handoff to Phase 11

[Usage](roadmap/11-usage.md) can link observations to project, task, session and employee IDs. Keep the original source and timestamp. A retry using the same request ID contributes one event. A rehearsal, an employee animation, an estimate or a report count cannot prove token consumption. Treat missing provider usage, charges and plan balances as unknown.

This is an offline replay with scripted reports. No real game trial, original game asset production, live provider run or Unreal playtest is included. The technical director decides on an actual delivery in Tasks and separately decides when to playtest. Obtain separate authorisation before a real trial.
