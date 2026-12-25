# Projects and recovery

[Phase 3 scope](roadmap/03-projects.md) · [Development checks](development.md)

## Start a project

Open **Projects** and choose **New project** or a starting point. The five steps are Details (including Unreal), Game overview, Your studio, Repository (including the roadmap) and Review. Check the proposed local folder, initial branch and GitHub destination before saving. A new workspace proposes a private repository. Choose **Set up later** for an entirely local project. A plan or import starts with GitHub deferred.

| Choice | What happens |
| --- | --- |
| **New workspace** | Preview a new folder under the configured games root. Create the directory layout, instructions, history and an independent local Git repository. |
| **Link Unreal game** | Use the native picker to select an existing `.uproject`. Keep it where it is. Its containing folder is the registration root. An existing Content folder becomes the initial assets link. |
| **Planning only** | Save a name and notes in SQLite. Later use **Create workspace** to turn the plan into a game folder or **Link .uproject** to attach an existing game. Both preserve its studio ID. |

**Settings → Project storage** changes the parent for future workspaces. The default is `C:\coding\codex\games`. Choose an existing, writable local directory outside Git. New project names must also be valid Windows folder names. A reserved name, collision or overlapping registration blocks creation. If a filesystem operation is interrupted, inspect the new folder before retrying. Studio preserves partial work.

### What Studio creates

Each new game gets an independent repository. The game README and AGENTS files explain how to work in that game. The change log records milestones. The Documentation directory includes design, decision, requirement and test notes. `.ai-studio/project.json` records the original relative layout and stable project ID. `.ai-studio/context.md` is a game-specific handoff.

Store original source assets in **Assets**. Create the real Unreal game inside **Unreal** using Unreal Engine, then select its descriptor in the project's details. Studio creates no Unreal binaries and never starts the engine. Store build output in **Builds**. Local build outputs, generated engine files and databases are excluded from the scaffold's first Git commit.

The initial scaffold commit needs Git on PATH and a configured author identity. If it fails, review the connection message and use **Retry Git setup**. Modified template files, staged edits or custom Git configuration may require a manual commit. For existing imports, **Initialize Git** requires confirmation and stages no content. Local creation and publishing are separate. Review the next action in project details or Project Settings.

### Manage projects

1. Click a project card to inspect its cover, notes, engine association, paths and connection issues. A display name edit leaves the folder name unchanged.
2. Click **Open Studio** to select it. The upper-right project name returns to details. The adjacent close button clears the selection. The library, selection and folder settings survive a restart.
3. Use **Choose** or **Change** to map local directories. SQLite stores these machine-specific choices. A plan converted to a workspace keeps mapped asset, build and documentation paths. Its Unreal location becomes the new Unreal folder.
4. **Archive** hides a project from Current and clears its active selection. Open Archived to restore it. **Remove from Studio** deletes the local registration after confirmation. Both preserve the actual game directory and Git history. Back up the library first to keep a recoverable copy of notes and covers.

### Starter employees

Open **Team → Recruit employee** to pick from the directory. Two starter profiles cover each department. Select the directory tab to see everyone, including current team members. Use the creation button for a custom employee. Edits to a shared profile apply across games.

### Game overview

Step two offers six editable suggestions and a description. Leave undecided fields blank. Project Settings lets you edit the overview and **Copy Codex context**. Design with Codex includes those details in the planning prompt. New workspaces include an initial `.ai-studio/local/GAME.md` for Codex. It stays outside the initial Git commit. Changes remain in SQLite so that edits never overwrite your files. For plans, imports and the latest wording, copy the current brief from Studio.

### Assemble the team

**Assemble team** opens step three. The [16-person core](core-team.md) covers eight departments, including Technical Art & VFX. Production also leads the project. Everyone inherits their profession skills. Add any game-specific specialism or brief through [Skills & agent](skills-library.md). Use **+** and **−** to adjust headcount and **Manage** to choose someone specific. Promote a member to keep the previous lead, or select a directory replacement to release the previous lead. A person can work on several games and belong to one department in each. An archived starter is skipped. Review substitutions if both specialists are unavailable. New projects require at least eight active profiles. If the directory changes before saving, return to step three and use **Refresh and reset team** to rebuild the preview.

To staff an older game, open **Team → Departments → Fill missing departments**. Review before confirming. This adds missing presets, recruits available core specialists and fills vacant leads. Custom departments and existing assignments stay in place. Names identify presets, so renaming one may cause its original name to be offered again. Use **Recruit from directory** to add a member to the selected department or **Unassign** to keep someone on the project without a department. New members start with zero planned allocation and receive a desk when one is available. No AI session starts.

## Game workspace

