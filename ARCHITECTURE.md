# AI Studio architecture

## Studio Inspiration Library

[Inspiration](docs/inspiration.md) has a dedicated SQLite file in Electron userData and an independent media root. [The store](src/main/inspiration/store.ts) serialises updates, validates classifications and rejects stale writes. [Local storage](src/main/inspiration/storage.ts) resolves IDs against the active root, verifies media copies and switches roots after validation. The catalogue stores relative file names and hashes. A portable backup includes originals and a manifest, excluding game records.

[Desktop integration](src/main/inspiration/desktop.ts) accepts bounded actions from the checked main frame. The preload resolves dropped File objects. The renderer cannot request an arbitrary path. The inspiration scheme accepts a registered ID and streams supported media with byte ranges. The page checks the revision while visible so [Codex imports](scripts/inspiration.mjs) appear without a restart. Gallery canvases hold temporary posters. Cloud synchronisation and provider execution are outside this boundary.

## Dev

[Dev](src/renderer/src/features/DevHeader.tsx) groups Ideas at `/ideas` and the existing Roadmap at `/roadmap`. Neither route requires a game. An idea can reference a phase number. Main verifies new links against local plans. The phase view filters a separate snapshot for backlinks. Only the Markdown plans supply progress. Open plan resolves a known phase to the file on GitHub’s develop branch.

