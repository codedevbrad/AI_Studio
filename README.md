# AI Studio

Choose a theme in [Settings → Appearance](docs/appearance.md) or use the palette button in the top navigation. AI Studio starts with Mineral and Cyan.

Open [Inspiration](docs/inspiration.md) from the global navigation to collect studio-wide images, GIFs and motion clips. No game is required. Manage copies and manual backups in **Settings → Inspiration storage**.

A local Windows companion for Unreal Engine. Plan and review work here, then open the game yourself in Unreal for playtesting.

**Phase 3 adds a persistent project library.** Open Projects to create an independent game workspace, link an existing Unreal descriptor, or save a plan. Use Settings to choose the games folder and back up the library. The [project guide](docs/projects.md) covers Git setup, folder monitoring, manual testing and recovery.

**Phase 4.5 adds [game workspaces](docs/projects.md#game-workspace).** Select a game and open Studio. Switch games from the collapsible sidebar and inspect its Git history. Set up GitHub only when ready to confirm the account, destination and visibility.

Open **Team** in a game's sidebar to manage its roster. The [employee directory](docs/projects.md#employees) is shared across games. Use [Skills Library](docs/skills-library.md) to assign reusable expertise, edit game instructions and review files before export. Open **Queue** from a profile or desk to review [task assignments](docs/tasks.md) for the selected game. Employee records never start an AI session. See the [team acceptance walkthrough](docs/team-review.md).

Open **Game Build** for milestones, features, categories and revision history. Select a feature under **Features** to [plan tasks](docs/tasks.md), including independent work. Use **Tasks** in the game sidebar for an overview, Kanban board, filtered list and review queue. **Codex plan** lets you preview a task breakdown for one feature and choose the entries to keep. [Game Files](docs/game-files.md) groups related files by feature and reusable pack. Switch between the folder explorer, scene inspector and connection map. See [Game Build and Game Files](docs/game-build.md) for usage, preview limits, SQLite ownership and repeatable tests.

For the [Phase 7 walkthrough](docs/tasks.md#verification), run `npm run verify:tasks`. It includes the complete desktop checks, a second Electron launch with saved review history and a 200-task board.

Open an assigned task to review and copy its manual brief. [Studio communication](docs/studio-communication.md) describes chat-led work. Operations tracks work sessions, evidence and [stop requests](docs/studio-communication.md#operations-and-stop-requests). Earlier simulations and failed provider attempts remain read-only history. The desktop cannot start a provider or a rehearsal. Run `npm run verify:chat` to [replay the entire handoff](docs/studio-verification.md) using disposable data.

Open [Settings](docs/studio-communication.md#local-settings) to check the selected workspace, see when work was last reported, run local diagnostics and manage workflow defaults. Panel preferences persist in this desktop library. Task approval stays with you.

Selected games record [local activity](docs/activity.md). In a managed game's task details, use **Copy reporting context** to share the task and assignment IDs. Open **Studio → Feed** for recent reports and observed file changes. Pause updates, inspect an event or mark the game read. Open **Activity** for searchable history, attention filters and per-game desktop alerts.

In Studio, [view active workers](docs/activity.md#active-workers-and-desks) and jump to their desks, profiles and assignments. Open **Team** to see [employee activity](docs/activity.md#employee-activity). Open an employee’s **Activity** tab or a task’s **Reported activity** to inspect linked reports. [Attach evidence](docs/activity.md#delivery-and-review) when moving work into internal review. Run `npm run verify:activity` to exercise the workflow using disposable games.

Open **Dev → Ideas** (`/ideas`) to collect studio-wide suggestions. Type a title and press Enter or [ask Codex to save one](docs/codex.md#save-a-dev-idea). Use the category menu to create or filter categories. Drag a card or focus its grip and press Up or Down to rank it within its category. Board shows the four stages, and List lets you rank across stages. Open a card to edit, link a phase or delete. Undo restores the most recent deletion while the page remains open.

Open **Dev → Roadmap** (`/roadmap`) to track AI Studio development, with or without a game selected. Choose a phase to review its deliverables and progress. Filter its exit checks by **All**, **To do** or **Done**. This read-only view reloads the [phase plans](docs/roadmap/README.md) when you open it, return focus to the app or select **Refresh**.

Open the [animated studio](docs/roadmap/04-animated-studio.md) to browse your project's departments and live work. Choose a desk or department, cycle occupied groups with Left and Right, and use Home to reset. Only the project-free demo uses simulated workers.

See [Studio data cleanup](docs/data-cleanup.md) to preview and reset local test records with backups.

## Start on Windows

Install Node.js 24.11+ within the 24.x line or Node 26.x, with npm 11+ and Git on PATH. Use PowerShell in the folder containing `package.json`. For a fresh checkout run

```powershell
npm ci
npm run dev
```

Installation downloads the locked Electron binary when it is missing from the local cache. Open Settings to see **Desktop bridge connected** with versions for Electron, Chromium, Node.js and SQLite. The Node.js version on screen belongs to Electron. Your terminal may report a different one.

Use **Check again** to repeat the query. Close the window to stop development. To launch a production build locally, use `npm start`. Installer packaging is planned for [Phase 13](docs/roadmap/13-windows-release.md).

## Verification

| Command | Scope |
| --- | --- |
| `npm run typecheck` | Check strict TypeScript for desktop code and renderer separately |
| `npm run lint` | Enforce import boundaries and catch React hook mistakes |
| `npm run test:orchestration` | Test orchestration, recovery, review and simulated multi-game load |
| `npm run smoke:live-fixture` | Exercise review confirmation, status, result and stop with an offline Electron test build after `npm run build` |
| `npm run studio -- --help` | [Chat-led assignment and reporting commands](docs/studio-communication.md) |
| `npm run verify:orchestration` | Run full verification, manual handoff and historical recovery walkthroughs, and task and activity scale checks |
| `npm run test:activity` | Test activity storage, reporting, watcher and recovery with disposable games |
| `npm run verify:activity` | Full verification, the activity walkthrough and the three-game scale test |
| `npm run smoke:activity-scale` | After building, measure desk latency and verify recovery over two Electron launches |
| `npm run test:projects` | Exercise the project lifecycle, Git setup and SQLite recovery with disposable fixtures |
| `npm run test:roadmap` | Check the AI Studio roadmap, changes on disk and branch detection |
| `npm run test:team` | Verify staffing transactions, migration, employee records and roster filters |
| `npm run test:workspaces` | Run the project, setup and Git integration suites without contacting GitHub |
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
