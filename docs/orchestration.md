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

## Batch 2 · Controlled execution

Keep a distinct run ID, external session and turn IDs, approval scope, instruction snapshot, cancellation state and terminal result. Reserve resources before dispatch. A scheduler can admit one approved assignment, a batch or an approved dependency graph. Default to one execution per employee and two studio-wide until measured limits are known. Approve additions separately. Preserve independent game repositories, use isolated staging for writes and serialise shared assets. Fail closed if the required restrictions cannot be enforced.

## Batch 3 · Monitoring and review

Operations will show active work, queues, approvals, history and resources. Distinguish verified provider events from attributed reports, manual status and demonstrations. Show unknown state explicitly. Reconcile interruptions before releasing reservations or offering a retry. Link delivered files and checks to the existing review workflow. Keep final acceptance, Git publishing, milestone approval and manual Unreal testing separate.

## Verification

Use temporary projects and a test provider. A real trial requires separate authorisation. Begin with a small scoped task and record which integration, tool and output checks actually ran. Never mark Blender, Unreal automation, subscription coverage, provider cancellation or an execution limit verified from a model listing alone. Detailed usage and conversation linking belong to Phases 10 and 11.
