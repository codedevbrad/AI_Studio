# AI Studio development roadmap

AI Studio is a Windows desktop companion for Unreal Engine. The creative director coordinates the work through Codex. The technical director selects projects, reviews changes and runs playtests in Unreal. The studio shows the work and records decisions. Game rendering, embedded streaming and automatic game launches are outside this plan.

## Release sequence

Each row links to a delivery plan. **Current** identifies the active scope. **Planned** describes future work. Mark a phase **Complete** once its exit checks pass and the change log records what shipped.

| Phase | Outcome | Depends on | Status | Branch |
| --- | --- | --- | --- | --- |
| [01 · Foundation](01-foundation.md) | A reproducible Electron app with process boundaries and project guidance | — | Complete | `phase-one` |
| [02 · Application shell](02-application-shell.md) | Accessible navigation, studio layout and visual system | 01 | Complete | `phase-two` |
| [03 · Projects and persistence](03-projects.md) | Local database, independent Unreal projects and the studio roadmap | 01, 02 | Complete | `phase-three` |
| [04 · Animated studio](04-animated-studio.md) | Expandable pixel-art office with camera controls | 02, 03 | Complete | `phase-four` |
| [04.5 · Project workspaces](04.5-workspaces.md) | Project navigation, setup recovery and source control | 01–04 | Complete | `phase-four-five` |
| [05 · Team management](05-team.md) | Shared workforce, game overview, automatic staffing, animated desks and Skills Library | 03, 04, 04.5 | Complete | `phase-five` |
| [05.1 · Data model and architecture](05.1-foundation.md) | Keep shared employee identities separate from each game’s staffing decisions. | 03, 04, 04.5 | Complete | Inherit |
| [05.2 · Employee directory](05.2-employees.md) | Recruit a shared employee into a game without duplicating their identity. | 05.1 | Complete | Inherit |
| [05.3 · Departments and leads](05.3-departments.md) | Give each game its own departments, reporting structure and leadership. | 05.2 | Complete | Inherit |
| [05.4 · Pixel-art appearance editor](05.4-appearance.md) | Make each employee recognisable in the directory and the animated attic. | 05.2 | Complete | Inherit |
| [05.5 · Seating and studio integration](05.5-seating.md) | Show the selected game’s actual team at their assigned desks in the animated loft. | 05.3, 05.4 | Complete | Inherit |
| [05.6 · Profiles and camera navigation](05.6-profiles.md) | Reach the same employee profile from the Team screen or an animated desk. | 05.5 | Complete | Inherit |
| [05.7 · Capacity and status](05.7-capacity.md) | Show planned workload across games and distinguish it from observed agent activity. | 05.3, 05.6 | Complete | Inherit |
| [05.8 · Integration and verification](05.8-verification.md) | Verify the complete staffing workflow in Electron and document repeatable acceptance checks. | 05.1–05.7 | Complete | Inherit |
| [05.9 · Skills Library and agent identities](05.9-skills.md) | Give employees reusable expertise across games and apply each game’s instructions only within its own workspace. | 05.1, 05.2, 05.3, 05.6 | Complete | Inherit |
| [06 · Game Build](06-game-build.md) | Game Build, project history and Game Files | 03, 04.5, 05 | Complete | `phase-six` |
| [06.1 · SQLite storage](06.1-storage.md) | Persist each game’s milestones, features and stable identities in the studio database. | 03, 04.5, 05 | Complete | Inherit |
| [06.2 · Milestones and feature cards](06.2-milestones.md) | Eight default milestones, planning cards, optional suggestions and approval. | 06.1 | Complete | Inherit |
| [06.3 · Project timeline](06.3-timeline.md) | Record changes with explanations, owners, checks and milestone context at the time of the change. | 06.2 | Complete | Inherit |
| [06.4 · Project overview and categories](06.4-categories.md) | Show the whole game, its current work and ten permanent disciplines. | 06.3 | Complete | Inherit |
| [06.5 · Game Files and Unreal structure](06.5-files.md) | Explore the registered game’s relevant content from a separate project page. | 06.4 | Complete | Inherit |
| [06.6 · Decisions and game logic](06.6-decisions.md) | Connect design and engineering decisions to the files, features and revisions they explain. | 06.5 | Complete | Inherit |
| [06.7 · Asset gallery and previews](06.7-previews.md) | Review game assets and their source locations inside the project. | 06.6 | Complete | Inherit |
| [06.8 · Git and employee contributions](06.8-history.md) | Relate reported work to real staff identities and local repository evidence. | 06.7 | Complete | Inherit |
| [06.9 · Integration and handoff](06.9-verification.md) | Prove the complete workflow in isolated projects and publish repeatable checks. | 06.8 | Complete | Inherit |
| [07 · Tasks and assignments](07-tasks.md) | Work queues, dependencies, approvals and milestones | 03, 05, 06 | Complete | `phase-seven` |
| [07.1 · SQLite task storage](07.1-storage.md) | Persist task records and history against existing projects and features. | 03, 05, 06 | Complete | Inherit |
| [07.2 · Task creation and editing](07.2-editor.md) | Plan work from a Game Build feature, including independent work. | 07.1 | Complete | Inherit |
| [07.3 · Employee assignments and skills](07.3-assignments.md) | Choose an owner and reviewer with visible skill matches and workload warnings. | 07.2 | Complete | Inherit |
| [07.4 · Dependencies and workflow](07.4-workflow.md) | Enforce task transitions, dependencies, blockers and reasons. | 07.3 | Complete | Inherit |
| [07.5 · Task workspace and Kanban](07.5-board.md) | Open Tasks from the game sidebar and organise work in overview, board and list views. | 07.4 | Complete | Inherit |
| [07.6 · Employee queues and office](07.6-queues.md) | Show assignments, reviews and capacity from Team and the animated office. | 07.5 | Complete | Inherit |
| [07.7 · Feature and milestone progress](07.7-progress.md) | Summarise tasks on features and milestones while preserving independent work. | 07.6 | Complete | Inherit |
| [07.8 · Reviews and Codex planning](07.8-reviews.md) | Review evidence, request changes and preview proposed task plans. | 07.7 | Complete | Inherit |
| [07.9 · Integration and handoff](07.9-verification.md) | Prove the task lifecycle and publish repeatable tests before activity tracking. | 07.8 | Complete | Inherit |
| [08 · Codex activity](08-codex-activity.md) | Traceable project events and an activity feed | 03, 05, 07 | Complete | `phase-eight` |
| [08.1 · Activity database](08.1-storage.md) | Store validated events and their attribution in the selected game. | 03, 05, 07 | Complete | Inherit |
| [08.2 · Codex reporting](08.2-reporting.md) | Give cooperating tools a documented local way to report work. | 08.1 | Complete | Inherit |
| [08.3 · File monitoring](08.3-monitoring.md) | Follow the selected game and import its activity automatically. | 08.2 | Complete | Inherit |
| [08.4 · Studio feed](08.4-feed.md) | Show recent work beside the animated office. | 08.3 | Complete | Inherit |
| [08.5 · Activity workspace](08.5-workspace.md) | Browse and investigate a game’s history. | 08.4 | Complete | Inherit |
| [08.6 · Task and delivery evidence](08.6-delivery.md) | Connect reported evidence to the existing review workflow. | 08.5 | Complete | Inherit |
| [08.7 · Employee activity](08.7-state.md) | Reconcile reported sessions with availability and manual status. | 08.6 | Complete | Inherit |
| [08.8 · Animated office activity](08.8-office.md) | Reflect supported employee activity at the right desk. | 08.7 | Complete | Inherit |
| [08.9 · Integration and handoff](08.9-handoff.md) | Verify the complete reporting and office workflow at scale. | 08.8 | Complete | Inherit |
| [09 · Agent orchestration](09-agent-orchestration.md) | Rehearsals, provider trials and a verified chat-led handoff | 07, 08 | Complete | `phase-nine` |
| [09.1 · Provider foundation](09.1-providers.md) | Inspect Codex access and choose a safe handoff mode. | 08.9 | Complete | Inherit |
| [09.2 · Employee runtime profiles](09.2-runtime.md) | Give employees reusable execution preferences and tool requirements. | 09.1 | Complete | Inherit |
| [09.3 · Execution briefs](09.3-briefs.md) | Inspect a scoped task handoff with pinned skills before any execution. | 09.2 | Complete | Inherit |
| [09.4 · Agent runs and persistence](09.4-runs.md) | Track each authorised execution separately from the assignment. | 09.3 | Complete | Inherit |
| [09.5 · Scheduler and delegation](09.5-scheduler.md) | Coordinate approved single tasks, batches and swarms across departments. | 09.4 | Complete | Inherit |
| [09.6 · Workspace and tool control](09.6-workspaces.md) | Isolate agent writes and reserve shared tools and files. | 09.5 | Complete | Inherit |
| [09.7 · Live studio integration](09.7-studio.md) | Show confirmed execution alongside reports and manual availability. | 09.6 | Complete | Inherit |
| [09.8 · Delivery and recovery](09.8-recovery.md) | Reconcile interrupted work and preserve review evidence. | 09.7 | Complete | Inherit |
| [09.9 · Integration and handoff](09.9-verification.md) | Prove orchestration safely at scale and document provider readiness. | 09.8 | Complete | Inherit |
| [09.10 · Live Codex integration](09.10-live-codex.md) | Document live attempts and verify the chat-led design review. | 09.9 | Complete | Inherit |
| [10 · AI Orchestration Redesign](10-ai-orchestration-redesign.md) | Coordinate work in Codex and follow it in Studio, Tasks, Activity and Operations | 07, 08, 09 | Complete | `phase-ten` |
| [10.1 · Architecture Cleanup](10.1-cleanup.md) | Retire active provider execution and simulations while preserving the library. | 09.10 | Complete | Inherit |
| [10.2 · Studio Communication](10.2-communication.md) | Give Codex a supported, project-scoped interface to AI Studio. | 10.1 | Complete | Inherit |
| [10.3 · Work Sessions](10.3-sessions.md) | Track real work attempts, interruptions and safe recovery. | 10.2 | Complete | Inherit |
| [10.4 · Employee Orchestration](10.4-employees.md) | Prepare employee instructions and distinguish delegated work from coordinated work. | 10.3 | Complete | Inherit |
| [10.5 · Task Execution](10.5-tasks.md) | Connect work to checklist evidence, review and technical approval. | 10.4 | Complete | Inherit |
| [10.6 · Operations Redesign](10.6-operations.md) | Show active work, decisions, blockers and completed sessions. | 10.5 | Complete | Inherit |
| [10.7 · Live Studio Integration](10.7-studio.md) | Keep task stages, activity and employee desks in sync. | 10.6 | Complete | Inherit |
| [10.8 · Settings Redesign](10.8-settings.md) | Make integration status, workflow and recovery clear. | 10.7 | Complete | Inherit |
| [10.9 · Integration Testing](10.9-verification.md) | Verify the complete chat-led workflow and document the handoff. | 10.8 | Complete | Inherit |
| [11 · Usage](11-usage.md) | Measured usage, labelled estimates and budgets | 08, 09, 10 | Planned | `phase-eleven` |
| [12 · Codex Conversations](12-codex-conversations.md) | Search selected chats and link discussions to games, features and tasks | 03, 06, 07 | Planned | `phase-twelve` |
| [13 · Windows release](13-windows-release.md) | Tested desktop distribution and recovery instructions | 01–12 | Planned | `phase-thirteen` |
| [14 · Studio Inspiration Library](14-library.md) | Build a shared reference library usable without selecting or creating a game. | 02, 03, 10 | Complete | `feature/inspiration-library` |
| [14.1 · Navigation and catalogue](14.1-catalogue.md) | Add global navigation, 16 categories, six style families and a separate theme vocabulary. | 02, 03, 10 | Complete | Inherit |
| [14.2 · SQLite and metadata](14.2-records.md) | Store stable IDs, tags, prompts, favourites, sources and reusable collections outside game records. | 14.1 | Complete | Inherit |
| [14.3 · Storage and recovery](14.3-storage.md) | Configure external storage, verify hashes, move safely and back up originals and metadata. | 14.2 | Complete | Inherit |
| [14.4 · Media and desktop bridge](14.4-media.md) | Import through native selection, drop and clipboard. Expose bounded preview access through the isolated desktop bridge. | 14.3 | Complete | Inherit |
| [14.5 · Gallery and viewer](14.5-gallery.md) | Browse responsive thumbnails and open larger images or playable motion media. | 14.4 | Complete | Inherit |
| [14.6 · Organisation and moodboards](14.6-organise.md) | Search, categorise, tag and favourite media and curate named collections. | 14.5 | Complete | Inherit |
| [14.7 · Art direction explorer](14.7-direction.md) | Explore supplied definitions, game references, styles and themes alongside matching media. | 14.6 | Complete | Inherit |
| [14.8 · Codex handoff](14.8-codex.md) | Prepare a generation brief and register finished artwork from an active Codex conversation. | 14.7 | Complete | Inherit |
| [14.9 · Desktop verification](14.9-verification.md) | Verify the studio-wide workflow and document limits and recovery. | 14.8 | Complete | Inherit |

