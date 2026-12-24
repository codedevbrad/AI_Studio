---
name: studio-ipc
description: Add or review an AI Studio desktop feature that crosses Electron main, preload and renderer boundaries. Use when changing IPC contracts, native data access, or subscriptions.
---

# AI Studio Electron IPC

Trace an existing call through the source before adding a channel. Define the specific action the user needs and the smallest result the UI can use. Keep purely visual state inside the renderer.

## Trace the boundary

- **`src/shared`** — Define the request, response and any event payload with cloneable data. Keep contracts independent of Electron, React and Node. Use the existing naming and error conventions.
- **`src/main`** — Own the operation. Check the sending window and frame against the trusted app source. Validate incoming values at runtime before accessing files, storage or processes. Resolve project identifiers against main-owned state. Return a bounded result and a useful, sanitized failure.
- **`src/preload`** — Expose one typed method per capability through the existing isolated bridge. Keep channel selection and Electron objects private. For streams, forward only the payload and return cleanup for that exact listener.
- **`src/renderer`** — Call the capability through the typed bridge. Handle loading, empty results, errors and cancellation. On project switches, detach subscriptions and ignore late responses from the previous project.

For instance, an asset viewer can request a thumbnail by project and asset ID. The main process resolves the file inside the authorized project, checks its type and size, and returns a preview. Avoid exposing generic file reads or arbitrary command execution.

## Prove the feature

Exercise the successful path and at least one relevant failure, such as malformed input, an unexpected sender or a missing project. For subscriptions, test repeated mount and teardown. Run `npm run check` and `npm run smoke` from the root. If smoke only verifies startup, cover the new action separately and report the evidence.
