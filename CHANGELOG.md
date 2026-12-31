# Change history

## Game Files redesign

- Restore verified links and approved revision history for a single empty legacy feature with a preview and checked backup.
- Prioritise Unreal files in each feature or pack. Open linked models, renders and exports with **View source files**, and keep the saved scene visible after reload.
- Warn during technical approval when reported files are missing from the task’s feature. Keep approval available while offline.
- Record the approved submission, reviewer findings, technical decision and linked paths in the Game Build timeline.
- Link verified delivery files and previews to their feature on desktop or Codex submission. Keep missing outputs visible in the original evidence.

- Open the [Game Files workspace](docs/game-files.md) on a feature or reusable pack. Follow a shared selection through the folder explorer, scene inspector, connection map and actual project tree. Find the original inventory views under Project tools.
- Record purpose, rationale, confirmed starter content, explicit inputs and markers on a linked reference image in SQLite. Preserve on-disk Unreal files and approved work.

## Slate themes

- Give Studio, Projects, Inspiration, Dev and Settings a continuous slate frame. Move the breadcrumb into the rounded workspace and keep Windows controls in the navigation row.
- Start with Mineral and Cyan. Preview four bases, twelve accents and a custom colour in [Appearance](docs/appearance.md). Apply a choice across games or cancel without saving.
- Use the compact navigation menu on smaller windows. Find recent projects, moodboards, idea categories and Settings sections in their sidebars.

## Inspiration Library

- Retire Art Direction from the category picker and grid, leaving 16 categories. Keep other classifications when opening older libraries and backups. Use General Inspiration when Art Direction was the only category.

- Move style browsing into Categories. Combine a whole family or individual art style with an optional theme across the cards and their galleries.

- Browse category cards with icons, descriptions and live counts. Open a category to search its references or add new ones with the category preselected.

- 14.1 Add global navigation and the art direction vocabulary.

- 14.2 Persist studio references and collection memberships in a dedicated SQLite catalogue.

- 14.3 Verify external media storage and portable library moves, backups and restoration.

- 14.4 Connect native imports, streaming previews and Settings through the isolated bridge.

- 14.5 Browse adaptive posters and open stills, GIFs and video in the media viewer.

- 14.6 Organise media into moodboards with searchable classifications, notes and favourites.

- 14.7 Explore visual styles and thematic aesthetics and classify artwork on import.

- 14.8 Prepare creative briefs and import completed Codex artwork into the open studio library.

- 14.9 Verify the library with a project-free Electron walkthrough and document recovery.

## Studio redesign

- Fixed unread Studio feed entries extending the application window with blank scroll space.

- Keep the department strip within compact windows. Desktop tests exercise panel persistence, desk links, live progress, attention states and project isolation.
- Jump from a worker to their desk, profile, task or operation. Department activity counts follow the same live sessions as the worker list.
- Remember worker and feed visibility independently. The playtest checklist starts collapsed for new profiles. Existing preferences are preserved.
- Added a project-scoped Active Workers list using open work sessions, with blocked, interrupted, stale and stop-pending attempts grouped separately.
- Keep all project departments in one scrollable strip. Arrows follow occupied desk groups across every row.
- Size the office automatically from assigned desks and manage seating from Team. Preserve saved desk assignments when rows change.
- Removed the reference image, playback, simulated pose and zoom buttons. Use the wheel or keyboard to zoom. Studio respects system and application motion preferences.

## Studio camera prototype

- The Studio arrows and keyboard now pan across adjoining rows. Moving beyond the final group returns the camera to the beginning. Paused and reduced-motion views switch immediately.

## Dev

