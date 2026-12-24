# 11 · Unreal integration and playtest handover

[Roadmap](README.md) · [Next phase](12-windows-release.md)

**Goal** — Prepare a reliable manual playtest handover while Unreal remains the game runtime.

**Depends on** — Phase 03 registered projects, Phase 06 assignments, Phase 07 activity and Phase 10 review evidence.

## Deliverables

1. Monitor relevant Source, Config and Content changes. Correlate selected build logs with project, target, configuration, start time and source revision where available. Keep watchers bounded and avoid generated-cache noise.
2. Report build outcomes, warnings and failures with source references. Distinguish incomplete, stale and unknown results. Provide project folder shortcuts and read-only Git context when available.
3. Generate a playtest handover from accepted changes. Include map, setup, actions, expected results, known issues, affected tasks and available build evidence.
4. Let the technical director record pass, fail or skipped results, attach observations and open linked bugs. Keep a future Unreal plugin behind an optional adapter.

## Exit checks

- [ ] Parse success, failure, incomplete and stale log fixtures. Verify unrelated target logs never imply the active target succeeded.
- [ ] With Unreal absent, inspect a fixture project, generate a checklist and record manual feedback without launching the engine.
- [ ] Validate a real project handover with the technical director when available. Keep build success, automated checks and human playtest outcomes separate.