**Open Studio** starts at the animated office. Use the sidebar to switch between Studio, Team, Inspiration & Thoughts, Game Roadmap, Source Control and Project Settings. Inspiration & Thoughts is intentionally blank. Collapse to icons when you want more room. Click the game's initial or name for another active game or the project library. Switching games here or reopening the app restores the last page and sidebar for that game. **Dev Roadmap** in the top bar always tracks AI Studio.

### Studio seating

Open a game and select **Studio → Seating**. The roster lists employees and their saved desks. Choose a vacant desk or **Unseated**, then **Save**. **Find** focuses the camera on the employee. **Auto-arrange** previews department groups before replacing manual placements. Transfers keep the current desk until you move the employee or approve a new arrangement. Removing a membership or archiving a profile frees its seat.

The office has four groups of three desks per row and two rows per floor, with up to 48 desks. By default the eight departments occupy two rows. Use the arrows or the floor and row selector to visit other departments. Spare chairs may be shared once every group is in use. Additional employees remain in **Unseated only**. Occupied desks prevent shrinking the office below the required row count.

On first launch after upgrading, existing members receive available seats without displacing anyone. Future manual choices persist separately per game. Only the project-free demo uses sample workers. A project's **Idle** control toggles simulated motion. It never starts an agent or records progress.

### Profiles and camera navigation

Select a name in Team or an occupied desk in Studio. Use **Locate in Studio** to focus the desk, or **Assign desk** to seat an unseated member. Escape closes the profile. History covers matching entries in the latest 100 game events.

### Capacity and status

Set each member's allocation under Departments. The profile shows this game's share, the combined percentage from other active games and any excess above 100%. Set a manual status in the profile, or clear it for idle. Simulation previews poses without updating status or creating a session.

### Integration and verification

Use the [team review guide](team-review.md) for repeatable test commands, manual steps, test data boundaries and limitations.

### Skills Library and agent identities

Open **Team → Skills Library** to create, version and assign skills. Open **Skills & agent** in a profile to edit the identity, add game instructions or review an export. See [the Skills Library guide](skills-library.md) for supported packages and conflict handling.

### Employees

Open **Team** from a selected game's sidebar. Project team shows the current roster. Employee directory lists active employees across the studio. Archived holds inactive profiles. Search by name, role or specialisation and use filters to narrow the results. Capacity filters use the selected game's planned allocation.

Create a profile with a name, default role, optional background, portrait colour and duties. Review whether the employee will join this game immediately. Use **Appearance** to change skin tone, hair style and colour, clothing, clothing colour, headwear, glasses and headphones. Compare the portrait with the seated character, switch between idle, work and rest, turn the character, zoom or pause. Reduced motion gives a still preview. Cancel to discard draft changes. Editing a shared profile changes it everywhere. A membership keeps its assigned role when the shared default changes.

Recruit adds an existing person to this game. Remove ends only this membership. Archive releases all memberships, leadership, reporting links and seats across games while keeping the historical records. Restore returns the person to the directory. Recruit them again to bring them back to a team.

Open **Departments** to choose a project lead, customise a preset or add a department. Assign a member's local role, department, manager and planned allocation. Choose a department lead from its members. Transferring that lead clears the old position. Move or unassign everyone before retiring a department. History shows the latest 100 events for the selected game.

The directory holds up to 500 profiles including archived employees. Each game can have up to 100 departments.

### Game roadmap

Choose **Empty roadmap**, **Unreal Engine template** (12 editable phases) or **Design with Codex** (a planning brief in `Planning.md` to discuss in chat). This option never starts an agent. Existing games can initialize a roadmap explicitly. A planning record needs a game folder first.

- Use the chevron to collapse or expand a phase with children. Select the parent title to review its own work. **New subphase** suggests the first free slot from .1 through .9. You can also enter a number such as 04.5 in the editor. On compact screens the phase picker groups these options. Each entry counts independently. Renumbering or deleting a parent leaves unmatched children visible at the top level.
- Use **New phase** or **Edit phase** for the number, title, goal, description, dependencies, Git branch, deliverables, exit checks and verification. Leave a subphase’s Git branch blank to follow its parent. An explicit name overrides inheritance. Clear it to resume following the parent. An unlinked or missing parent leaves a blank subphase unassigned. A branch association records intent. It does not create or switch branches.
- Set Planned, In progress, Blocked, Review, Complete or Archived. Checking the last box never completes a phase automatically. Review evidence and use **Mark complete** explicitly. **Reopen** resumes work. Reordering preserves file identity. Archive removes a phase from totals and keeps its notes. Confirmed deletion removes its Markdown file. Remove dependent links first.
- Files live under `Documentation/Roadmap/` at the game root even if another documentation folder is mapped. Commit changes in the game repository. AI Studio reads disk edits every five seconds while visible, on focus and on refresh. When a conflict appears, compare the changed fields before continuing with the draft or discarding it. Drafts survive navigation within the session. Save before closing the app.
- For external edits, keep the YAML `id` equal to the lowercase filename stem, such as `phase-01` in `phase-01.md`. Keep numbers unique and reference IDs under `depends_on`. Use the existing Goal, Deliverables, Exit checks and Verification headings. Put other notes under separate second-level headings. The optional `<!-- studio-order: phase-01 phase-02 -->` line in `README.md` controls ordering. Keep within 100 phases, 64 KiB per document and 2 MiB total.

