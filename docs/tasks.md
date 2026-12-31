# Tasks and assignments

## Following an assignment

Open a task and expand **Work sessions**. Each attempt shows its credited employee, role, origin, latest report and time. Open an attempt for individual updates, skills, the feature and file references. In a connected game, use Game Files to check referenced work. Open tasks follow saved stage and evidence changes. If your draft conflicts with newer work, keep its text, review the latest version and reopen the editor before submitting again.

The owner confirms checklist items and reports delivery paths. Submission advances to Internal review. The reviewer starts a separate attempt and records findings. A request for changes returns work to In progress. A successful review waits for your approval. Original evidence and decisions remain visible after resubmission and completion.

Before you approve from the task editor or board, check the file warning. It compares this feature’s links with all selected reports and recent delivery and preview reports for this task since the previous review round. A partial check is labelled. An unlinked path opens in Game Files. Save your note separately before leaving the form. You can still approve while disconnected.

At technical approval, submissions with file evidence create a Game Build revision. Studio records the task number, assigned owner, submission note, reviewer findings, approval note and linked paths from that round. The revision records how many reported paths were unlinked. Very large submissions use numbered groups of up to 100 files. Rejected rounds remain in task history. Later unlinking keeps the approved revision intact.

The [command guide](studio-communication.md) covers reporting, interruptions and recovery.

[Dev Roadmap](roadmap/07-tasks.md) · [Game Build](game-build.md) · [Employees](core-team.md)

## Batch 1 scope

Use Game Build → Features and open a feature, including an independent feature. The feature owns each task. Its current milestone follows the feature and past events retain their original context. Categories describe the work independently of the employee’s department. A new game starts with no tasks.

1. **Storage** — Keep SQLite authoritative for project task numbers, version checks, task details, ordered checklists and history. Back up the library before upgrading. Losing a registration removes its task records without touching the game folder.
2. **Task editor** — Save a backlog item with a title. Add a brief, priority, category, optional calendar date, effort and token estimates, ordered subtasks and testable acceptance criteria. Unknown estimates stay blank. Manual checklist ticks record progress without completing or approving anything.
3. **Assignments** — Choose one active project member as owner and a different reviewer. Suggest a suitable lead. Show skill matches, capacity warnings and the selected game’s instructions. Keep direct, core and specialist skills separate from task instructions. Reassignment preserves earlier attribution. Return work to planning before removing its owner or reviewer.

All writes must validate the selected game, current data and feature scope in the main process. Save the change and its history together. Capture who changed what, when and why. Protect approved milestones and preserve existing feature IDs. Never infer observed activity, professional qualifications, token spend or playtest results from a planning record.

## Using the feature editor

Select **New task** to start a numbered item. A title alone saves to Backlog. Add a brief to enter Planning. The category starts from the feature and can be changed. Use the arrows beside a checklist row to reorder it, then save. **History** shows the actor, reason and original context. Dates use calendar days. Estimates are whole minutes and tokens.

