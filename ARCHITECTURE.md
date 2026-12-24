# AI Studio architecture

## Phase 2 workspace

[Shell](src/renderer/src/app/Shell.tsx) wraps the Studio and Settings features. React Router uses memory history so internal navigation keeps the trusted document URL unchanged. [Routes](src/renderer/src/app/routes.ts) reserves paths for future features. Only working screens appear in navigation.

The [session store](src/renderer/src/app/preferences.ts) retains panel sizes, visibility and motion preferences across route changes until reload. The [loft artwork](docs/design/studiofeel/attic-studio.png) is a static reference. Replace the preview with the Pixi stage in Phase 4. Runtime diagnostics live in Settings.

## Phase 1 runtime

AI Studio is a single local Electron application with three separately bundled execution contexts. Each has one entry point. Shared contracts are compiled into their consumers. The desktop app can start independently of Codex and Unreal.

```text
React renderer                   Isolated preload              Electron main
Runtime.tsx                      index.ts                      index.ts
  │                                 │                             │
  ├─ window.studio.getRuntime() ───►├─ invoke('studio:runtime') ─►├─ verify window, frame, arguments
  │                                 │                             ├─ read process.versions
  │                                 │                             ├─ query :memory: SQLite and close
  └─ render RuntimeInfo ◄───────────┴─ plain result ◄─────────────┘
```

[The contract](src/shared/studio.ts) is the public API. [The smoke harness](scripts/smoke.cjs) drives the real renderer and checks that it receives the runtime versions without ambient Node access.

| Area | Owns | Dependency direction |
| --- | --- | --- |
| [Main](src/main/index.ts) | Window lifecycle, trusted source, native resources and IPC handlers | Electron, Node, main services and shared code |
| [Preload](src/preload/index.ts) | A small typed bridge published via `contextBridge` | Restricted Electron APIs and shared contracts |
| [Renderer](src/renderer/src/App.tsx) | React, CSS, accessibility, pending and error states | UI libraries, shared contracts and the bridge |
| [Shared](src/shared/studio.ts) | Transport types, channel names and future pure rules | Platform-independent code only |
| [Tests](tests/desktop.test.ts) | Policy, data checks, documentation and skill integrity | Production modules without launching Electron |

ESLint guards static imports. Separate TypeScript settings help catch accidental use of desktop globals in the renderer. Runtime enforcement comes from the sandbox, isolated context and main-process policy.

## Trust model

- A built window loads `studio://app/index.html`. The protocol accepts GET requests for the entry point and a bounded set of flat assets. Game assets and project paths are outside this scheme.
- The development server binds to IPv4 loopback. Development allows the React refresh preamble, hot styles and local WebSocket connection. The built page uses the stricter [HTML policy](src/renderer/index.html). The production bundle discards the development URL override.
- The window denies unsolicited navigation, redirects, popups and permission grants. Node integration and webviews are off. Never turn off the sandbox to resolve an integration issue.
- Handlers belong to one window's `webContents.ipc`. [Request policy](src/main/policy.ts) verifies the current top frame, expected page and zero arguments before runtime access. For a future input-bearing call, validate its schema, size, project membership and authorization in main.
- Return plain data. Keep process handles, filesystem access, SQL, raw IPC, API keys and outbound command selection inside main. Renderer input and imported project text are untrusted.
- The smoke harness disables GPU acceleration for a hidden diagnostic run. Production uses Electron defaults. This check makes no claim about PixiJS or game rendering performance.

## Growing by feature

Keep one package until a second independently released application needs shared code. Add feature folders when the first behaviour exists. Avoid empty layers or placeholder services.

For example, adding project registration in [Phase 3](docs/roadmap/03-projects.md) would introduce a shared project summary, a main operation using a native picker, a repository implementation and a renderer project selector. The bridge would expose a capability such as `pickProject()`. The renderer would receive a stable project ID and display metadata. Later operations resolve IDs against main-owned roots.

1. Start with the smallest observable outcome and name the owner of the data.
2. Define a narrow request and result. Give expected failures recoverable codes. Log only sanitized diagnostics.
3. Put business rules behind the handler and isolate external systems in adapters. Keep CPU-heavy decoding and bulk indexing off the UI and main event loops.
4. Bind a single preload method. Keep user-interface state local to React or Zustand. Dispose subscriptions, timers and Pixi resources when their owner unmounts.
5. Test the rule and one failure path. Exercise the actual desktop boundary for changes to privileges or startup.

## Planned data ownership

| Phase | Authority | Invariant |
| --- | --- | --- |
| 03 | Main-owned SQLite database under Electron user data | Project IDs scope records. Version migrations and back up before upgrades. |
| 04–06 | Project, staffing and task records | Camera, selection and animation reflect state. Employee profiles and executing agents have separate identities. |
| 07 | Validated project event exchange and observed filesystem events | Ingest once by event ID. Mark each source. Detach watchers on project switch. |
| 08–09 | Supported provider run records and usage observations | Treat missing capabilities as unavailable. Estimates, allowance units, token counts and charges stay distinct. |
| 10–11 | Asset revisions, build output and technical director decisions | Bind reviews to revisions. Track build outcome separately from manual playtest results. |

These integrations have no active connections in Phase 1. The only database is the short-lived [runtime probe](src/main/runtime.ts). See [the roadmap](docs/roadmap/README.md) for gates before enabling each capability.
