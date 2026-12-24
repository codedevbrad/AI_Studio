# 01 · Architecture, scaffolding and dependencies

[Roadmap](README.md) · [Next phase](02-application-shell.md)

**Goal** — Make it possible to install, run, test and extend a minimal desktop companion from a clean checkout.

**Prerequisites** — An empty or inspected workspace, compatible Node.js and npm, and access to the dependencies and Electron binary during setup.

## Deliverables

1. Define Electron main, preload, renderer and shared TypeScript boundaries. Keep privileged operations in main. Exercise one narrow, typed API across the sandbox boundary.
2. Configure electron-vite, React and TypeScript. Lock npm dependencies. Prepare Tailwind CSS, shadcn/ui, Lucide, Zustand, PixiJS and Chokidar for later work. Document the main-process SQLite approach.
3. Provide a small startup view to confirm the app loads and the bridge responds. Keep it independent of game files, provider credentials and demonstration records.
4. Provide repeatable development, static check, Vitest, build and desktop smoke commands. Keep generated output and local state out of version control.
5. Document architecture, setup and troubleshooting. Provide project-local Codex skills, agent instructions, change history and this roadmap.

## Exit checks

- [x] Run `npm ci` against the project lockfile from a clean dependency tree.
- [x] Run `npm run check` including `npm run build`. Resolve failures and review warnings.
- [x] Run `npm run smoke` on a desktop host. Confirm the built renderer can query the exposed bridge and the app exits cleanly.
- [x] Review the renderer boundary for Node access, raw IPC, navigation and unexpected permissions.
- [x] Confirm the documented scripts, process paths, skills and roadmap links match the checkout.

## Verification record

Windows, Node 26.5.0 and npm 11.17.0. A clean install initially left the Electron binary unresolved. The project now calls the bundled installer during postinstall. A repeat `npm ci` completed and npm reported no known vulnerabilities at install time.

`npm run smoke:dev`, `npm run verify` and the standalone production smoke test passed. Both desktop paths exercised Electron 45.8.2 and SQLite 3.54.1. The suite passed all 18 tests across runtime policy, in-memory SQLite, roadmap links and Codex skill metadata. The captured startup view shows a connected bridge and all four runtime versions.

## Handover to Phase 2

No outstanding setup blockers on the tested machine. Start the shell from [the office reference](../design/studiofeel/studio-reference.png). Preserve the working diagnostic capability and update the smoke test if its screen moves. The dashboard, game project writes, employee records, agent dispatch and billing reads belong to later phases.