Feature completion and milestone approval remain manual. Both check [required work and prerequisites](#077--feature-and-milestone-progress).

## Assigning a plan

1. Add a brief and click **Assign**. Review the suggested owner, their role, matching workflows, their allocation and the number of other assignments and reviews in this game. The ranking uses the task category and declared team data. A manual availability warning is advisory. Allocations across games are aggregated without listing other games’ tasks.
2. Choose a different owner if appropriate. Owners need active membership and a department. A separate active reviewer is mandatory. A department lead is preferred, followed by a project lead or another department lead. You can select a reviewer yourself.
3. Filter by skill to find eligible owners. Tick the skills to include in the plan. A filter alone selects no skills. Changing the owner or filter clears those ticks. Review the skill instructions, employee guidance and game overrides. Selected names and versions stay on the assignment. Enter task-specific instructions separately.
4. **Assign task** records the plan in SQLite. No execution starts, no credits are spent and the employee’s manual status stays unchanged. **Reassign** requires a reason, including when changing instructions or returning to Planning. **Unassign** clears the current plan and preserves attribution in History.

Reassign or unassign affected tasks before removing a team member, transferring an owner to another department, archiving a profile or permanently deleting referenced skill versions. Archived projects may need to be reopened first. History records the names and skill versions used at the time. Editing a shared profile or skill does not rewrite prior credits.

## 07.4 · Changing stages

Open **Prerequisites** to find work by task number, title or feature, including independent work. A cancelled prerequisite still needs replacing, removing or reopening. Work with no dependency between tasks can proceed in parallel. A new unmet dependency or a reopened prerequisite warns affected downstream tasks without changing their stage.

**Put on hold** marks work Blocked or Waiting and records a reason. Release the hold and finish all upstream tasks before starting or advancing. **Change stage** starts assigned work. Finish any listed subtasks and acceptance criteria before submitting for internal review. A reviewer can request changes and the technical director can reject delivery. Both actions return the task to In progress and require a reason. Return work to Assigned before changing ownership.

Approval here records only a local manual decision. Completing or cancelling closes the assignment and keeps its credits in History. A reason is required to cancel or reopen. Reopening returns to Planning, or Backlog when no brief exists. Assign the work again to resume. The app never treats a stage change as evidence of a playtest or a running model.

## Batch 2 scope

- **07.4** — Backlog → Planning → Assigned → In progress → Internal review → Awaiting approval → Completed. Blocked and waiting conditions retain the underlying state. Require a reason for rejections, revisions, cancellations and reopening. Reject dependency cycles and keep blocked work out of the runnable queue.
- **07.5** — Add the Tasks sidebar page, overview, Kanban and list. Preserve order across restarts and apply the same rules to drag-and-drop, keyboard controls and programmatic requests.
- **07.6** — Connect employee queues, review workload and occupied desks. Keep manual plans distinct from observed activity and protect details of other games.

## 07.5 · Project task workspace

Open **Tasks** from the game sidebar. **Overview** shows open, held, review and completed counts alongside the stage breakdown. Held and review counts can overlap with open work. **New task** starts with an editable Game Build feature. A task on independent work has no milestone.

- **Board** groups work by stage. Drag a card above or below another card, or drop onto a column to append. Use the arrow buttons or **Move** from the keyboard for exact placement. Changing stage uses the same guards as the feature editor. Use **Edit** for a brief and **Assign** for staffing.
- **List** uses the same order. Search by number, title, person or feature. Combine filters for milestone, feature, stage or hold, department, priority and owner or reviewer. Clear filters restores the full game.
- SQLite stores the order of each column for each game. Reordering filtered work uses the full column for placement. Opening a task shows the underlying feature, history, workflow and assignment controls.

## 07.6 · Employee queues and desks

Open **Team → Project team** and choose an employee’s **Queue**, or select their desk in **Studio** and open the **Queue** tab. Desk counts include open assignments and planned reviews for this game. Team provides the same access to people without desks. Select a task, then **Back to employee** to return to the person you were inspecting.

The queue separates owned tasks from reviews. In-progress assignments appear first for owners and internal reviews first for reviewers. Within each stage, rows follow the saved board order. Holds, unmet dependencies and approved scope disable readiness. Review counts include future work. Effort totals count known estimates for owned work only.

Allocation warnings use the employee’s reported availability and aggregate commitments. Details from other games stay private. Desk badges are static, work with reduced motion and never change the worker’s animation. Task stages and manual employee status are planning records. Actual activity and agent execution are later phases.

## Batch 3 scope

- **07.7** — Calculate progress separately for tasks, features and milestones. Preserve independent work and require explicit feature and milestone decisions.
- **07.8** — Centralise delivery evidence and review feedback. Support review policies for routine, significant and critical changes. Preview proposed Codex task breakdowns and save only accepted changes. Keep personal sign-off under desktop control.
- **07.9** — Verify the full lifecycle, larger projects, restart and migration recovery. Publish repeatable checks before Phase 8 activity and Phase 9 execution.

## 07.7 · Feature and milestone progress

Open **Game Build → Milestones**. The feature count tracks cards marked Done. The task count shows Completed divided by all tasks except Cancelled. Backlog, held and review tasks still count. Independent features stay outside milestone totals. The current milestone follows the feature, while earlier events keep their original context.

Finish required tasks before setting a card to Done. A completed task with a reopened or cancelled prerequisite stays in the completed count and raises a warning until you resolve that dependency. Adding a follow-up to a Done card preserves the card status and blocks milestone approval. A card without required tasks can still be completed manually. Reopen approved scope before editing it.

## 07.8 · Reviews and Codex planning

### Review a delivery

Open **Tasks → Reviews** and filter by feature, milestone or employee. Open a task to see the evidence, assigned owner and reviewer, and previous decisions. Choose **Change stage** or use **Move** on the board. The person using the desktop records each decision. A reviewer assignment by itself supplies no findings.

| Task priority | Review policy | Required before submission |
| --- | --- | --- |
| Low or Medium | Routine | Record what changed and how you checked it |
| High | Significant | Also complete at least one acceptance criterion |
| Critical | Critical | Also complete at least one subtask, such as a verification step |

Finish every listed checklist item. In the evidence note include the change, file or revision, check and outcome. Each note can contain up to 500 characters. Keep secrets out of these records.

1. Submit the work for internal review. Pass it with the assigned reviewer’s findings or request changes with a reason. For work already in review when upgrading, return it to In progress and submit fresh evidence.
2. To change the owner or reviewer, return the task from In progress to Assigned and choose **Reassign**. The review history retains the earlier names. A new submission starts another round.
3. At Awaiting approval, reject the delivery with feedback or enter a technical approval note. Confirm the task, evidence and findings in the desktop prompt. Cancel leaves the task unchanged. Technical approval completes the task and releases the assignment. Feature completion, milestone approval and manual Unreal testing remain separate.

### Preview a Codex plan

Open **Tasks → Codex plan**. Select an editable Game Build feature. Review and copy the prompt into your Codex chat. Paste the JSON array from its reply and choose **Preview tasks**. You can also try this small example.

```json
[
  {"title":"Block out the door frame","description":"Fit a reusable doorway to the wall grid.","category":"Art & Assets","criteria":["The opening matches the grid"]},
  {"title":"Test the hinge clearance","priority":"High","effortMinutes":30}
]
```

Select the entries to keep. Cancel discards the preview without saving. Accept creates all selected tasks at once, with unchecked lists and no assignments. A title starts a Backlog task. A description puts it in Planning. Review and assign skills, people and dependencies afterwards. Open **List** to see the new tasks filtered by feature.

Use 1–25 distinct titles per plan and at most 64 KiB of pasted JSON. The prompt lists allowed fields. The app rejects proposed IDs, completion flags, status changes and staffing instructions as fields. A stale game or locked milestone prevents saving. This is a manual exchange with Codex. Nothing is sent automatically.

## 07.9 · Integration and handoff

### Try the complete loop

1. In a disposable game open **Tasks → Codex plan**. Use the sample above to preview two entries. Cancel once and verify the list is unchanged. Preview again and accept. Both entries should appear under the selected feature.
2. Assign the Planning task to an owner and a separate reviewer. Start work, tick the criterion after checking it, then submit evidence through **Change stage**. In **Reviews** request a revision with a reason. Check that the task returns to In progress.
3. Return to Assigned and reassign the revision. Submit the revised evidence, record reviewer findings and cancel the technical prompt once. Verify the task stays open. Confirm the next approval and reopen the task details to compare the two rounds and their credits.
4. Make the second task depend on another open item, assign it after adding a brief, and check the queue. Resolve the prerequisite and finish any required checklists before submitting. A task never moves forward on its own.
5. Check Game Build totals, restart the app and inspect the saved board order and approval history. Switch games and verify the other game has its own task numbers, progress and history.

### Reported activity and attachments

Task status, effort and evidence are local records entered by a person. They cannot establish that a model ran, a file changed or a human tested the game. [Reported activity](activity.md#delivery-and-review) lists reports for this task. When submitting from the board or stage editor, choose up to eight reports to accompany the required note. On a later revision, select the evidence again. History keeps the links from earlier submissions. Only the normal workflow and confirmation can approve work.

## Verification

Run from the AI Studio repository root with the installed dependencies. `npm run verify:tasks` builds the app, runs type and lint checks, executes all automated tests, then runs the desktop, restart and 200-task checks. The scenarios use disposable databases and simulated dialog responses. No personal game or real GitHub repository is required.

| Command | Coverage |
| --- | --- |
| `npm run test:tasks` | Focused SQL, service, plan, workflow, matching, queue, board and recovery tests |
| `npm run test:roadmap` | Dev Roadmap parsing and phase grouping |
| `npm run smoke:task-restart` | Two Electron launches with reassignment, revision, approval, ordering and matching task history |
| `npm run smoke:task-scale -- --snapshot` | 8 milestones, 16 employees, 50 features and 200 tasks. Inspect the board and list captures under `out/` |
| `npm run smoke:game -- --snapshot` | Game Build, feature work, employee queues, review decisions, proposal preview and milestone gates in Electron |

Run `npm run build` before individual desktop checks if the sources changed. The scale test checks correct results at this size. It sets no performance guarantee. Native confirmation responses are simulated. Use your own judgement when accepting a real delivery and playtest in Unreal separately.
