# Isolated preload

Expose a small capability per method on `window.studio`. Match `StudioBridge` in shared code. Keep the sandbox enabled.

Never expose raw channels, IPC events, Node modules or generic command execution. Map subscription callbacks to payloads and return a function that removes just the caller's listener. Verify the bridge surface in `scripts/smoke.cjs` whenever it changes.
