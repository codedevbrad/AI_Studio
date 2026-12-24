# AI Studio

A local Windows companion for Unreal Engine. Plan and review work here, then open the game yourself in Unreal for playtesting.

**Phase 3 adds a persistent project library.** Open Projects to create an independent game workspace, link an existing Unreal descriptor, or save a plan. Use Settings to choose the games folder and back up the library. The [project guide](docs/projects.md) covers Git setup, folder monitoring, manual testing and recovery.

Open **Roadmap** (`/roadmap`) to track AI Studio development, with or without a game selected. Choose a phase to review its deliverables and progress. Filter its exit checks by **All**, **To do** or **Done**. This read-only view reloads the [phase plans](docs/roadmap/README.md) when you open it, return focus to the app or select **Refresh**.

Studio opens a [three-person desk prototype](docs/roadmap/04-animated-studio.md). Pause or expand it to review the simulated activity. The full office, agent dispatch, asset review and usage reports are planned. See the [12-phase roadmap](docs/roadmap/README.md) for their acceptance criteria.

## Start on Windows

Install Node.js 24.11+ within the 24.x line or Node 26.x, with npm 11+ and Git on PATH. Use PowerShell in the folder containing `package.json`. For a fresh checkout run

```powershell
npm ci
npm run dev
```

Installation downloads the locked Electron binary when it is missing from the local cache. Open Settings to see **Desktop bridge connected** with versions for Electron, Chromium, Node.js and SQLite. The Node.js version on screen belongs to Electron. Your terminal may report a different one.

Use **Check again** to repeat the query. Close the window to stop development. To launch a production build locally, use `npm start`. Installer packaging is planned for [Phase 12](docs/roadmap/12-windows-release.md).

## Verification

| Command | Scope |
| --- | --- |
| `npm run typecheck` | Check strict TypeScript for desktop code and renderer separately |
| `npm run lint` | Enforce import boundaries and catch React hook mistakes |
| `npm run test:projects` | Exercise the project lifecycle, Git setup and SQLite recovery with disposable fixtures |
| `npm run test:roadmap` | Check roadmap parsing and Git branch detection |
| `npm test` or `npm run test:watch` | Run Vitest once or watch for changes |
| `npm run build` | Produce desktop, preload and renderer bundles in `out/` |
| `npm run check` | Run type checks, lint, tests and production build |
| `npm run smoke` | Build and open the app in hidden Electron, check the UI and bridge, then close |
| `npm run verify` | Run the full check followed by a production smoke test |
| `npm run smoke:dev` | Exercise the Vite development path in hidden Electron |

Run desktop tests in a graphical Windows session. Stop the dev server before building. The development and production commands share `out/`, so run `npm run verify` after `smoke:dev` to refresh the production bundles.

## Project guide

- [Architecture](ARCHITECTURE.md) covers data flow, process ownership and extension points.
- [Agent instructions](AGENTS.md) and [Codex workflows](docs/codex.md) explain how to contribute.
- [Development guide](docs/development.md) covers dependency choices, testing and troubleshooting.
- [Roadmap](ROADMAP.md) gives the next deliverable. [Change history](CHANGELOG.md) records what shipped.
- [Studio concept](docs/design/studiofeel/studio-reference.png) preserves the eight-person office direction for Phases 2 and 4.
