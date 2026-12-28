# Codex workflows

Open **this repository root** as the Codex workspace. Keep the project guidance and skills versioned with the app. Starting a new session here gives Codex the appropriate project context. No global skills or provider credentials are required.

## Planning a game

Open the game's own root for game work. Read its AGENTS file and current handoff. Use **Copy Codex context** in Project Settings for the current game brief. Keep AI Studio milestones in [the application index](roadmap/README.md).

## Employee skills

[Phase 5.9](roadmap/05.9-skills.md) provides the [Skills Library](skills-library.md) for reusable employee workflows and project guidance. The repository workflows below are separate from game assignments. Using one does not change the roster or install files in games.

## Using a game assignment

The [Studio commands](studio-communication.md) read the selected game and track authorised sessions. Follow the task’s skill pins and the user’s requested scope. Before resuming, inspect the task and session together. Use the previous request ID only to retry an identical report. Keep technical approval and playtesting with the user.

## Project workflows

| Invoke | Example |
| --- | --- |
| [`$studio-phase`](../.agents/skills/studio-phase/SKILL.md) | “Check the Phase 2 prerequisites and plan the first keyboard-accessible shell increment.” |
| [`$studio-ipc`](../.agents/skills/studio-ipc/SKILL.md) | “Review the project picker contract and add tests for rejected requests.” |
| [`$studio-unreal-review`](../.agents/skills/studio-unreal-review/SKILL.md) | “Summarize these build logs and prepare a manual playtest checklist with unknowns marked.” |
| [`$studio-activity`](../.agents/skills/studio-activity/SKILL.md) | Record verified facts about work on a managed game. |
| [`$studio-task-context`](../.agents/skills/studio-task-context/SKILL.md) | Confirm the game, task and credited employee before reporting. |
| [`$studio-delivery`](../.agents/skills/studio-delivery/SKILL.md) | Prepare relative evidence for a game delivery report. |
| [`$studio-verification`](../.agents/skills/studio-verification/SKILL.md) | Record a test outcome and describe its actual scope. |

A skill provides reusable instructions. Invoking one does not itself start an independent worker, grant account access or establish a connection to running Codex sessions.

## Instructions by path

- [Root](../AGENTS.md) — user scope, evidence, verification and handoff.
- [Main](../src/main/AGENTS.md) — native resources and authorization.
- [Preload](../src/preload/AGENTS.md) — isolated bridge surface.
- [Shared](../src/shared/AGENTS.md) — transport data and pure rules.
- [Renderer](../src/renderer/AGENTS.md) — UI, accessibility and animation lifecycle.

## Handoff format

Record the requested outcome, files changed, commands run and observed results. Note skipped checks and remaining gaps. Link the phase's next acceptance criterion. Never copy credentials or private conversations into project files.

Use the [validated reporting command](activity.md#report-a-change) for explicit reports on a managed game. Use normal development notes for AI Studio itself. Never manufacture feed activity or claim billing data from an unavailable source.
