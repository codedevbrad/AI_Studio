# 04 · Animated pixel-art studio

[Roadmap](README.md) · [Next phase](05-team.md)

**Goal** — Make the warm loft the centre of the experience while keeping larger teams easy to navigate.

**Depends on** — Phase 02 panel layout and Phase 03 project settings.

## Deliverables

1. Implement a PixiJS stage with independently drawn scenery, furniture, desks, characters, lights and foreground props. Keep camera coordinates independent of screen pixels and persist layout per project.
2. Match the reference’s brick loft, evening skyline, warm desk lamps, plants, character silhouettes and office cat. Track the origin and licence of every shipped asset.
3. Add pan, zoom, reset, desk selection and keyboard equivalents. Grow the office across rows and floors. Keep feed and playtest panels stationary.
4. Separate environmental animation from employee work states. Provide idle, work, review, blocked and rest animations driven by explicit state. Support reduced motion and pause rendering when hidden.

## Three-person desk prototype

Open Studio, try Pause and Play, then use Expand desk and Esc. Watch one worker through a typing burst, a mouse reach and a pause to read. Check whether the animation feels comfortable at both sizes. The workers illustrate motion independently of live agents, assignments and game data.

The [desk background](../../src/renderer/src/features/studio/loft/desk.png) was generated for this prototype with OpenAI ImageGen using the user-supplied [attic reference](../design/studiofeel/attic-studio.png). The scene uses original procedural pixel artwork for the workers, chairs, coffee and weather. The room and furniture are one static background for this review. Review asset rights again before distribution.

Run `npm run verify` for gesture and skylight tests and an isolated Electron run. The desktop test samples the moving layers at each seat, both mugs and the windows, compares a static wall region, and exercises playback and window expansion. Future milestones cover scalable seating, camera control and live worker states.

## Exit checks

- [x] Prototype three independently animated workers, skylight rain, steaming coffee, pause and resume in the Studio panel.
- [ ] Exercise empty, four-, eight- and sixteen-seat layouts in a development fixture. Check camera bounds, nameplates, accessible selection and desk collisions.
- [ ] Resize and switch projects repeatedly. Confirm textures, tickers, listeners and canvases are released.
- [ ] Verify a project with no active tasks shows no false work. The office remains navigable with motion disabled.
