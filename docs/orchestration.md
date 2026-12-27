# Agent orchestration

[Phase 9](roadmap/09-agent-orchestration.md) · [Employees](core-team.md) · [Skills](skills-library.md) · [Tasks](tasks.md) · [Activity](activity.md)

## Scope and authority

The technical director approves scope, provider use, spending, delivery and playtests. The creative director proposes work. Project and department leads coordinate handoffs. A named employee is an identity with reusable instructions. A task records a plan with an owner and a separate reviewer. A run will record one authorised attempt. An employee, assignment, copied prompt, file observation or activity report cannot authorise a run.

## Batch 1 · Preparation

1. Check the local provider only when requested. Start disabled and keep manual handoff available without an AI connection. Record what the connection check can establish. A successful probe cannot authorise a model turn.
2. Configure the employee through Skills & agent. Reuse their preferences across games. Game-specific instructions and task-specific constraints remain local to their original scope. Model, reasoning, tool and time requests require capability checks before dispatch.
3. Prepare a brief from the selected game and assignment. Include the owner, reviewer, feature and optional milestone, acceptance checks, pinned skill versions, explicit overrides and relevant file references. Review before manually sharing. Missing evidence or estimates stay unknown.

## Batch 2 · Controlled execution

Keep a distinct run ID, external session and turn IDs, approval scope, instruction snapshot, cancellation state and terminal result. Reserve resources before dispatch. A scheduler can admit one approved assignment, a batch or an approved dependency graph. Default to one execution per employee and two studio-wide until measured limits are known. Approve additions separately. Preserve independent game repositories, use isolated staging for writes and serialise shared assets. Fail closed if the required restrictions cannot be enforced.

## Batch 3 · Monitoring and review

Operations will show active work, queues, approvals, history and resources. Distinguish verified provider events from attributed reports, manual status and demonstrations. Show unknown state explicitly. Reconcile interruptions before releasing reservations or offering a retry. Link delivered files and checks to the existing review workflow. Keep final acceptance, Git publishing, milestone approval and manual Unreal testing separate.

## Verification

Use temporary projects and a test provider. A real trial requires separate authorisation. Begin with a small scoped task and record which integration, tool and output checks actually ran. Never mark Blender, Unreal automation, subscription coverage, provider cancellation or an execution limit verified from a model listing alone. Detailed usage and conversation linking belong to Phases 10 and 11.
