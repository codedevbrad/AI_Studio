# Reset Studio test data

Use PowerShell in the AI Studio repository. Close the desktop app before applying a change. Commands target the current Windows user's **AI Studio** library at `%APPDATA%\AI Studio\studio.sqlite`. They never remove game folders, Git repositories, Unreal files, exported agents, backups or game documentation.

## Preview first

```powershell
npm run data
npm run data -- list
npm run data -- projects all
```

The first command prints help. The list shows IDs, including archived records. Replace ID placeholders below with the actual ID. Preview runs on a temporary copy and reports count changes. For example, to remove only one game's team while keeping its departments, project and shared employees, preview `npm run data -- team PROJECT_ID`. When satisfied, run the same command with ` --apply` at the end. The command reads the current data again when applying, so close Studio and check the target before proceeding.

## Commands

Each example below is a preview. Append `--apply` only when you intend to commit the change. For commands taking IDs, `all` targets every record, including archived ones, except for the singular `department` command.

| Preview | Effect when applied |
| --- | --- |
| `npm run data -- projects PROJECT_ID` | Remove the project and its paths, settings, staffing, project history, overrides and export tracking from SQLite. Preserve game files. |
| `npm run data -- team PROJECT_ID` | Clear memberships, desks, leads, reporting and overrides. Keep departments, history and global employees. |
| `npm run data -- department DEPARTMENT_ID` | Remove a single department. Its members stay on the team and retain their seats. |
| `npm run data -- departments PROJECT_ID` | Remove the game's departments and ungroup their members. |
| `npm run data -- employees EMPLOYEE_ID` | Permanently remove a shared employee across all games, including membership, agent identity, runtime profile, skill links and directly linked history. Other historical text may still mention the employee. |
| `npm run data -- history PROJECT_ID` | Remove team history. |
| `npm run data -- seats PROJECT_ID` | Vacate desks without dismissing employees. |
| `npm run data -- workload PROJECT_ID` | Clear manual statuses and percentage allocations. |
| `npm run data -- skills SKILL_ID` | Remove a shared definition, all revisions, assignments and overrides across games. |
| `npm run data -- assignments` | Clear all studio defaults, direct skill assignments and overrides. Preserve definitions and inherited core skills. |
| `npm run data -- overrides PROJECT_ID` | Clear only game-specific skill instructions. |
| `npm run data -- settings` | Reset SQLite games location, active selection, project pages, sidebar, camera, provider mode and activity preferences. Employee runtime profiles remain until reset on the employee or removed with that employee. |
| `npm run data -- defaults` | Restore missing starter employees and templates only. Existing edits, archives and game rosters remain unchanged. |
| `npm run data -- empty` | Clear the library and leave the employee directory and skills empty. |
| `npm run data -- reset` | Clear the library and recreate all 16 starter employees and 166 skill templates with permanent profession assignments. |

Deleting a starter record keeps it absent on restart. New projects require eight active employees. After an empty reset use `defaults` to restore the starter library before creating another project. Preset department definitions remain part of the app. Removing project records also removes their export receipts, so previous exports may be flagged as unmanaged files if reconnected.

## Recovery and testing

Applied commands create a new backup beside the database before modifying records. Keep the printed backup path safe. These copies contain private studio data. See [backup and recovery](projects.md#backup-and-recovery) for restoring to a fresh file. If the database is missing, outdated or fails validation, stop and check the app and backup before proceeding.

Run `npm run test:data` to repeat isolated checks for previews, scope boundaries, dependent records, restarts, backup recovery and rollback. The tests use temporary profiles.
