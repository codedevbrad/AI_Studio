# Codex workflows

Open **this repository root** as the Codex workspace. Keep the project guidance and skills versioned with the app. Starting a new session here gives Codex the appropriate project context. No global skills or provider credentials are required.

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