### Git and GitHub

1. Open Source Control for local changes, branch comparisons, recent commits and Git LFS readiness. These checks work offline. Use Git to fetch changes, then **Refresh** for updated comparisons and phase links. Review binary storage before adding Unreal assets. The generated attributes mark Unreal packages as binary without enabling LFS.
2. For GitHub, install GitHub CLI and use `gh auth login` outside Studio. **Check account** verifies the current user. Never paste credentials into a project field. Use **Create on GitHub** for a new empty repository, or **Connect existing** with `owner/name` or a GitHub URL. Review owner, name and visibility. Public visibility must be chosen explicitly.
3. After saving, continue in the project details panel. Confirm creation or connection. Replacing an origin preserves it under a separate remote name. If a remote was created but linking failed, retry with **Connect if already created**. Check out or reconcile existing histories in Git when Studio cannot verify a shared history.
4. If requested, approve the first publication separately. Only the unmodified generated initial commit in a clean managed workspace can be sent to an empty destination. Review the commit, branch and author details. Imported games, modified histories and later pushes require Git. Studio never force pushes. To defer a step, reopen Project Settings later. Skipping setup leaves Source Control available.

## What sync means here

Studio checks the selected project's registered locations and descriptor, including a fallback filesystem check every five seconds. Use **Refresh** for an immediate library check. The watcher switches with the active project. It does not copy, delete, mirror or import asset files. Asset indexing, detailed activity and build interpretation belong to later phases.

- **Planning** means no descriptor is linked yet. **Connected** means the selected descriptor can be read. It says nothing about an installed engine or a successful build.
- **Attention** flags missing mapped directories or Git setup issues. **Disconnected** means a project root, workspace manifest or descriptor needs attention.
- For a moved managed game use **Relink folder** and choose the game root with its matching manifest. For an import, select **Relink .uproject**. Relative child paths move with the registered root. Separately mapped external folders stay in place.

## Test data

Use the [cleanup commands](data-cleanup.md) to preview changes, clear a project roster or reset the SQLite library. Close Studio before applying changes.

## Backup and recovery

Settings shows the path to the main-process database. Use **Back up library** with a new filename on another drive. This snapshot includes local paths, metadata, cover thumbnails and settings. Keep it private. Back up the game directories, assets and Git repositories separately.

To check and recover a backup into a **new file** from the AI Studio repository, run the following with your own paths.

```powershell
npm run recover:library -- "D:\Backups\studio.sqlite" "D:\Backups\recovered.sqlite"
```

The command checks schema compatibility and integrity, refuses existing destinations and reports the recovered project count. To activate the recovered copy, close Studio, preserve the entire current app data folder including any SQLite sidecar files, and place the recovered database at the Settings location as `studio.sqlite` in a clean directory. Keep the original safe until you verify projects and paths. Never swap files under a running app.

## Repeatable acceptance checks

Use a temporary directory for experiments. Never exercise removal or relinking on a production library just to run a test.

| Command | Coverage |
| --- | --- |
| `npm run test:team` | Staffing persistence, employee lifecycle, rosters, department transfers and reporting rules |
| `npm run test:projects` | SQLite migration, recovery, persistence, Git isolation, author retry, descriptors, mapping, project lifecycle and watchers |
| `npm run test:workspaces` | Library, workspace, setup, roadmap, local Git and simulated GitHub scenarios |
| `npm run test:project-setup` | Wizard validation, cancellation and recovery |
| `npm run test:repositories` | Git history and branch states, connection checks and simulated publication |
| `npm run test:roadmap` | AI Studio and editable game roadmap formats, progress and file safety |
| `npm run smoke` | Build and drive the desktop interface with an isolated profile. Use a disposable repository and simulated picker selections for the file and backup steps. |
| `npm run verify` | Strict TypeScript, lint, all unit and integration tests, build and production desktop checks |
| `npm run smoke -- -- --snapshot` | Also capture local previews in `out/` for visual review |

For a manual check, use **Planning only**, save an idea, edit its title and open it in Studio. Restart, confirm the active title, then archive and restore the record. Test a native picker with a disposable game descriptor. Inspect the root of a disposable workspace with `git status` and `git log -1`. No test needs Unreal installed or a GitHub login.
