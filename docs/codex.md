# Codex workflows

Open **this repository root** as the Codex workspace. Keep the project guidance and skills versioned with the app. Starting a new session here gives Codex the appropriate project context. No global skills or provider credentials are required.

## Planning a game

Open the game's own root for game work. Read its AGENTS file and current handoff. For the Design with Codex option, discuss `Documentation/Roadmap/Planning.md` before creating phases. Follow the [game roadmap format](projects.md#game-roadmap). Refresh Studio after external edits and review conflicts before saving. Keep AI Studio milestones in [the application index](roadmap/README.md).

## Planned employee skills

[Phase 5.9](roadmap/05.9-skills.md) describes a future Skills Library for reusable studio workflows, employee specialisations and game-specific guidance. The plan includes assignment review and approved per-game exports. The repository skills below are for developing AI Studio itself. Planning the library does not install or enable any new skills.

## Project workflows

| Invoke | Example |
| --- | --- |
| [`$studio-phase`](../.agents/skills/studio-phase/SKILL.md) | “Check the Phase 2 prerequisites and plan the first keyboard-accessible shell increment.” |
| [`$studio-ipc`](../.agents/skills/studio-ipc/SKILL.md) | “Review the project picker contract and add tests for rejected requests.” |
| [`$studio-unreal-review`](../.agents/skills/studio-unreal-review/SKILL.md) | “Summarize these build logs and prepare a manual playtest checklist with unknowns marked.” |

A skill provides reusable instructions. Invoking one does not itself start an independent worker, grant account access or establish a connection to running Codex sessions.

## Instructions by path

- [Root](../AGENTS.md) — user scope, evidence, verification and handoff.
- [Main](../src/main/AGENTS.md) — native resources and authorization.
- [Preload](../src/preload/AGENTS.md) — isolated bridge surface.
- [Shared](../src/shared/AGENTS.md) — transport data and pure rules.
- [Renderer](../src/renderer/AGENTS.md) — UI, accessibility and animation lifecycle.

## Handoff format

Record the requested outcome, files changed, commands run and observed results. Note skipped checks and remaining gaps. Link the phase's next acceptance criterion. Never copy credentials or private conversations into project files.

When event ingestion arrives in [Phase 7](roadmap/07-codex-activity.md), document the validated writer here. Until then, use normal development notes. Never manufacture feed activity or claim billing data from an unavailable source.
