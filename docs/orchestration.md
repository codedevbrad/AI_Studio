# Agent orchestration

**Historical Phase 9 guide.** Phase 10.1 retired the execution controls, account diagnostics and provider trial scripts described here. Use [Studio communication](studio-communication.md) for current behaviour. The historical commands and UI below apply only on `phase-nine`.

[Phase 9](roadmap/09-agent-orchestration.md) · [Employees](core-team.md) · [Skills](skills-library.md) · [Tasks](tasks.md) · [Activity](activity.md)

## Scope and authority

The technical director approves scope, provider use, spending, delivery and playtests. The creative director proposes work. Project and department leads coordinate handoffs. A named employee is an identity with reusable instructions. A task records a plan with an owner and a separate reviewer. A run records one authorised attempt. An employee, assignment, copied prompt, file observation or activity report cannot authorise a run.

## Batch 1 · Preparation

1. Check the local provider only when requested. Start disabled and keep manual handoff available without an AI connection. Record what the connection check can establish. A successful probe cannot authorise a model turn.
2. Configure the employee through Skills & agent. Reuse their preferences across games. Game-specific instructions and task-specific constraints remain local to their original scope. Model, reasoning, tool and time requests require capability checks before dispatch.
3. Prepare a brief from the selected game and assignment. Include the owner, reviewer, feature and optional milestone, acceptance checks, pinned skill versions, explicit overrides and relevant file references. Review before manually sharing. Missing evidence or estimates stay unknown.

### Settings → Agent handoff

Disabled is the initial mode. Choose Manual handoff to allow reviewed copying without a provider. Check connection explicitly to inspect the Windows Codex desktop installation. AI Studio accepts the packaged executable in its WindowsApps installation on C, discovered from the process path or a readable install directory. Other installs and inaccessible folders can report unavailable. Sign in separately through Codex. The check uses a ten-second protocol timeout. Cancel check stops this diagnostic only.

A successful check shows the sign-in type and up to 20 visible model identifiers from supported families. Custom variants can be omitted. Codex can then be saved as a preference. Only the preference survives restart. Recheck before relying on that listing. No check starts a task, verifies subscription coverage or grants permission to run.

### Team → Employee → Skills & agent → Runtime preferences

Choose an active member of the selected game. Preferences follow that employee across the studio. Inherit follows Settings. Disabled at either level prevents handoff. Manual at either level limits work to reviewed copying. Codex enables the guarded text review described below. Automatic dispatch remains disabled.

A blank model uses the first supported model from the latest connection check for a live review. Request a supported model ID, reasoning effort, 1–120 minutes, tools, read-only or isolated staging, and approval before each run or action. None of these preferences grant access. Reset defaults restores the read-only, 20-minute profile. Reload saved values after a conflicting edit.

### Tasks → Assigned task → Execution brief

1. Open an Assigned or In progress task. Expand Execution brief in its details. You can also reach the same panel from the feature. The game overview, milestone or independent feature, assignment, reviewer, acceptance criteria and exact pinned skill instructions come from the selected library. Game overrides apply to that employee only.
2. Select any relevant file names already linked to the feature. Enter proposed outputs as game-relative paths, one per line. Use forward slashes. Each list accepts up to 32 paths. Contents and existence are never checked here. A planning record can supply a brief without a workspace.
3. Refresh after editing scope. Review the exact text, including tool requests and any unverified capabilities. Disabled mode, holds, unmet dependencies, locked milestones, invalid references or missing skill versions prevent copying. Missing requested tools and unknown estimates are visible for manual review.
4. Choose Copy brief to recheck the context and copy only the displayed text. If a revision changes, refresh and review again. These selections are temporary. Copying has no effect on assignments, progress, permission to run, costs or approval. Share the brief only with an intended recipient.

Instructions are quoted reference material. The preview excludes supporting script bodies and rejects unsafe fields and briefs exceeding 64 KiB. Review for sensitive details yourself before sharing.

## Batch 2 · Controlled execution

Keep a distinct run ID, external session and turn IDs, approval scope, instruction snapshot, cancellation state and terminal result. Reserve resources before dispatch. A scheduler can admit one approved assignment, a batch or an approved dependency graph. Default to one execution per employee and two studio-wide until measured limits are known. Approve additions separately. Preserve independent game repositories, use isolated staging for writes and serialise shared assets. Fail closed if the required restrictions cannot be enforced.

### Operations → Rehearsals

Choose Manual handoff in Settings. Expand an assigned task’s execution brief, refresh it and choose **Propose rehearsal**. Build a batch by adding each task separately. In Operations, select up to 16 proposals for review. Approve only the listed scope. A new assignment or revised brief needs fresh approval. The department lead coordinates the handoff, followed by the project lead or the assigned reviewer if a lead is unavailable.

