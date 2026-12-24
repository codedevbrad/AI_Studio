# 04 · Animated pixel-art studio

[Roadmap](README.md) · [Next phase](05-team.md)

**Goal** — Make the warm loft the centre of the experience while keeping larger teams easy to navigate.

**Depends on** — Phase 02 panel layout and Phase 03 project settings.

## Deliverables

1. Implement a PixiJS stage with independently drawn scenery, furniture, desks, characters, lights and foreground props. Keep camera coordinates independent of screen pixels and persist layout per project.
2. Match the reference’s brick loft, evening skyline, warm desk lamps, plants, character silhouettes and office cat. Track the origin and licence of every shipped asset.
3. Add pan, zoom, reset, desk selection and keyboard equivalents. Grow the office across rows and floors. Keep feed and playtest panels stationary.
4. Separate environmental animation from employee work states. Provide idle, work, review, blocked and rest animations driven by explicit state. Support reduced motion and pause rendering when hidden.

## Exit checks

- [ ] Exercise empty, four-, eight- and sixteen-seat layouts in a development fixture. Check camera bounds, nameplates, accessible selection and desk collisions.
- [ ] Resize and switch projects repeatedly. Confirm textures, tickers, listeners and canvases are released.
- [ ] Verify a project with no active tasks shows no false work. The office remains navigable with motion disabled.