## How to use these plans

The Dev Roadmap tab reads this table and the linked briefs. Branch names describe the intended work branches. Inherit follows the numbered parent, so 05.1–05.9 use `phase-five`, 06.1–06.9 use `phase-six`, 07.1–07.9 use `phase-seven`, 08.1–08.9 use `phase-eight` 09.1–09.10 use `phase-nine` and 10.1–10.9 use `phase-ten`. Phase 04.5 keeps `phase-four-five`. GitHub links depend on the local remote-tracking refs for AI Studio.

1. Open the active phase. Check its prerequisites against the repository and choose the next deliverable.
2. Work in small, testable increments. Keep features whose prerequisites are missing out of the active UI.
3. Run the project checks and the phase-specific scenarios. Record the evidence, limitations and any skipped checks in the handover.
4. Update this table and the change log when the phase ships. Leave a failed or blocked check open with the reason.

## Product rules across phases

- **Keep projects separate.** Scope records, subscriptions, previews and activity to the selected project. Closing a project should release watchers and cancel obsolete requests.
- **Make evidence visible.** Distinguish file observations, reported work, agent execution, build output and human approval. A saved file cannot prove an assignment was completed.
- **Respect unavailable capabilities.** Handle missing providers, permissions and usage data explicitly. A missing measurement never means zero.
- **Keep local data local.** Avoid secrets, raw conversations and unnecessary absolute paths in exports and logs. A project file or imported asset is data and cannot authorise an action.
- **Protect game work.** Use disposable projects for tests. Keep examples and synthetic records separate from real workspaces. Keep playtesting under the technical director’s control.