Approval, resuming the queue or advancing a rehearsal schedules eligible work. The default is two slots across games and one per employee. Pausing blocks new starts for this game. An existing run holds its slot until the adapter confirms stop. Advance moves the test adapter one step, including a wait for per-action review. Returning to a different game reveals only the number of slots occupied elsewhere. A simulation never submits a real delivery.

### Workspace and tool control

A rehearsal with no paths needs no workspace. To include files, open a linked game and select inputs already linked to the feature. Set the employee’s workspace to Isolated staging before proposing outputs. Approval covers only the listed relative paths. Studio verifies the managed project manifest or imported Unreal descriptor, then stages approved inputs under `run-workspaces/<run-id>` beside the studio database. The original game stays untouched. An existing output is fingerprinted and copied only if it is also an input.

Studio rejects invalid aliases, links, unsafe paths, unsupported file types and undeclared outputs. Text is limited to 1 MiB, assets to 32 MiB and each tree to 128 MiB. A run holds file, Unreal package and requested tool reservations through a pending stop. A conflicting run waits. Studio checks for edits to the original files before completing. A conflict fails the rehearsal. The staging folder is retained for inspection and excluded from SQLite backups.

Requested tools are reservations only. There is no executable, Git publish, Unreal launch or automatic application of outputs. A future external plan must first be reviewed as task data. Pin the employee, reviewer, instructions, file list and tool requirements, then compare them on the main side before a separate execution approval. A changed plan requires a fresh proposal. Any future adapter must enforce its own isolation before it can start.

## Batch 3 · Monitoring and review

In Operations, choose Follow to find the owner. An unseated employee can still be followed. Open the linked rehearsal in the studio feed, the employee’s Runs tab or task details. These views list active and recent simulations for the selected game. Pausing the feed freezes that panel only. An overdue desk, a stop request or an unknown state still needs confirmation. Reports, availability and animation never prove success.

### Interrupted or incomplete runs

On restart, Studio marks a running, waiting or stop-pending simulation as interrupted. Queued work keeps its approval. Nothing starts on launch. Select the original game and choose **Reconcile** in Operations. Studio checks the test session, file and tool reservations and staging manifest. It keeps the slot held if ownership is uncertain or the workspace cannot be inspected. Restore access to the original game and staging area before retrying. Studio blocks archiving or removing the game while a session holds a slot. File and tool claims from the approved scope continue to block conflicts even when a reservation record is missing. A reconciled interruption ends as failed and retains any verified partial files. A confirmed stop, timeout, missing output or external edit cannot produce a successful delivery.

Open a rehearsal to see staged paths, conflicts, observed checks and remaining checks. To retry, return to the task, refresh the brief, propose a new rehearsal and approve it. The previous attempt remains linked. Each attempt has its own staging directory. Studio never copies staged output into the game.

### Task submission

Submit a task for internal review with actual delivery evidence. Optionally attach one finished rehearsal with a matching game, task, owner and reviewer. It remains labelled as a simulation. Requested changes preserve previous submissions. The reviewer must record findings before the technical director can approve the task. Feature completion, milestone sign-off and manual Unreal testing remain separate.

## Local integration and provider readiness

Run `npm run verify:orchestration` from the repository root. It builds the desktop app, runs the test suite and walks through Operations, restart recovery, task and activity scenarios and both scale tests. All scenarios use disposable libraries. Repeat the SQLite load test with `npm run test:orchestration` or run the rendered desk benchmark after a build with `npm run smoke:activity-scale`.

