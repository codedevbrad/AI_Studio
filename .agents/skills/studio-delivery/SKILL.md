---
name: studio-delivery
description: Use after producing a game deliverable to report files, previews and remaining review work without approving the task.
---

# Report a delivery

1. Verify the game and task using the [reporting guide](../../../docs/activity.md). Inspect the actual outputs under that game. Keep missing or unverified artifacts out of the report.
2. Send `delivery.reported` with a concise summary and game-relative `files`. Use `previews` only for existing PNG, JPEG, WAV or GLB files. An additional preview may use `preview.added`.
3. Include the task ID and confirmed contributor when known. Summarize any manual Unreal checks still needed to the technical director. An event does not submit a task, approve a delivery, or create an asset.
4. Check that the writer returned a receipt. Report any handoff failure to the user without repeating or overwriting game work.
