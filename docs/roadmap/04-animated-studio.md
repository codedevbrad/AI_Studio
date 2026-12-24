# 04 · Animated pixel-art studio

[Roadmap](README.md) · [Next phase](04.5-workspaces.md)

**Goal** — Make the warm loft the centre of the experience while keeping larger teams easy to navigate.

**Depends on** — Phase 02 panel layout and Phase 03 project settings.

## Deliverables

1. Implement a PixiJS stage with independently drawn scenery, furniture, desks, characters, lights and foreground props. Keep camera coordinates independent of screen pixels and persist layout per project.
2. Match the reference’s brick loft, evening skyline, warm desk lamps, plants, character silhouettes and office cat. Track the origin and licence of every shipped asset.
3. Add pan, zoom, reset, desk selection and keyboard equivalents. Grow the office across rows and floors. Keep feed and playtest panels stationary.
4. Separate environmental animation from employee work states. Provide idle, work, review, blocked and rest animations driven by explicit state. Support reduced motion and pause rendering when hidden.

## Full studio

The overview shows four groups of three at their own workstations. Use the arrows or team names for World Art, Design, Audio or Gameplay. Select a desk to highlight it. Use the frame button to return to the whole room. Zoom in and drag to pan. Expand studio keeps the same animated scene running in a larger view.

With the camera focused, Left and Right cycle through teams. Shift with Left or Right pans horizontally. Up and Down pan vertically. Plus and minus control zoom, Home resets and Esc closes the expanded view. Tab through desks and press Enter to select one.

The default 12 seats fill one row. The layout selector supports 0, 4, 8, 12, 16, 24, 36 and 48 seats. The studio pages through two rows per floor and wraps to the first team after the last occupied bay. Only the visible row is drawn. SQLite stores the size, row, team, selected desk and camera per project.

Without a project, Simulated demonstrates idle, typing, review, blocked and resting poses. Opening a project defaults to Idle. Toggle the mode to preview work. These workers never start an agent or update a task. Settings and the system reduced-motion preference start the scene paused. Camera controls remain usable.

## Art and code

OpenAI ImageGen adapted the user-supplied [attic reference](../design/studiofeel/attic-studio.png) into the [empty room](../../src/renderer/src/features/studio/loft/attic.png) for this project and the earlier [prototype plate](../../src/renderer/src/features/studio/loft/desk.png). The background contains the fixed architecture, shelving, lamps and wooden counters. The studio code draws separate lighting, workstation furniture, screens, chairs, people, cat, drinks and weather. No third-party sprite packs or fonts were added. Confirm rights to the supplied reference before external distribution.

## Verification

Run `npm run verify` and `npm run smoke:dev`. The automated checks cover layout bounds and collisions, mode timing, saved views across restarts, sampled pixels, keyboard navigation, compact windows, project switching and cleanup. The office is a preview until Phase 5 supplies real employee records.

## Exit checks

- [x] Prototype three independently animated workers, skylight rain, steaming coffee, pause and resume in the Studio panel.
- [x] Exercise empty, four-, eight- and sixteen-seat layouts in a development fixture. Check camera bounds, nameplates, accessible selection and desk collisions.
- [x] Resize and switch projects repeatedly. Confirm textures, tickers, listeners and canvases are released.
- [x] Verify a project with no active tasks shows no false work. The office remains navigable with motion disabled.
