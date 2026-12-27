# Agent orchestration

[Phase 9](roadmap/09-agent-orchestration.md) · [Employees](core-team.md) · [Skills](skills-library.md) · [Tasks](tasks.md) · [Activity](activity.md)

## Scope and authority

The technical director approves scope, provider use, spending, delivery and playtests. The creative director proposes work. Project and department leads coordinate handoffs. A named employee is an identity with reusable instructions. A task records a plan with an owner and a separate reviewer. A run will record one authorised attempt. An employee, assignment, copied prompt, file observation or activity report cannot authorise a run.

## Batch 1 · Preparation

1. Check the local provider only when requested. Start disabled and keep manual handoff available without an AI connection. Record what the connection check can establish. A successful probe cannot authorise a model turn.
2. Configure the employee through Skills & agent. Reuse their preferences across games. Game-specific instructions and task-specific constraints remain local to their original scope. Model, reasoning, tool and time requests require capability checks before dispatch.
3. Prepare a brief from the selected game and assignment. Include the owner, reviewer, feature and optional milestone, acceptance checks, pinned skill versions, explicit overrides and relevant file references. Review before manually sharing. Missing evidence or estimates stay unknown.

### Settings → Agent handoff

Disabled is the initial mode. Choose Manual handoff to allow reviewed copying without a provider. Check connection explicitly to inspect the Windows Codex desktop installation. AI Studio accepts the packaged executable in its WindowsApps installation on C, discovered from the process path or a readable install directory. Other installs and inaccessible folders can report unavailable. Sign in separately through Codex. The check uses a ten-second protocol timeout. Cancel check stops this diagnostic only.

A successful check shows the sign-in type and up to 20 visible model identifiers from supported families. Custom variants can be omitted. Codex can then be saved as a preference. Only the preference survives restart. Recheck before relying on that listing. No check starts a task, verifies subscription coverage or grants permission to run.

### Team → Employee → Skills & agent → Runtime preferences

Choose an active member of the selected game. Preferences follow that employee across the studio. Inherit follows Settings. Disabled at either level prevents handoff. Manual at either level limits work to reviewed copying. Even with Codex selected, dispatch remains unavailable.

A blank model uses the provider default. Request a supported model ID, reasoning effort, 1–120 minutes, tools, read-only or isolated staging, and approval before each run or action. None of these preferences grant access. Reset defaults restores the read-only, 20-minute profile. Reload saved values after a conflicting edit.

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

On restart, Studio marks a running, waiting or stop-pending simulation as interrupted. Queued work keeps its approval. Nothing starts on launch. Select the original game and choose **Reconcile** in Operations. Studio checks the test session, file and tool reservations and staging manifest. It keeps the slot held if ownership is uncertain or the workspace cannot be inspected. Restore access to the original game and staging area before retrying. A reconciled interruption ends as failed and retains any verified partial files. A confirmed stop, timeout, missing output or external edit cannot produce a successful delivery.

Open a rehearsal to see staged paths, conflicts, observed checks and remaining checks. To retry, return to the task, refresh the brief, propose a new rehearsal and approve it. The previous attempt remains linked. Each attempt has its own staging directory. Studio never copies staged output into the game.

### Task submission

Submit a task for internal review with actual delivery evidence. Optionally attach one finished rehearsal with a matching game, task, owner and reviewer. It remains labelled as a simulation. Requested changes preserve previous submissions. The reviewer must record findings before the technical director can approve the task. Feature completion, milestone sign-off and manual Unreal testing remain separate.

## Verification

Run `npm run test:orchestration` for focused tests. Run `npm run verify:orchestration` for all checks plus an isolated Electron walkthrough. To repeat just that walkthrough after building, run `npm run smoke:orchestration`. It uses a test clipboard and makes no provider connection.

Use temporary projects and a test provider. A real trial requires separate authorisation. Begin with a small scoped task and record which integration, tool and output checks actually ran. Never mark Blender, Unreal automation, subscription coverage, provider cancellation or an execution limit verified from a model listing alone. Detailed usage and conversation linking belong to Phases 10 and 11.
