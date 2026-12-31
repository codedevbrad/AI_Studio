# Development guide

## Reproducible setup

Start from a fresh checkout with the Node and npm versions in [the README](../README.md). Install with `npm ci`. Keep `package-lock.json` under version control. The project's postinstall step calls Electron's own `install-electron` command because electron-vite expects the binary path to exist before launch. With install scripts disabled, run `npm run postinstall` explicitly. The downloader needs network access on a cache miss.

Run `npm run dev` for renderer refresh. Use `npm run dev -- --watch` when changing main or preload. Stop development before switching between tests that rewrite `out/`.

## Dependencies and ownership

| Choice | Why it is here |
| --- | --- |
| electron-vite + Vite | Build main, preload and React separately with one configuration. |
| TypeScript 6 | Compatible with the locked typescript-eslint version. Recheck peer ranges together before upgrading. |
| Tailwind CSS 4 + shadcn/ui | Theme and locally owned components. [components.json](../components.json) maps aliases. The first Button uses Radix Slot, CVA and [cn](../src/renderer/src/lib/utils.ts). Review generated source before taking updates. |
| Lucide React | Small SVG interface icons with text labels. |
| Node SQLite | Use Electron's bundled SQLite without a separate native module rebuild. The library uses a file under Electron user data. Only the runtime probe uses memory. |
| Zustand, PixiJS, Chokidar | Installed for UI state, office rendering and scoped file observation respectively. Zustand holds session preferences. Chokidar watches active project locations. The office game loop is planned. |
| ESLint, Vitest, YAML | Static rules, tests and skill metadata validation. |

Use npm from the repository root to update a dependency. Review the manifest, lockfile and any lifecycle scripts. Run `npm run verify` after the change. Keep toolchain upgrades separate from unrelated features where practical.

## Maintaining the roadmap

In [the phase index](roadmap/README.md), keep the columns `Phase | Outcome | Depends on | Status | Branch` in order. Link each row to its matching zero-padded brief, including intermediate milestones such as `04.5-workspaces.md`. Use Planned, Current or Complete and give each whole phase a unique inline-code branch name such as `phase-one` or `feature/inspiration-library`. For a subphase, use Inherit or an empty Branch cell to follow the parent, repeat its branch name, or assign a unique branch for independent work. In each brief, keep a single `**Goal** — …` line, a numbered list starting at 1 under `## Deliverables`, and one `- [ ]` or `- [x]` item per line under `## Exit checks`.

Subphases including 09.10 appear in numeric order under their parent on the Dev → Roadmap. A parent and each child retain separate checks, statuses and branch links. For small feature work without a roadmap entry, use a descriptive branch such as `feature/roadmap-subphases` and record the change in the change log.

Run `npm run test:roadmap` after editing these files. **Refresh** rereads local files and Git references without fetching. A phase link to GitHub requires a matching `refs/remotes/origin` entry from the last sync and an `origin` pointing to `codedevbrad/AI_Studio`. If a published branch is missing, sync the studio checkout and refresh.

## Test matrix

| Change | Evidence |
| --- | --- |
| Documentation or skills | Run `npm test` and check the linked phase and instructions in context. |
| Types or business rules | Add tests for normal and failure paths. Run `npm run check`. |
| IPC, protocol or renderer startup | Run `npm run verify`. Confirm a rejected input test and a working desktop interaction. |
| Dev server or CSP | Run `npm run smoke:dev` then `npm run verify`. |
| Layout | Run `npm run smoke -- -- --snapshot` for a capture under `out/smoke.png`. Inspect keyboard navigation, scaling and resize manually as needed. |

Desktop smoke runs in a hidden window using a fresh temporary profile. It exercises the project form and SQLite lifecycle, local Git workspace creation, a synthetic Unreal descriptor, a cover and a backup. The [workspace scenarios](../scripts/smoke-workspaces.cjs) cover the seven-page sidebar, project isolation, a conflicting file edit, restored selection and layout at three widths. Native dialog responses are substituted in the test. Run `npm run test:workspaces` for isolated Git and simulated GitHub operations. No smoke test creates a remote. See the [project guide](projects.md) for manual checks. It checks the expected URL, bridge surface, lack of renderer Node globals, in-memory database result, displayed versions and loaded CSS. It does not exercise GPU acceleration, game rendering, account access or human playtests.

## Task workflow regression checks

Run `npm run verify:activity` for [the Phase 8 checks](activity.md#verification). They use a separate Electron profile and local Git repositories.

Run `npm run verify:tasks` for the full suite plus a cold restart and a 200-task walkthrough. See [Tasks and assignments](tasks.md#verification) for the focused commands. The temporary games use the product bridge and the tests supply the answers to native approval prompts.

## Troubleshooting

- **Missing Electron executable** — Confirm npm packages installed and the runtime download is allowed. Run the downloader above and retry. Retain checksum validation.
- **Bridge unavailable** — Launch with `npm run dev` from the root. An ordinary browser cannot load the preload API. Check preload errors and the expected loopback URL before changing any security settings.
- **Stale bundles** — Close dev instances and rerun `npm run verify`. Development and production write to the same output locations.
- **New asset returns 404** — Check the emitted filename against [the protocol allowlist](../src/main/policy.ts). Extend it narrowly with tests. Imported game files need their own future review capability.