- **Dev → Ideas** collects suggestions across games. Add a title, create categories and rank cards by dragging or using the arrow keys on a grip. Board and List share one local collection. Undo restores the last deletion while Ideas stays open.
- Ask Codex to [save an idea](docs/codex.md#save-a-dev-idea) with a summary, rationale and source. Open the original local chat when available or find it by title and date.
- **Dev → Roadmap** retains phase links, plans and exit checks. Follow an optional link in either direction without changing progress.

### Acceptance checks

- The Electron check waits for repository, plan and branch links to resolve and verifies each GitHub destination.
- Run `npm test` for capture receipts, rejected input, source destinations, concurrent writes, game switching, restart persistence and unchanged phase checks.
- After building, run `npm run smoke` for quick entry, category creation and filtering, keyboard and drag ranking, editing, List, Undo, round-trip links and comparison with the local roadmap files.
- For a live chat check, explicitly save a suggestion from a local Codex thread and use **Open chat** in the idea. Confirm that the original conversation opens.

## App navigation

- The shared header keeps branding, workspace links and the project switcher on top. A slim second row holds Back, Forward and a clickable path. Use Alt+Left and Alt+Right to revisit screens. Narrow windows group intermediate links under **Show parent locations**.
- Back follows the route you took. Opening a task from Activity and choosing **Tasks** instead takes you to the task list. Switching games starts a fresh history.
- Editors with unsaved changes ask before leaving. Missing tasks return to the list and removed projects drop out of history.

## Operations · Session outcomes

- Operations and Tasks show 100% for finished owner sessions and the decision for each completed review. A review that closes without a decision is labelled **No decision**.
- Interrupted and cancelled sessions keep their last reported progress. Expanded reports preserve the original percentages. Task approval remains separate.

## Phase 10.9 · Integration Testing

- Verify migration, concurrent clients, interruption and review across three Electron launches. Keep dependent work blocked until a human approves.
- Add `npm run verify:chat` and [repeatable measurements](docs/studio-verification.md) for 1,000 sessions and 10,500 reports. Reduce the work needed to read the latest report and record progress.

## Phase 10.8 · Settings Redesign

- Show library availability, workspace health, open attempts, last report time and explicit diagnostic results separately. Link to Team and Skills Library.
- Save workspace and workflow defaults in SQLite. Keep execution and approval outside the settings interface.

## Phase 10.7 · Live Studio Integration

- Added scoped SQLite notifications for Tasks, Activity, Operations, employee desks, Game Build and Game Files. Live views keep open reports and protect unsaved edits.

## Phase 10.6 · Operations Redesign

- Replaced the history-only Operations page with searchable sessions, attention and status filters, evidence and links to tasks and employee desks. Historical provider reviews and rehearsals remain separate.
- Added durable stop requests, explicit acknowledgement and confirmed recovery without advancing the task. SQLite v26 protects pending requests against outdated command clients.

## Phase 10.5 · Task Execution

- Added expandable task sessions with progress, evidence, file and feature links, skills and round-specific review outcomes. Limited CLI submissions to current owner evidence. Approval remains a desktop action.

## Phase 10.4 · Employee Orchestration

- Added separate owner and reviewer instructions, recorded skill versions, reported work origins and immutable credit on each attempt.

## Phase 10.3 · Work Sessions

- Added work sessions for assigned owners and reviewers, scoped reports, exclusive employee, tool and declared path reservations, stale detection and explicit recovery.
- Preserved original assignment details after a transfer and protected games with open sessions against cleanup and removal. See the [command and testing guide](docs/studio-communication.md).

## Phase 10.2 · Studio Communication

- Added the [Studio CLI](docs/studio-communication.md) with project-scoped context and reporting commands, a shared task workflow and SQLite receipts for safe retries. Technical approval stays in the desktop.

## Phase 10.1 · Architecture Cleanup

- Retired provider launch, diagnostics, model settings and rehearsal scheduling from the desktop. Operations retains historical data and assigned tasks retain manual handoff. Moved simulation and protocol fixtures to test support.

## Phase 10 · AI Orchestration Redesign

- Planned [nine subphases](docs/roadmap/10-ai-orchestration-redesign.md) on `phase-ten`. The first batch covers cleanup, communication and session recovery.

## Phase 9 complete · Chat-led handoff

- Closed Phase 9 under the revised workflow. The [authorised T-001 trial](docs/roadmap/09.10-live-codex.md#chat-led-trial) produced nine activity reports, a design submission and an independent review. The technical director retained final approval.
- Documented the later App Server retry. A turn was recorded but no design was delivered. Live provider readiness and usage remain unverified.
- Scheduled [AI Orchestration Redesign](docs/roadmap/10-ai-orchestration-redesign.md) for Phase 10. Usage, Codex Conversations and Windows release move to Phases 11–13. This change updates the plan only.

## Phase 9.10 · Live Codex integration

- Reproduced the second trial’s start rejection offline. Replaced the retired per-turn read-access field with a verified, tool-free thread and a named permissions profile. Added `npm run test:codex-offline` to check the Windows App Server against a local fixture before requesting a live review.
- Recorded the interrupted Maya Chen trial and added safe diagnostics for future failures before a turn is acknowledged. Uncertain reviews keep their slot.
- Added support for the packaged client’s host skill switch and standard ChatGPT service route. Disable inherited extensions and notifications for the review process and recheck the resulting configuration.
- Added a separately confirmed, one-turn Codex text review for an assigned employee. Studio uses the reviewed brief and pinned skills. Results remain advisory and all game files stay outside the requested scope.
- Added SQLite migration 23 for live review records, single-slot ownership, stop handling, interrupted-session recovery and activity across Operations, the studio, the employee and task.
- Added two-digit subphase support, mock protocol tests and an offline Electron review walkthrough. Real provider readiness remains unverified.

## Phase 9.9 · Integration and handoff

- Blocked game removal and archiving during unresolved sessions. A missing reservation cannot free a tool or file that the active scope still holds.
- Added multi-game rehearsal load tests and a two-launch recovery walkthrough. The full orchestration check now includes task and activity stress tests. Documented timing results, provider limits and the Phase 10 handoff. A real trial requires separate authorisation.

## Phase 9.8 · Delivery and recovery

- Preserved partial deliveries and prior attempts, protected interrupted sessions until reconciliation, and added optional rehearsal links to independent task review.

## Phase 9.7 · Live studio integration

- Linked rehearsal state to Operations, the owner’s desk, the studio feed, task details and employee Runs. Follow an owner across floors or see an unseated status.

## Phase 9.6 · Workspace and tool control

- Isolated approved rehearsal inputs, reserved overlapping resources in SQLite, and added original-file conflict checks. No game write or tool launch is available.

## Phase 9.5 · Scheduler and delegation

- Added Operations with explicit rehearsal proposals, batch review, queue controls, lead routing and cross-game capacity limits.

## Phase 9.4 · Agent runs and persistence

- Added rehearsal proposals, versioned scope, approval and ordered SQLite run history.

## Phase 9.3 · Execution briefs

- Added execution brief previews for assigned tasks with exact skill versions, edited scope checks and a guarded manual clipboard action.

## Phase 9.2 · Employee runtime profiles

- Added studio-wide employee runtime preferences to Skills & agent with versioned saves, reset and effective manual restrictions.

## Phase 9.1 · Provider foundation

- Added Settings → Agent handoff, a disabled default, manual mode and a cancellable Codex metadata check.

## Phase 9 · Plan

- Added nine orchestration briefs and linked the prerequisites, delivery batches and exit checks in Dev Roadmap.

## Phase 8.9 · Integration and handoff

- Reduced repeated desk and feed refreshes during large imports while preserving alert coverage and individual SQLite commits.
- Completed all nine Codex activity subphases. Added repeatable checks for desk response time, concurrent reports, three-game isolation, evidence links and interrupted writes across two Electron launches. Published manual checks and the execution handoff.

## Phase 8.8 · Animated office activity

- Drive five worker poses and matching pixel indicators from reports. Follow an employee across desk and floor changes, including unseated staff.

## Phase 8.7 · Employee activity

- Show reported, idle, unavailable and manual activity on employee cards and profiles. Expire reports after five minutes without modifying assignments or capacity.

## Phase 8.6 · Task and delivery evidence

- Added task and employee report history, links to related work, versioned skills and safe previews. Attach reports explicitly when submitting a task for internal review.

## Phase 8.5 · Activity workspace

- Added a game Activity page with date and assignment filters, stable history pages, counts for items needing attention and optional private desktop alerts.

## Phase 8.4 · Studio feed

- The Studio feed shows recent work, who reported it and when it arrived. Pause the list, inspect individual saves and mark a game read without interrupting capture.

## Phase 8.3 · File monitoring

- Selected games now record observed file changes. Managed workspaces also import explicit reports and resume after interruption. Run `npm run verify:activity` for the integrated desktop check.

## Phase 8.2 · Codex reporting

- Added the managed-game reporting command, task context copy action, four reporting workflows and a recoverable JSONL reader. See the [activity guide](docs/activity.md).

## Phase 8.1 · Activity database

- Added bounded, per-game SQLite activity history and a read-only desktop connection. Reports and observations have separate validation. Neither changes tasks or approvals.

## Phase 8 · Plan

- Split [Codex activity](docs/roadmap/08-codex-activity.md) into nine subphases on `phase-eight`. The first batch covers game history, local reporting and automatic monitoring.

## Phase 7.9 · Integration and handoff

- Completed Phase 7 with repeatable checks for a full Electron restart, SQLite backup recovery, revision credits and a 200-task board. Run `npm run verify:tasks` for the [integrated checks](docs/tasks.md#verification).

## Phase 7.8 · Reviews and Codex planning

- Added a Reviews queue, delivery evidence, feedback and desktop confirmation of completed work. Preview a pasted Codex plan and save selected tasks in one transaction.

## Phase 7.7 · Feature and milestone progress

- Show separate counts for completed features and required tasks. Block new completion and approval decisions while required work or its prerequisites remain open.

## Phase 7.6 · Employee queues and office

- Linked the employee queue to the office and Team. Show separate assignment and review lists, estimated effort and capacity warnings. Restore the same employee when returning from Tasks.

## Phase 7.5 · Task workspace and Kanban

- Added a project Tasks page with Overview, Board and List views. Move cards with drag and drop or keyboard controls, filter work across features and resume saved column order.

## Phase 7.4 · Dependencies and workflow

- Added project-local prerequisites, holds, manual review stages, rejection and reopening with history and downstream risk warnings. SQLite migration 15 preserves existing plans.

## Phase 7.3 · Employee assignments and skills

- Assign feature tasks to active owners and separate reviewers. Review skill versions, project guidance and workload warnings. Preserve assignment credits and protect active plans during employee, team and skill changes. See [the task guide](docs/tasks.md).

## Phase 7.2 · Task creation and editing

- Plan feature work with numbered tasks, priority, dates, optional estimates, subtasks, acceptance criteria and an event history. Manual milestone review warns before locking open plans.

## Phase 7.1 · SQLite task storage

- Added version 14 migration and backup checks, project-owned tasks and a selected-game desktop read. Existing libraries begin with no assigned work.

## Dev Roadmap update

- Removed the planned Assets and reviews and Unreal playtesting phases. Scheduled [Codex Conversations](docs/roadmap/12-codex-conversations.md) for Phase 11 and moved Windows release to Phase 12. Existing app features are unchanged.

## Phase 6 · Default game milestones and approval

- New and untouched games start with eight milestones from Concept & Planning through Release. Edited plans retain their structure. SQLite migration 13 backs up older databases before upgrading.
- Seven planning cards start as Planned. Add any of the 48 later suggestions individually or all remaining for the selected milestone. Renaming or moving a suggested card preserves its identity.
- Finishing all cards makes a milestone ready for review. Confirm approval to count it as complete and lock its scope. Reopen to edit it. Independent fixes remain available and exported handoffs show current approval timestamps. See the [milestone guide](docs/game-build.md#default-milestones-and-approval).

## Phase 6.9 · Integration and handoff

- Verified the complete Game Build and Game Files workflow in development and production. Added a [repeatable test guide](docs/game-build.md) and a populated project test that covers all ten disciplines.

## Phase 6.8 · Git and employee contributions

- Credit a current project employee, associate a verified recent game commit and export a readable game-local handoff after confirmation. SQLite retains the original attribution.

## Phase 6.7 · Asset gallery and previews

- Browse project assets, preview PNG, JPEG and WAV files, and orbit static GLB geometry. Blender sources use a matching sibling GLB export.

## Phase 6.6 · Decisions and game logic

- Read game specifications, inspect gameplay code and follow decisions from revisions to their affected files. Game logic identifies likely Blueprint packages by filename and leaves inspection to Unreal.

## Phase 6.5 · Game Files and Unreal structure

- Added the Game Files sidebar page, project guide, searchable tree and feature references. Refresh scans supported files inside the selected workspace. Unlinking never deletes a source file.

## Phase 6.4 · Project overview and categories

- Added a project-wide overview, category browser and feature filters. Independent revisions remain visible after a feature moves. Use npm run smoke:game after building to exercise these views in a disposable project.

## Phase 6.3 · Project timeline

- Record immutable revisions with a decision, work type and verification notes from a feature. Browse the project timeline, including changes outside milestones.

## Phase 6.2 · Milestones and feature cards

- Create, edit and reorder milestones and features, move work between milestones and keep standalone work separately. Pinned planning cards retain access to Project Settings.

## Phase 6.1 · SQLite storage

- Added transactional, versioned SQLite storage for per-game milestones, features, revisions and references. Keep planning records through linking and reload.

## Phase 6 · Game Build screen

- Replaced Inspiration & Thoughts with Game Build. Expand the two Concept & Planning cards to review the selected game's art and gameplay details. Existing game folders stay unchanged.
- Moved Tasks and assignments through Windows release to Phases 7–13.

## Simpler game workspaces

- Removed game phases and roadmap setup, navigation, editing and generated plans. New game repositories default to `develop`. Existing game files and AI Studio's Dev Roadmap remain available.

## Core team and VFX

- Added 130 permanent profession workflows for 16 employees. Filter the library by category and discipline, assign specialists when needed and keep game direction separate. Version 10 retires the previous automatic links after backup.
- Consolidated the starter roster into eight pairs. Both members join by default, including Felix in Technical Art & VFX. Added 32 specialist skills, saved role instructions and a Blender mesh preflight. See the [upgrade notes](docs/core-team.md).

## Studio data cleanup

- Added command-line previews, automatic backups and scoped cleanup for test data, with separate empty and factory resets. Intentional starter removals persist until restored.

## 5.9 · Skills Library and agent identities

- Added a versioned Skills Library, employee definitions and game-specific guidance. Preview and approve selected handoffs locally or copy a manual brief.

## 5.8 · Integration and verification

- Added an integrated team walkthrough for stale edits, project changes, all 48 desks, overflow and resource cleanup.

## 5.7 · Capacity and status

- See free capacity and overloads across games. Manual status labels and poses stay separate from simulated work and runtime activity.

## 5.6 · Profiles and camera navigation

- Open the same employee profile from Team or Studio. Locate a seated colleague or choose a desk for an unseated member.

## 5.5 · Project seating

- Connected the animated office to the selected game's employees, appearances and departments. Empty desks have unoccupied chairs and dark screens. Only the project-free demo uses sample workers.
- Added a keyboard-accessible seating roster, manual moves, automatic arrangement with review, per-game camera safeguards and unseated filtering for teams beyond 48 desks.

## 5.4 · Pixel-art appearance editor

- Added shared employee looks for the directory, staffing preview and departments. Compare a live seated preview with the portrait and save one appearance across games.
- Added database upgrade and recovery tests. Preview controls never change staffing or invoke an agent.

## Phase 5 · Automatic project staffing

- All new games start with twelve staffed departments. Review the roster in step three, resize teams or promote a different lead. Existing projects can fill missing departments on request.

## Phase 5 · Game overview

- Combined Unreal selection with project details. Step two captures the creative brief. Settings supports edits and copying the latest Codex context.

## Phase 5 · Shared workforce

- Added two editable employees for each of the 12 department presets. Recruit staff from the project team or create a custom employee.

## 5.3 · Departments and leads

- Added editable department presets and custom departments, project and department leads, reporting lines, allocation and assignment history per game.
- Added tests for transfers, lead eligibility and reporting cycles, plus an eight-person Electron walkthrough.

## 5.2 · Employee directory

- Added a Team workspace with searchable cards and list views, filters, pixel portraits and a five-step creation flow. Employees can be recruited across games, removed from one roster or archived studio-wide.
- Added an isolated Electron walkthrough covering two project rosters, reload and profile changes.

## 5.1 · Staffing foundation

- Added version 4 of the SQLite library, a pre-upgrade snapshot, team identity and membership records, and transactional project-scoped staffing requests.
- Added `npm run test:team` for the isolated staffing tests.

## Roadmap branch inheritance

- Dev Roadmap and Game Roadmap subphases can share a parent branch or use their own. Phase 5.1–5.9 follow `phase-five`. Phase 4.5 retains `phase-four-five`.

## Roadmap navigation

- Grouped subphases .1–.9 under their numbered parent on both roadmaps. Each keeps its own status, branch and checklist.
- Added **New subphase** for games. Moving a parent keeps the group together. Moving a child reorders it among siblings.

## Phase 4.5 · Game workspaces

- Added five project pages, a collapsible sidebar and a game switcher. SQLite restores navigation per game and records incomplete setup.
- Added a five-step wizard for new workspaces, imports and planning records. GitHub creation, linking and first publication each have explicit review steps.
- Added editable Markdown roadmaps for individual games, with an empty start, an Unreal template or a Codex planning brief. The app's Dev Roadmap stays read-only and accepts intermediate phases.
- Added local branch comparisons, commit history, working changes, Git LFS checks and GitHub links. See the [project guide](docs/projects.md) and [Phase 4.5 acceptance record](docs/roadmap/04.5-workspaces.md).

## Phase 4 · Animated studio

- Expanded the attic into four groups of three. Added team cycling, selectable desks, camera controls, keyboard navigation and preview rows for up to 48 seats.
- Added department-specific workstation art and a sleeping cat. The preview uses simulated states. Projects open with idle workers.
- Saved camera and seating choices per project in SQLite. Added layout, persistence and Electron resource cleanup tests.

## Phase 4 · Desk prototype

- Added a three-person simulated studio with falling rain, droplets on the skylights, hot coffee and individual typing, mouse and review animations.
- Added playback and expansion controls. The original attic reference remains accessible.
- Added motion tests and Electron pixel checks. The wider office awaits review.

## Phase 3 · Local review

- Added a studio-wide Roadmap page with phase progress, checklist filters, deliverables and GitHub links. It reloads local plans and Git references independently of the selected game.
- Added `npm run test:roadmap` and desktop checks for progress totals, branch destinations, filtering, refresh and compact navigation.
- Added the SQLite project library, persistent selection, editing, covers, archive, restore and removal of registrations while preserving game files.
- Added planning records, independent game workspaces with Git history, and native Unreal project linking. Studio checks registered paths and supports explicit relinking.
- Added storage settings, library backups and recovery into a new database. See the [project guide](docs/projects.md) for instructions and repeatable tests.
- Added 27 project tests and expanded Electron checks to exercise the library with an isolated profile.

## Phase 2 · Local review

- Added separate Studio and Settings routes, a static loft preview and an accessible artwork dialog.
- Added adjustable, collapsible feed and checklist panels, responsive stacking and session preferences.
- Moved runtime diagnostics to Settings. Expanded desktop smoke coverage to include navigation, keyboard input and resizing.

## 0.1.0 · Phase 1 foundation

- Scaffolded a Windows Electron app with strict TypeScript, React, Tailwind, shadcn/ui configuration and a local Button.
- Added a sandboxed preload bridge, window-scoped runtime check and in-memory SQLite probe.
- Added the locked dependencies for office rendering, UI state and project watching. These features remain inactive.
- Added static checks, Vitest, production and development desktop smoke tests and an optional startup capture.
- Added scoped agent instructions, three Codex skills, architecture guidance, the studio concept and twelve phase plans.

This is a source milestone. No installer or Unreal project changes are included.
