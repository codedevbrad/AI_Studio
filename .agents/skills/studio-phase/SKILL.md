---
name: studio-phase
description: Plan, resume, or hand off an AI Studio development phase. Use for roadmap scope, dependency checks, acceptance evidence, and milestone status.
---

# AI Studio phase handoff

Read the root `ROADMAP.md`, [phase index](../../../docs/roadmap/README.md), and the requested phase's brief. Use the relevant sections of `ARCHITECTURE.md` and the actual source to establish what exists. Treat the latest user request as the scope, even when later briefs describe a complete product.

## Plan or resume

- Match each requested outcome to a phase acceptance check. Record unresolved prerequisites, including integrations the current build cannot access.
- Check the working tree for in-progress work. Preserve unrelated edits. Choose the smallest change that produces an observable result and name how to verify it.
- For a planning or status request, report the plan or findings. For an implementation request, complete the requested work without starting unrelated phases.

## Verify and hand off

- Run relevant checks from the repository root. Use `npm run check` for code changes and `npm run smoke` for desktop startup or bridge changes. For documentation-only work, check the affected links and commands against the repository.
- For each affected criterion, record the observed evidence or the remaining gap. A passing smoke test covers only the paths it exercised.
- When updating progress, reconcile the milestone status in `ROADMAP.md` with the phase brief and index. Record delivered behavior in `CHANGELOG.md` and structural changes in `ARCHITECTURE.md` where appropriate.
- End with what changed, checks run, any unverified behavior and the next actionable milestone. Keep the current phase open while required outcomes remain unverified.
