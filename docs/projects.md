# Projects and recovery

[Phase 3 scope](roadmap/03-projects.md) · [Development checks](development.md)

## Start a project

Open **Projects** in the top bar, then choose a starting point. In a populated library, click **New project** first.

| Choice | What happens |
| --- | --- |
| **New workspace** | Preview a new folder under the configured games root. Create the directory layout, instructions, history and an independent local Git repository. |
| **Link Unreal game** | Use the native picker to select an existing `.uproject`. Keep it where it is. Its containing folder is the registration root. An existing Content folder becomes the initial assets link. |
| **Planning only** | Save a name and notes in SQLite. Later use **Create workspace** to turn the plan into a game folder or **Link .uproject** to attach an existing game. Both preserve its studio ID. |

**Settings → Project storage** changes the parent for future workspaces. The default is `C:\coding\codex\games`. Choose an existing, writable local directory outside Git. New project names must also be valid Windows folder names. A reserved name, collision or overlapping registration blocks creation. If a filesystem operation is interrupted, inspect the new folder before retrying. Studio preserves partial work.

### What Studio creates

Each new game gets an independent repository. The game README and AGENTS files explain how to work in that game. The change log records milestones. The Documentation directory includes design, decision, requirement and test notes. `.ai-studio/project.json` records the original relative layout and stable project ID. `.ai-studio/context.md` is a game-specific handoff.

Store original source assets in **Assets**. Create the real Unreal game inside **Unreal** using Unreal Engine, then select its descriptor in the project's details. Studio creates no Unreal binaries and never starts the engine. Store build output in **Builds**. Local build outputs, generated engine files and databases are excluded from the scaffold's first Git commit.

The initial scaffold commit needs Git on PATH and a configured author identity. If it fails, review the connection message and use **Retry Git setup**. Modified template files, staged edits or custom Git configuration may require a manual commit. For existing imports, **Initialize Git** requires confirmation and stages no content. Creating a project never creates or pushes a GitHub remote.

### Manage projects

1. Click a project card to inspect its cover, notes, engine association, paths and connection issues. A display name edit leaves the folder name unchanged.
2. Click **Open Studio** to select it. The upper-right project name returns to details. The adjacent close button clears the selection. The library, selection and folder settings survive a restart.
3. Use **Choose** or **Change** to map local directories. SQLite stores these machine-specific choices. A plan converted to a workspace keeps mapped asset, build and documentation paths. Its Unreal location becomes the new Unreal folder.
4. **Archive** hides a project from Current and clears its active selection. Open Archived to restore it. **Remove from Studio** deletes the local registration after confirmation. Both preserve the actual game directory and Git history. Back up the library first to keep a recoverable copy of notes and covers.

## What sync means here

Studio checks the selected project's registered locations and descriptor, including a fallback filesystem check every five seconds. Use **Refresh** for an immediate library check. The watcher switches with the active project. It does not copy, delete, mirror or import asset files. Asset indexing, detailed activity and build interpretation belong to later phases.

- **Planning** means no descriptor is linked yet. **Connected** means the selected descriptor can be read. It says nothing about an installed engine or a successful build.
- **Attention** flags missing mapped directories or Git setup issues. **Disconnected** means a project root, workspace manifest or descriptor needs attention.
- For a moved managed game use **Relink folder** and choose the game root with its matching manifest. For an import, select **Relink .uproject**. Relative child paths move with the registered root. Separately mapped external folders stay in place.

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
| `npm run test:projects` | SQLite migration, recovery, persistence, Git isolation, author retry, descriptors, mapping, project lifecycle and watchers |
| `npm run smoke` | Build and drive the desktop interface with an isolated profile. Use a disposable repository and simulated picker selections for the file and backup steps. |
| `npm run verify` | Strict TypeScript, lint, all unit and integration tests, build and production desktop checks |
| `npm run smoke -- -- --snapshot` | Also capture local previews in `out/` for visual review |

For a manual check, use **Planning only**, save an idea, edit its title and open it in Studio. Restart, confirm the active title, then archive and restore the record. Test a native picker with a disposable game descriptor. Inspect the root of a disposable workspace with `git status` and `git log -1`. No test needs Unreal installed or a GitHub login.
