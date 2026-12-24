# 02 · Application shell and visual design

[Roadmap](README.md) · [Next phase](03-projects.md)

**Goal** — Establish a navigable studio workspace that stays usable as its panels grow.

**Depends on** — Phase 01 and the eight-person loft concept as visual direction.

## Deliverables

1. Build reusable application chrome with Tailwind and shadcn/ui. Define charcoal surfaces, lime accents, legible type, consistent spacing, focus rings and status icons with text.
2. Reserve the main area for the office, a side panel for the studio feed and a lower panel for the manual playtest checklist. Let panels collapse without changing the office camera.
3. Define navigation for Studio, Projects, Team, Tasks, Roadmap, Assets, Reviews, Builds, Usage, History and Settings. Expose working destinations as they ship. Use an honest no-project state at startup.
4. Keep transient layout and navigation state in the renderer. Add keyboard navigation and reduced-motion preferences. Provide loading, error and recovery states.

## Exit checks

- [x] Navigate the available screens with only a keyboard. Every interactive element has a clear label and focus state.
- [x] Inspect the layout at laptop and desktop widths and with Windows display scaling. Long project names and feed entries leave controls usable.
- [x] Verify empty panels never claim activity, test success or a connected provider. The shell works without Unreal installed.

## Verification

The development and production Electron smoke tests exercised Studio and Settings, keyboard navigation, artwork preview, toggles, reset, reduced motion, diagnostic retry and keyboard resizing. Checked widths from 680 to 1440, simulated long labels and repeated the production test with a 125% device scale factor. No project or Unreal installation was used. The office remains static and both panels are empty pending real project data.