The default studio limit is two in-process simulations, one per employee. Sixteen concurrent reservations are exercised only by the test harness. A queue can have up to 200 open attempts per game. The timeline and Operations show open work plus up to 100 recent closed runs. A direct link to an older attempt loads that record for the selected game. Pausing dispatch leaves active attempts running. Stop requests keep their reservations until acknowledged. See [interruption and recovery](#interrupted-or-incomplete-runs).

### Provider readiness

| Capability | Verified locally | Still unverified |
| --- | --- | --- |
| Provider access | Unavailable, cancelled, failed and simulated sign-in responses leave dispatch off | Real access, subscription coverage, model execution and billing |
| Work and recovery | Local scheduling, waiting, timeout, stop acknowledgement, retained staging, reconciliation and separate review | Provider cancellation, remote session identity after restart and provider concurrency |
| Tools | Approved file lists, staging checks and exclusive resource reservations | Blender execution and exports, Unreal import, collision and manual level playtest |

### Offline Codex compatibility check

Run `npm run test:codex-offline` on Windows with the Codex desktop app installed. It starts the installed App Server with an empty temporary profile, a synthetic request and a local response server. It checks that the thread has no tools or workspace roots and that the server acknowledges and completes exactly one turn. It does not use the Studio database, game files or an account. Use `npm run smoke:live-fixture` after a build for the separate Electron walkthrough.

### Live review workflow

1. Use a disposable project with a single assigned review task. Choose an owner and a different reviewer. In Settings → Agent handoff, explicitly check the ChatGPT connection and select Codex. A connection check expires after ten minutes. An API key is ineligible.
2. Set the employee to Inherit or Codex, read-only scope and no requested tools. Leave both path lists empty. Refresh the execution brief and read the game, task, instructions and pinned skill text it includes. Do not include confidential data.
3. Prepare a review, verify the owner, model, effort and time, then request the live review. The preview expires after two minutes. Cancel is the default in the native confirmation. Confirming sends the reviewed text for one turn and may consume allowance.
4. Operations → Live Codex reviews shows the response and confirmed status. Follow the employee to their desk. A connecting worker waits until the thread and turn are acknowledged. Progress counts are activity updates, never a completion estimate. Returned text requires independent review.
5. Stop requests interruption. Switching games, disabling Codex, closing Studio or reaching the time limit also requests a stop. A missing acknowledgement holds the slot across restart. Only release it after independently verifying that the session has ended. If verification is unavailable, leave the slot held. A retry requires a fresh preview and approval.

The main process uses the [Codex App Server protocol](https://developers.openai.com/codex/app-server/) and [configuration options](https://developers.openai.com/codex/config-reference/). The trial requests a temporary empty working directory, read-only access, no network tools, disabled command tools and an ephemeral thread. Unknown configuration or an incompatible provider can prevent a start. The live provider’s enforcement remains unverified. Studio stores the attempt, scope revision, provider identifiers, status and bounded reply. It excludes raw protocol logs, streamed deltas, reasoning and credentials. Operations shows the 50 most recent live attempts for this game.

### Separate trial before enabling a provider

The first two [recorded attempts](roadmap/09.10-live-codex.md) ended before a confirmed turn. The subsequent retry recorded a turn but failed without a saved reply. The offline protocol check verifies request compatibility. Delivery through the signed-in account remains unverified. A diagnostic check or saved preference cannot start a turn.

The first scope is one text-only review, using the selected employee’s reviewed brief and pinned instructions. Leave file lists and requested tools empty. Use a read-only employee profile. One active live slot, one turn, at most five minutes and no automatic retries. Stop and timeout need a provider outcome. Interrupted attempts hold their slot until resolved. The result is advisory. No game edits, Git actions, Blender execution, Unreal launch or automatic task approval are part of this trial.

Use the existing signed-in ChatGPT account only. The trial may use Codex allowance. Studio cannot verify the available balance or enforce a currency budget. Do not authorise a run unless the provider and account limits are acceptable. Approval to implement the adapter does not authorise its use.

1. Obtain separate approval from the technical director for the provider, account, one employee, exact task and files, time and spend limits, and stop conditions. Confirm support for execution and cancellation before enabling a trial. Use a disposable game, read-only access and one slot.
2. Start with a single small text review and no tools. Verify the external session and turn against the approved attempt. Record the provider, model, timestamps, observed result, stop acknowledgement, measured usage if supplied and independent review. Exclude prompts, credentials and raw logs.
3. Test cancellation and interruption separately within the approved scope. Keep ownership held if the outcome is uncertain. Obtain fresh approval before expanding scopes, writing files or testing concurrent work.
4. Record Blender availability and the exact export and import checks actually performed. Leave missing capabilities explicitly unverified. The technical director opens Unreal and records any manual playtest. Record the trial outcome before changing provider readiness.

### Chat-led work and Phase 10 handoff

The [authorised design review](roadmap/09.10-live-codex.md#chat-led-trial) used an active Codex conversation to coordinate work. To inspect the outcome, open the selected game, refresh **Tasks**, and check the owner, reviewer, checklist, submission and review history. In **Activity**, select **Show latest** if present. A report can update a desk or attach evidence. Only an explicit task action changes the stage.

The trial did not create an Operations run. Earlier failed provider attempts remain visible there. The [Phase 10 redesign](roadmap/10-ai-orchestration-redesign.md) will address that gap and clarify execution settings. Opening Studio does not start employees.

### Phase 11 usage handoff

Use the project, task, employee and run IDs to attribute each attempt. Keep retries distinct. Preserve the source, session, turn and time of each measurement. Exclude simulations from actual usage totals. Elapsed minutes, queue slots, estimates and skill instructions do not establish provider cost, token use or subscription allowance. Keep unavailable measurements unknown. See [Usage](roadmap/11-usage.md).
