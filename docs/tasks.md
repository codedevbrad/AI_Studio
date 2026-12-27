# Tasks and assignments

[Dev Roadmap](roadmap/07-tasks.md) · [Game Build](game-build.md) · [Employees](core-team.md)

## Batch 1 scope

Use Game Build → Features and open a feature, including an independent feature. The feature owns each task. Its current milestone follows the feature and past events retain their original context. Categories describe the work independently of the employee’s department. A new game starts with no tasks.

1. **Storage** — Keep SQLite authoritative for project task numbers, version checks, task details, ordered checklists and history. Back up the library before upgrading. Losing a registration removes its task records without touching the game folder.
2. **Task editor** — Save a backlog item with a title. Add a brief, priority, category, optional calendar date, effort and token estimates, ordered subtasks and testable acceptance criteria. Unknown estimates stay blank. Manual checklist ticks record progress without completing or approving anything.
3. **Assignments** — Choose one active project member as owner and a different reviewer. Suggest a suitable lead. Show skill matches, capacity warnings and the selected game’s instructions. Keep direct, core and specialist skills separate from task instructions. Reassignment preserves earlier attribution. Return work to planning before removing its owner or reviewer.

All writes must validate the selected game, current data and feature scope in the main process. Save the change and its history together. Capture who changed what, when and why. Protect approved milestones and preserve existing feature IDs. Never infer observed activity, professional qualifications, token spend or playtest results from a planning record.

## Batch 2 plan

- **07.4** — Backlog → Planning → Assigned → In progress → Internal review → Awaiting approval → Completed. Blocked and waiting conditions retain the underlying state. Require a reason for rejections, revisions, cancellations and reopening. Reject dependency cycles and keep blocked work out of the runnable queue.
- **07.5** — Add the Tasks sidebar page, overview, Kanban and list. Preserve order across restarts and apply the same rules to drag-and-drop, keyboard controls and programmatic requests.
- **07.6** — Connect employee queues, review workload and occupied desks. Keep manual plans distinct from observed activity and protect details of other games.

## Batch 3 plan

- **07.7** — Calculate progress separately for tasks, features and milestones. Preserve independent work and require explicit feature and milestone decisions.
- **07.8** — Centralise delivery evidence and review feedback. Support review policies for routine, significant and critical changes. Preview proposed Codex task breakdowns and save only accepted changes. Keep personal sign-off under desktop control.
- **07.9** — Verify the full lifecycle, larger projects, restart and migration recovery. Publish repeatable checks before Phase 8 activity and Phase 9 execution.

## Verification

Use disposable profiles and game folders. Run `npm run check` and `npm run smoke` for desktop changes. Each [subphase brief](roadmap/README.md) records its own acceptance evidence.
