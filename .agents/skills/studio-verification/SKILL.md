---
name: studio-verification
description: Use after running an authorized game check to report its observed outcome to AI Studio.
---

# Report verification

1. Confirm the selected game and check the [reporting guide](../../../docs/activity.md). Use the game instructions to choose an appropriate check and keep fixtures separate from game data.
2. Run the authorized check. Use `test.passed` only for an observed success and `test.failed` for an observed failure. If a prerequisite prevented the test from starting, report a blocker. Leave unrun checks explicit in the handoff.
3. Name the check and its scope in the summary. Include a short count if measured. Omit commands, raw build output, secrets and absolute paths.
4. Send the report and verify the receipt. A tool report cannot stand in for human approval or the technical director's Unreal playtest.