The [Ideas store](src/main/studio/ideas.ts) shares a bounded SQLite setting (`studio:ideas:v1`) between the desktop and the [capture command](docs/codex.md#save-a-dev-idea). Both take a write lock before reading. Desktop writes check a snapshot revision. Category order comes from filtering the saved array and Board further filters by status. The most recent deletion stays in memory for Undo. The store accepts up to 100 categories, 1,000 ideas and 4 MiB of serialized data.

The [bridge](src/shared/ideas.ts) accepts validated commands. Only CLI capture supplies source metadata. Opening a chat accepts an idea ID, resolves the saved UUID in main and constructs a fixed Codex thread URL. Neither the renderer nor imported text supplies an external URL.

## Application navigation

[SessionRouter](src/renderer/src/app/SessionRouter.tsx) supplies React Router with one renderer-only history for links, redirects and keyboard travel. Entries contain internal paths, query selections and route state. Changing the active game resets the trail. No navigation entries are written to disk. The saved workspace page still determines where a game opens.

[Shell](src/renderer/src/app/Shell.tsx) builds the hierarchy separately from history. Mounted pages publish validated selection labels. Editors register whether they have a draft and retain the draft contents locally. Native modal dialogs keep keyboard control while open.

## 10.9 · Verifying the handoff

The [delivery workflow](src/main/tasks/delivery.ts) checks the selected workspace and file metadata asynchronously before the task transaction. Desktop and CLI submissions revalidate the task and report IDs in the write transaction and link only verified paths from those records. Technical approval snapshots the current submission’s paths and review notes in Game Build under the same version change. The activity importer cannot change feature membership.

The [integration checks](docs/studio-verification.md) exercise independent command clients and Electron launches against temporary libraries. Progress writes validate the assignment and capture the resulting revision in one transaction. Progress changes only the last event on the attempt, so the writer can reuse the validated brief. Commands that change assignment data still read the resulting brief. Settings resolves the latest work event before reading its activity timestamp to avoid joining the full report history on every update.

## 10.8 · Local Settings

The single-argument `studio:integration` bridge limits requests to status, diagnostics and typed preferences. The main process checks the active game before and after workspace inspection. SQLite reads open attempts and the last worker report together. Local stop and release actions cannot refresh that timestamp. The manual check adds SQLite quick and foreign key checks, without invoking recovery or a provider.

The desktop saves validated interface defaults under `studio:preferences:v1` in the library. The renderer merges edits made during startup, serializes updates and coalesces quick slider changes. This setting cannot change an assignment or grant execution or approval rights.

## 10.7 · Live views

A [window-scoped monitor](src/main/studio/work-monitor.ts) checks the selected SQLite game every 180 ms for build versions, new activity and session events, and stale sessions. The monitor also checks immediately after a filesystem report. It sends only the game ID and the affected views through the isolated preload. Focus, restore, a changed selection and recovery from a failed read trigger a fresh check. Closing the window disposes the timer.

Views subscribe only while mounted. Task changes refresh the shared build version. Catalog refreshes preserve the current search and ignore old responses. A planning game can display session signals without a local game folder. Imported game paths still require connection checks. No report, animation or notification grants technical approval.

## 10.6 · Operations

SQLite version 26 adds a nullable stop timestamp and a per-task session index. Older command clients must upgrade before reporting. The [controller](src/main/studio/session-control.ts) validates game selection, session, last event and eligibility under the writer lock. Request and release records have no employee credit. A stop request updates the event pointer without refreshing the worker's timestamp or releasing any reservation. The next ordinary command is refused until the coordinator acknowledges the stop or the technical director confirms release. Only the confirmed attempt’s reservations are removed.

Operations uses the [work view](src/main/studio/work-view.ts) for filtered session counts and detailed history. Opening it never starts a process. The historical provider and rehearsal routes remain read-only. See the [local workflow](docs/studio-communication.md#operations-and-stop-requests).

## 10.5 · Task execution

The [work view](src/main/studio/work-view.ts) supplies a bounded projection to `window.studio.workSessions`. The desktop checks the calling frame and selection. The shared service checks the game again while reading SQLite. It returns 25 attempts or 40 events at a time and omits assignment instructions. Each review decision uses its saved status so later decisions never relabel earlier rounds.

The session journal ties delivery reports to the same game, task, owner and open attempt. A matching session ID on an imported activity alone cannot establish that link. Reviewer findings use the normal task review policy. Completion still requires the technical director’s desktop confirmation.

## 10.4 · Employee handoffs

The [employee resolver](src/main/studio/employees.ts) supplies game-specific owner and reviewer identities. The conversation brief uses the instructions for the active role. The owner uses the versions pinned on the assignment and the reviewer uses their own effective skills at handoff. Guidance, membership and the relevant game context contribute to the attempt fingerprint. A changed scope requires explicit release and a fresh session. An earlier 10.3 session without this fingerprint can be inspected and released.

Task history identifies the work origin and employee. Activity uses the Codex source for coordinated and delegated reports and the tool source for manual and external entries. The original session retains the precise origin and role even after a transfer. These are reported credits and cannot establish that a separate process ran.

## 10.3 · Work sessions

SQLite version 25 adds `studio_sessions`, `studio_events` and `studio_reservations`. The [session service](src/main/studio/sessions.ts) uses the command transaction to bind reports to one employee and task, retain the pinned assignment and reserve declared files, Unreal packages and tools. Each session event points to one Activity record. A backup check verifies the session's last event, attribution and reservations. Recovery can release a departed employee's session with an uncredited Activity entry while preserving their original assignment.

An open attempt protects its project from cleanup or removal. Reservations survive silence, interruption and restart. A missing update never triggers a new attempt or unlocks a resource. A confirmed release requires the matching session, last event, original employee and current assignment revision. The [command guide](docs/studio-communication.md) describes how to recover work.

## 10.2 · Local command interface

The [Studio CLI](scripts/studio.mjs) opens the current Windows profile’s existing library. It requires the schema shipped with this checkout. Only the desktop performs upgrades. Read commands use one consistent snapshot. Writes lock the selected assignment, call the shared task and activity stores and commit a retry receipt in one SQLite transaction. Migration 24 adds receipts scoped to a project and cleared on project removal. A command records a reported role, without proving a separate model executed it.

## Phase 10 design

The [communication plan](docs/studio-communication.md) keeps Electron and the local command line on the same project, assignment and SQLite workflow rules. A work session represents one reported attempt. The task owns review and approval. Reports alone cannot change a task stage.

## Chat-led work · Phase 9 handoff

In the [T-001 trial](docs/roadmap/09.10-live-codex.md#chat-led-trial), the active Codex conversation coordinated the assigned owner and reviewer. The coordinator applied the [task workflow](src/main/tasks/store.ts) to the selected game with revision checks and submitted attributed [activity reports](docs/activity.md). The game retained the design file. The task submission referenced its delivery and verification reports.

Reports update the feed and desk poses. A task transition requires a separate action. The existing workflow records those actions as local user changes, and an open Tasks view can require a refresh. No chat-led run is created in Operations. [Phase 10](docs/roadmap/10-ai-orchestration-redesign.md) proposes a supported way to report these changes together while preserving manual approval.

## Phase 9 implementation history

Phase 10.1 retired the launcher, connection probe and simulation controls. The following sections describe the previous system. The desktop only reads legacy attempts. Protocol fixtures under `tests/legacy` cannot launch a provider.

## Orchestration · 9.10

Migration 23 adds a separate live review table with a unique active slot and immutable approved scope. The main process owns one explicitly confirmed Codex App Server text review at a time. It resolves the selected game and employee, validates the reviewed revision and provider preferences and manages the child process. Only bounded status and reviewed output cross the bridge. The rehearsal scheduler cannot start a live turn. Persist attempt identity and unknown outcomes across restarts, and keep the provider trial separate from offline verification.

The desktop launcher first reads configuration on a separate connection with no task input. It converts bounded extension names into per-process disable switches. The review process rechecks the effective configuration before it can request a thread. Saved Codex settings are never edited.

[Historical request builders](tests/legacy/live-protocol.ts) select a process-local permissions profile and an ephemeral thread with isolated tools and no environments. Both configuration reads reject inherited file or network grants. Studio checks the returned profile, empty workspace roots and instruction sources, model, working directory and read-only restrictions before sending the brief. The turn inherits the thread policy. Clients without the required isolation support fail before submission. The former offline protocol check uses the same builders with an isolated local test provider.

## Orchestration · 9.9

The production scheduler retains the two-slot cap. Both planning and transactional reservation check the union of the approved resource keys and surviving reservations. Game archive and removal operations check active ownership inside their write transaction. A disposable test harness exercises 16 simultaneous simulation reservations directly. The recovery check restarts the desktop process and verifies run and review continuity. Diagnostics, saved preferences and rehearsal approval cannot enable live execution. Future usage reporting must preserve the source of each observation and exclude simulations from measured totals.

## Orchestration · 9.8

Migration 22 adds immutable run evidence to the studio database. Run completion records its checks and outcome in the transaction that releases reservations. Desktop startup interrupts unresolved in-process simulations without dispatching work. Recovery verifies the simulation identity, workspace and held resources before closing the attempt. Submission links are scoped to the active task, owner and reviewer. Restored evidence is checked against the original scope.

## Orchestration · 9.7

A single project-scoped timeline reads open and 100 recent rehearsal summaries. It carries no prompts or workspace paths. A separate desk projection admits only started, approved simulation sessions. A manual override remains visible alongside a run. Unknown, overdue and stop-pending sessions keep their reservations.

## Orchestration · 9.6

Migration 21 persists per-attempt workspace manifests and unique reservations for files, Unreal packages and tools. The main process checks the game identity, creates private staging, rechecks eligibility, then atomically reserves each key before acknowledging the simulation. Terminal transitions release leases. Unknown and stop-pending attempts retain them. File checks compare original identities and content before accepting staged results. The application does not apply outputs or run external commands.

## Orchestration · 9.5

The selected project service validates each action and rechecks the reviewed scope before approval. The scheduler admits a stable queue within two studio slots and one per employee. It checks current lead, owner, reviewer, availability, dependencies and reservations. Other games expose only their occupied count. Pause and queue controls apply to the current game.

## Orchestration · 9.4

Migration 20 keeps an immutable brief and assignment snapshot per attempt. A partial unique index enforces one open attempt per task and one reservation per employee. Only the simulated adapter can acknowledge execution. Its session and step IDs stay separate from real provider identifiers. A timeout, stop request and interrupted session have distinct states.

## Orchestration · 9.3

The main process reads the selected task, Game Build, current team, owner preferences and skill library in one SQLite transaction. The preview contains quoted reference text and safe path names. The renderer submits IDs, proposed paths and a revision fingerprint. On copy, main rebuilds the brief, checks blockers and verifies the same revision before writing its own text to the clipboard. No native file, provider or approval operation is attached to this action.

## Orchestration · 9.2

SQLite migration 19 adds employee_runtime. Each revision belongs to a studio identity. Membership, selection, validation and compare-and-save run in one transaction. Reset retains the revision. Delete cascades with the employee. Requests are capability preferences, never permissions.

## Orchestration · 9.1

The window owns a ProviderController. Only the mode persists in SQLite. A check starts the Windows packaged Codex executable from a recognised installation, outside game folders with a reduced environment. Fixed messages read sign-in type and model IDs over bounded stdio. The bridge exposes no provider command, prompt, raw account information or model-turn API.

## Phase 8 · Game activity

Migration 18 adds [activity events, diagnostics and import positions](src/main/activity/schema.ts) in the project library. The [store](src/main/activity/store.ts) checks the selected game inside a transaction. A saved event includes a bounded, versioned payload and a snapshot of the linked task, employee and Game Build IDs. Replaying the same event is safe. Conflicts preserve the original. Replacing a game root resets its import position. The typed `activity` bridge can only read a recent page for the selected game.

The [writer](scripts/activity.mjs) reads a bounded JSON claim from standard input, verifies the manifest and local Git exclusions and appends to an ignored game file. It cannot open the library. The [reader](src/main/activity/reader.ts) reads at most 128 KiB or 128 records at once. It preserves partial lines, skips oversized tails across restarts and tracks file identity, byte offset and a fingerprint in the same transaction as the accepted rows. The task context action exposes confirmed IDs and candidate skills for manual sharing.

The [activity monitor](src/main/activity/monitor.ts) keeps one Chokidar subscription for the selected game. It shares path and file type rules with Game Files. The existing ProjectMonitor still owns registered folder health. The [recorder](src/main/activity/record.ts) rechecks registration and subscription identity in the project service queue, then commits bounded batches. A queued callback cannot write to a different game or a later selection of the same game. File observation reads metadata and records relative paths without guessing an author.

The main process sends only the active game ID after an activity batch commits. Report-only changes use a 25 ms collection window. The reader still commits 128 rows at a time and rechecks selection between pages. It signals the UI after four pages at most, when a page ends after 100 ms, or on exit. The count for alerts covers only accepted events, including earlier pages. The [feed](src/renderer/src/features/activity/feed.ts) re-reads the recent page over the typed bridge and cancels stale responses. A per-game read position in SQLite can only advance to an event stored for that selection. Pausing or inspecting a card suspends the view subscription while the watcher continues recording.

The selected-game [search](src/main/activity/search.ts) binds filters to SQLite parameters. One snapshot covers counts, menus and a page of 50 entries. A sequence cutoff pins subsequent pages while live intake continues. The main process checks alert preferences after commits and limits reminders per game. Notifications use a fixed message without event text or game names.

Exact-event lookups resolve current links from the original game, task and feature references. The renderer gets versioned skill names without any employee prompts. [Task submissions](src/main/tasks/records.ts) can retain up to eight unique report IDs in the existing review JSON. The task transaction and backup reader verify their type, project and task against stored events. A referenced game file is opened separately through Game Files on explicit request. Neither its bytes nor its path grant approval. Reassignment never changes earlier submission links.

The [activity signal query](src/main/activity/signals.ts) rechecks selection and reduces the last five minutes to one newest event per employee, source and session in SQLite. It includes terminal events and returns only IDs, timestamps and activity fields. Above 1,024 recent sessions it reports unavailability. [Reconciliation](src/shared/activity-state.ts) applies manual and demo priority, orders concurrent sessions and schedules the next expiry. Each mounted roster shares a single subscription independent of feed pause. These read-only signals never mutate employee or task state.

In the [Loft](src/renderer/src/features/studio/loft/Loft.tsx), employee IDs join the activity map to occupied desks. The project workspace shares one roster with the office and [Active Workers](src/renderer/src/features/studio/ActiveWorkers.tsx). It reads open sessions through the existing bridge, refreshes on session changes and rechecks freshness at the next expiry. Department counts and worker links use employee IDs. Desk links resolve the current assignment when selected. The [Pixi stage](src/renderer/src/features/studio/loft/stage.ts) redraws only the worker layer for a change of pose. Motion controls never suppress new evidence.

## Phase 7 · Tasks and assignments

Migration 14 adds the [task tables](src/main/tasks/schema.ts). Tasks belong to one Game Build feature in one registered project. Ordered checks, pinned skill versions and historical events are separate rows. Removing the registration cascades to its tasks. The backup and restore checks include the task schema.

The typed `tasks` bridge accepts the selected project ID and a structured action. Main validates the request, queues it with project changes and rechecks the active registration in SQLite. Tasks share Game Build’s version so an older edit cannot bypass a feature move or approval. Task history keeps the feature and milestone names at the time of each event. No operation requires an open Unreal project.

[Assignment suggestions](src/shared/task-matching.ts) use the selected game’s roster, skills and task load. The main process resolves employee names, membership and skill versions again inside the transaction. Revision checks cover Game Build, the team and skills. Active assignments constrain employee removal and department changes. Current employee and project instructions stay in the Skills Library. Task-specific instructions belong to the assignment. Planning never issues agent commands.

Migration 15 adds same-game dependency edges and holds. The renderer and SQLite writer share [workflow rules](src/shared/task-workflow.ts). Recursive queries prevent cycles and append downstream risk events without editing dependent stages. Closed work releases active membership and skill references. Earlier credits remain in the event log.

Migration 16 gives each game and stage a stable card order. Moves reference the next card ID in the full column. The server checks the game version and approved scope, resolves the anchor and commits the stage, order and history together. The Tasks route stores only the page name in workspace preferences. Filtering and the current detail selection are local to the view.

Team and Studio use [employee queues](src/renderer/src/features/team/task-queues.ts) derived from the selected game’s task snapshot. SQLite supplies the current milestone lock with the task. A queue link carries only the selected task, source page and employee ID. Returning to a profile checks current membership. No task state is copied into employee records or animation controls.

[Scope progress](src/shared/task-progress.ts) reads the whole game graph, counting tasks for the selected feature IDs. The desktop confirmation checks this before prompting. SQLite rechecks scope, completion and prerequisite chains in the write transaction. Earlier events and approvals stay intact.

Migration 17 adds optional structured review data to task history. The workflow validates the latest recorded decision and stores the policy, assigned names and local actor. A transition or board move to Completed requires a trusted desktop confirmation. SQLite checks scope and version again before committing. Review entries from earlier versions retain their original text without inferred evidence.

The [plan parser](src/shared/task-plan.ts) expands compact JSON in memory. The existing task bridge accepts only a bounded list of new task fields for one feature. Both ends use [the same field checks](src/shared/task-fields.ts). The main process uses one version increment and transaction for the selected entries. A failure rolls back the entire selection. No model session, remote API or filesystem access is required.

The [restart test](scripts/smoke-task-restart.cjs) opens a temporary profile in two separate Electron processes. The [scale test](scripts/smoke-task-scale.cjs) uses the existing desktop bridge and an isolated library. Both run the built app. Neither exposes a test command to the renderer. Phase 8 can correlate a report with a project and task ID. Only the task workflow changes a stage or records a review decision.

## Phase 6 · Game Build

SQLite migration 12 adds project-owned milestones, features, revisions and references. The renderer sends typed commands via `gameBuild` and receives fresh snapshots. The existing project queue checks the selected ID at execution. SQL mutations check a project-specific version in a transaction. Migration 13 adds template keys, accepted suggestion keys and milestone approval timestamps. Registration creates the [default plan](src/shared/milestone-plan.ts) in the project insert transaction. The upgrade fills missing and untouched starter plans once, preserving both original card IDs and leaving edited plans alone. Planning and disconnected games need no disk access for planning edits. Removing a registration removes its local records, leaving the game folder alone.

Each game has unique template and suggestion keys so moves and renames preserve associations. Only accepted suggestions and the seven initial cards become feature rows. Approve and reopen actions require a native confirmation using main-owned names. SQLite rechecks the selected project, version and milestone before saving. Approved scope is locked until reopened. Independent revisions remain possible.

The [Game Files workspace](docs/game-files.md) joins Game Build links and project-scoped SQLite annotations with the safe catalog by case-folded relative path. Game Build owns versioned edits. The renderer owns folder, view and file selection in the session router. A preview uses only the existing game file capability. Recorded scene markers and dependencies never grant access or imply that Studio parsed Unreal packages.

Game Files uses an explicit inventory refresh under the verified project root. The [catalog](src/main/game-build/catalog.ts) ignores generated, hidden and sensitive locations, rejects redirected and hard-linked files, and rechecks each read. A stored relative reference cannot authorise a file operation. Unlinking removes the feature association and any dependent scene or marker for that feature. Project-wide notes, input relationships, revision history and disk files remain. External folder mappings do not give the inventory additional access.

The asset browser uses validated PNG, JPEG, WAV or self-contained static GLB data only. The GLB reader consumes embedded geometry without fetching dependencies. A matching local GLB provides a Blender preview. The isolated renderer can play a local WAV blob. It releases media URLs and model controls when leaving the file.

Contributions save a current member's identity and name at reporting time. Main verifies optional commit selection against the same recent history used by Source Control. On explicit export with native confirmation, [the handoff writer](src/main/game-build/handoff.ts) creates a new game-local Markdown file. No export overwrites a previous version or publishes changes.

## Local maintenance

The [data command](scripts/data.mjs) opens the existing Windows profile library independently of Electron. [Cleanup](src/main/projects/cleanup.ts) validates scopes, previews on a temporary copy and backs up under a writer lock before applying changes atomically. Seed suppression keys in SQLite preserve intentional employee and template deletions. No maintenance operations cross the renderer bridge.

## Core staffing

Migration 9 backs up older libraries, then schedules a one-time conversion of complete legacy teams in the startup transaction. Stable IDs connect [core instructions and specialist workflows](src/shared/core-skills.ts) to profiles. Blank agent fields are initialised once. Later edits and assignment removals survive restarts. Migration 10 replaces automatic assignment rows with profession links derived from stable employee IDs and factory skill IDs. Only matching version-one specialist definitions receive specialist restrictions. Game overrides stay in the selected membership and never modify reusable skill files. The [core team guide](docs/core-team.md) covers upgrade scope and verification.

## Phase 5 staffing

The [team contract](src/shared/team.ts) connects React to a window-scoped preload method. Electron validates the sender, argument count and selected game inside the project queue. Staffing stays available to plans and disconnected games because no game files are accessed. The [team store](src/main/team/store.ts) validates the payload and checks the active game again inside the SQLite transaction. A successful mutation returns a new snapshot. Any staffing write invalidates older forms across the studio because a shared profile may affect several games.

[Schema version 4](src/main/team/schema.ts) uses UUIDs for employees, memberships, departments, reporting lines, desk assignments and history events. Each employee has one shared identity. Project membership owns the local role, department and allocation. Composite foreign keys keep managers, leads and occupied desks in the same game. Lead references use the employee ID within a project or department. History retains the employee ID and a timestamped description. The renderer receives the directory, active game's roster and its latest 100 events. Project removal cascades staffing records while preserving the shared directory. The team store checks reporting cycles and lead eligibility within each game. Transfers clear the previous department lead if the member held that position.

[Workforce defaults](src/shared/workforce.ts) associate a stable employee ID with a department preset. The database inserts missing profiles without resetting edits, replacing archived employees or assigning them to existing games.

[Overview validation](src/shared/overview.ts) bounds all six fields before any picker or file operation. Migration 5 adds a project-owned overview table to the version 4 staffing schema. Copies of a library from earlier versions can be restored and upgraded. New workspace creation writes a local brief once, separately from the exact Git scaffold.

The read-only `workforce()` bridge returns active profiles and a revision for the creation wizard. [Staffing rules](src/shared/staffing.ts) reserve specialists before filling gaps. [Main process checks](src/main/team/staffing.ts) require one ordered group per preset, unique active employees and a matching revision. The service checks before filesystem work and again within the project insert transaction. Staffing and project records roll back together. Previously created folders remain recoverable if registration fails.

[Appearance](src/shared/appearance.ts) is shared employee data. Migration 6 adds an optional validated JSON value. The existing profile colour supplies garment colour. For profiles without a saved look, the immutable employee ID supplies deterministic defaults. The editor paints the same seated character used by the loft into a local canvas. Pose, facing, zoom and pause are preview state only.

[Seating](src/shared/seating.ts) plans three-desk groups by department and preserves occupied desks during recruitment. The [main process](src/main/team/seating.ts) applies changes in the staffing transaction with revision and uniqueness checks. A one-time library marker records initial placement of existing teams. Camera state is separate and constrained by the highest occupied desk. Team and Loft share a project-keyed loader. The renderer maps only current memberships to saved appearances. An empty map draws vacant desks, while an omitted map activates the project-free demo.

The Team directory and Loft share a profile drawer keyed by employee ID. Route state carries a one-time locate request, resolved against the current game. The history query returns stable IDs, including for renamed employees.

Migration 7 stores a nullable manual status on each membership. Capacity is calculated from current memberships, excluding archived projects. Only the aggregate for other games crosses the desktop bridge. A manual declaration takes precedence over a recent report. The optional demonstration affects only the office. Neither writes activity or usage.

The desktop walkthrough uses an isolated Electron profile, an independent SQLite database and temporary game repositories. The integration fixture checks stale form submissions, route disposal, all four rows and Pixi resource teardown.

Migration 8 adds stable employee agent IDs, immutable skill revisions, studio and employee assignments, membership-scoped overrides and per-game file hashes. A separate skills revision incorporates changes to the team. The selected-game queue serialises picker, review and approval requests. Only the main process derives output paths, recomputes a preview and records successful writes. See [storage](src/main/team/skills.ts), [skill resolution](src/shared/skills.ts) and [package handling](src/main/team/skill-files.ts).

## Phase 2 workspace

[Shell](src/renderer/src/app/Shell.tsx) owns global navigation and the Windows drag region. [Frame](src/renderer/src/app/Frame.tsx) places the history controls and breadcrumb inside the workspace on every page. Sidebars use a native popover at compact widths. Electron keeps the Windows caption controls in the header. React Router uses memory history so internal navigation keeps the trusted document URL unchanged. [Routes](src/renderer/src/app/routes.ts) reserves paths for future features.

The [preferences store](src/renderer/src/app/preferences.ts) saves appearance, workflow and panel preferences through the existing integration bridge. Main validates the base and hex accent and fills in Mineral and Cyan for older records. [Appearance](src/renderer/src/app/Appearance.tsx) keeps previews separate from writes. It applies the [palette](src/renderer/src/app/theme.ts) as CSS properties on the document root, including controls rendered in portals. The [loft artwork](docs/design/studiofeel/attic-studio.png) remains available from Studio. Runtime diagnostics live in Settings.

## Phase 4 studio

[Loft](src/renderer/src/features/studio/loft/Loft.tsx) mounts a private PixiJS canvas stage aligned to the 1672 × 941 room. The no-eval polyfills preserve the desktop CSP. Independent layers draw the weather, lighting, desks, steam, workers and foreground cat. Effects run at up to 30 FPS and character poses at 10 FPS. Visibility, motion settings and playback govern the ticker. Unmount releases the ticker, sprites, textures, sources, canvas and listeners. Camera movement transforms the scene while controls and adjacent panels stay fixed.

The [layout model](src/renderer/src/features/studio/loft/layout.ts) maps logical coordinates and seat IDs into rows. The [validated layout](src/shared/loft.ts) crosses a window-scoped IPC channel for the active game only. Main owns the SQLite settings and deletes those preferences with the registration. The preview without a project is transient. No work states are written to the database.

## Phase 4.5 game workspaces

[ProjectShell](src/renderer/src/app/ProjectShell.tsx) scopes nine pages to the active game. Routes live under `/projects/:projectId` with suffixes `studio`, `team`, `game-build`, `tasks`, `operations`, `activity`, `game-files`, `source-control` and `settings`. The unscoped application roadmap stays at `/roadmap`. The animated office releases its renderer on route changes. Reload and game switching read the destination and sidebar state from SQLite. Older saved inspiration links resolve to Game Build. The [Game Build screen](src/renderer/src/features/game-build/GameBuild.tsx) keeps its project overview alongside the two planning foundations.

The window-scoped [IPC handlers](src/main/projects/desktop.ts) verify the frame and argument count. Main checks the active ID again inside the project queue before repository work. Application-level account and access checks accept no game paths. SQLite migration 3 adds per-game preferences and setup checkpoints with cascading removal. Older file-backed databases get a snapshot before migration. Project setup stores user choices and the next step. The Git repository remains authoritative for the actual connection. Recovery rechecks the destination before repeating a step.

SQLite migration 11 sends obsolete game navigation links back to Studio and resumes unfinished setup at the requested repository step. Existing documents stay untouched. The [Dev Roadmap presentation](src/renderer/src/features/roadmap/Presentation.tsx) reads AI Studio plans only.

The [repository service](src/main/repositories/service.ts) separates local Git inspection from GitHub actions. Only validated operations cross the bridge. Git runs outside the game directory with a fixed argument list and explicit repository root. The [GitHub adapter](src/main/repositories/github.ts) uses GitHub CLI for authentication and fixed HTTPS destinations. Native dialogs confirm remote changes and publication. First publication compares the full committed tree with the expected workspace files and verifies the remote branch afterward. Tests substitute the host adapter while using disposable real local repositories.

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
- The [roadmap bridge](src/shared/studio.ts) exposes `getRoadmap()` and `openRoadmapLink(target)`. The [main service](src/main/roadmap/service.ts) reads plans and local Git metadata from the AI Studio checkout independently of the selected game. It accepts only the repository or a validated phase identifier and constructs fixed GitHub destinations in main. The renderer cannot pass arbitrary URLs or shell commands.
- Return plain data. Keep process handles, filesystem access, SQL, raw IPC, API keys and outbound command selection inside main. Renderer input and imported project text are untrusted.
- The smoke harness disables GPU acceleration for a hidden diagnostic run. Production uses Electron defaults. This check makes no claim about PixiJS or game rendering performance.

## Growing by feature

Keep one package until a second independently released application needs shared code. Add feature folders when the first behaviour exists. Avoid empty layers or placeholder services.

[Project contracts](src/shared/projects.ts) define a closed set of library operations. The [preload](src/preload/index.ts) exposes project actions and a change subscription without exposing IPC channels. The window-scoped handler verifies the frame and argument count. [Validation](src/main/projects/validation.ts) rejects unknown fields, renderer paths and invalid IDs. Native pickers supply locations and cover images. A selected cover becomes a bounded JPEG thumbnail.

The [project service](src/main/projects/service.ts) serializes requests. [SQLite](src/main/projects/database.ts) stores identities, folder mappings, last selection, thumbnails, engine metadata and settings. Connection health is recomputed from disk. The main process owns the SQLite connection, checks migrations and closes resources on exit. A single-instance lock avoids competing editable windows on the same profile.

[Workspace creation](src/main/projects/workspace.ts) uses exclusive folder creation. Filesystem operations cannot roll back together with SQLite. On failure preserve files and report the partial result. The manifest records initial relative paths. Local changes stay in SQLite. Imported games are read in place. Git setup for existing imports requires a separate action.

[ProjectMonitor](src/main/projects/monitor.ts) observes only registered paths of the active project. Chokidar notifications and a periodic stat check invalidate the renderer cache. Queries also reconcile folder and descriptor health on startup, project actions and refresh. No asset replication occurs.

1. Start with the smallest observable outcome and name the owner of the data.
2. Define a narrow request and result. Give expected failures recoverable codes. Log only sanitized diagnostics.
3. Put business rules behind the handler and isolate external systems in adapters. Keep CPU-heavy decoding and bulk indexing off the UI and main event loops.
4. Bind a single preload method. Keep user-interface state local to React or Zustand. Dispose subscriptions, timers and Pixi resources when their owner unmounts.
5. Test the rule and one failure path. Exercise the actual desktop boundary for changes to privileges or startup.

## Data ownership

| Phase | Authority | Invariant |
| --- | --- | --- |
| 03 | Main-owned SQLite database under Electron user data | Project IDs scope records. Version migrations and back up before upgrades. |
| 04–07 | Project, staffing and task records | Camera, selection and animation reflect state. Employee profiles and executing agents have separate identities. |
| 08 | Validated project event exchange and observed filesystem events | Ingest once by event ID. Mark each source. Detach watchers on project switch. |
| 09–10 | Supported provider run records and usage observations | Treat missing capabilities as unavailable. Estimates, allowance units, token counts and charges stay distinct. |
| 11 | Selected conversations and links to game records | Respect project boundaries. Discussion alone cannot approve work. |

The [runtime probe](src/main/runtime.ts) still uses an isolated in-memory query. Game records live in the persistent studio database. See [the roadmap](docs/roadmap/README.md) for gates before enabling each capability.
