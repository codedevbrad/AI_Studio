# Game Build and Game Files

[Project setup](projects.md) · [Phase 6](roadmap/06-game-build.md) · [Next phase](roadmap/07-tasks.md)

## Start with the whole game

Open a project and choose **Game Build**. The overview shows the current game’s totals, active work, the latest six recorded changes and work outside milestones. Every new project starts with eight editable milestones and seven planning cards. The example game used in desktop tests never enters your library.

1. In **Milestones**, expand **Game Art Direction** and **Core Gameplay Ideas**. Enter the brief and update its status. Edit the linked game overview in **Project Settings**. The planning milestone and its two foundation cards stay pinned.
2. Choose **New milestone** and describe an outcome such as reaching shelter before dark. Choose **New feature** for each part of that outcome. Use the arrows to order editable items or edit a feature to move it to another milestone. Choose **Independent work** for a standalone change.
3. Set the work type, discipline and status independently. **Features** can filter by milestone, category and status at once. **Categories** always shows the same ten disciplines, including empty ones. Each feature counts once. A nonempty milestone is ready when every card is Done and its required tasks and prerequisites are complete. Only approved milestones count as complete.
4. Open a feature and choose **Link a file**. Select a file in the game and confirm **Link file**. A file can support several features. Unlinking keeps the file and recorded revision references.
5. Use **Record revision** to enter what changed, why, tests or open questions and affected files. Choose a project employee and a recent local commit when appropriate. An independent fix can still reference an existing feature. Corrections are new records so the original decision remains visible.

For example, a reusable building kit can belong to a shelter milestone. Record the mesh kit and switch behaviour separately. If the door later traps the player, record a Fix on that same feature and select **Record outside the feature’s milestone**. Both changes appear in the feature history and project timeline. Only the fix appears under independent work.

## Default milestones and approval

| Milestone | Goal |
| --- | --- |
| M01 · Concept & Planning | Define the game, its audience, scope and technical direction. |
| M02 · Playable Prototype | Test the central loop with a small playable build. |
| M03 · Vertical Slice | Establish the quality target with one representative experience. |
| M04 · Production | Build and integrate the planned systems and content. |
| M05 · Alpha | Check feature completeness and progression from start to finish. |
| M06 · Beta | Finish launch content, test compatibility and refine the experience. |
| M07 · Release Candidate | Validate one distributable build for release. |
| M08 · Release | Verify publication and plan launch support. |

M01 includes Game Art Direction, Core Gameplay Ideas, Game Design Document, Technical Architecture, Game World & Setting, Target Platforms and Project Scope & Requirements. All start as Planned. The first two remain pinned. The other five are ordinary editable cards.

The Milestones tab opens work in progress first, then the first unapproved milestone. Select a later milestone to review its goal, completion criteria and suggested cards. Add one suggestion, add all remaining suggestions or create your own features. Ignored suggestions do not affect progress. You can work ahead. Suggestions follow the milestone when you rename or reorder it.

Finish [required tasks](tasks.md), mark all cards Done, review the criteria and choose **Approve milestone**. Confirm the game and milestone in the desktop prompt. Approval records a timestamp and displays it in local time. Reopening clears the current approval while preserving every card and its status. **Reopen milestone** before changing its scope or its cards. Independent work stays available. Approval is a local planning decision. It does not run tests, publish a build or sign off an Unreal playtest.

SQLite upgrades retain existing work. Games with untouched starter records receive the new plan once. Games with edited plans keep their existing structure and gain approval controls.

## Understanding the records

- **Timeline** orders manually recorded work by per-game revision number. Milestone and feature names, credits and affected paths are snapshots. Editing a brief, changing a status or saving an external file does not automatically submit a revision.
- **Decisions** reads those same records from the reasoning perspective. For a decision to appear against a file, select the linked file when recording the revision. The app cannot infer intent from Git or a binary package.
- **Employee credit** selects an active member of the game. It records attribution without starting a worker. The recorded name survives later roster changes or deletion of the employee. Only removal of the project registration clears the local project history.
- **Recent game commit** uses the current game's ten most recent commits on its checked-out branch. Studio rechecks the selected hash before saving. This confirms the commit was present. The contributor remains responsible for describing the affected behaviour and test results.
- **Verification** contains reported checks. Run Unreal separately to check collision, lighting, sound, gameplay and the actual level.

## Files and previews

**Game Files** opens the [folder explorer, scene inspector and connection map](game-files.md). Project guide, assets, game logic, decisions and the searchable file tree remain available. Select **Refresh** after changing files. For an imported game the root is the folder containing the linked project descriptor. For a studio-created workspace the inventory includes Unreal, editable source assets, documentation and references. External mappings, hidden locations, generated folders, redirected entries and unsupported extensions stay out of the inventory.

The scanner limits each refresh to 5,000 supported files, 20,000 visited entries, 20 path components and 512 characters per relative path. A partial scan displays a warning. A missing reference can indicate an inaccessible or filtered file. Reconnect a moved game in Project Settings. Refresh after correcting a missing file or unlink the old path and link the new one.

| Content | What you can inspect |
| --- | --- |
| Code, configuration and notes | Plain UTF-8 text up to 256 KiB with common secret patterns screened. Keep credentials outside game files. |
| Unreal packages and maps | Path, size, references and recorded decisions. Blueprint-like names are hints. Inspect graphs and dependencies in Unreal. |
| PNG and JPEG | Still images, at most 8,192 pixels per side and 16,777,216 pixels total |
| WAV | Local playback with controls, mono or stereo PCM or 32-bit float |
| GLB | Static embedded triangle geometry and base colours. Rotate, zoom and fit. Maximum 30,000 triangles and 100,000 positions. External resources, skinning and required extensions are unsupported. |
| Blender and other model sources | Export a same-name GLB beside the source, such as Cabin.blend and Cabin.glb. Update that export after edits. Use Blender for materials, textures and animation. |

Media previews load on request and have a 12 MiB file limit. Gallery symbols identify types. They are interface artwork.

## Storage, backup and handoff

SQLite in the studio profile owns the editable records. Migration 13 backs up older libraries before adding milestone defaults and approvals. Each write checks the selected game and the version the editor loaded. Refresh a stale view before reapplying changes. Planning remains available without a connected game folder.

**Export handoff** asks for confirmation and writes a new dated Markdown snapshot under the game root’s Documentation folder. It includes milestone criteria and current approvals, recorded decisions and verification, relative references and optional employee names and Git hashes. Review the document before committing it to the game repository. No automatic Git commit, push or two-way Markdown synchronisation occurs. Back up SQLite in Settings to preserve editability. Back up actual game sources separately.

## Repeatable verification

Run these from the AI Studio checkout with the installed dependencies.

| Command | Coverage |
| --- | --- |
| `npm run test:game` | Focused SQLite, project queue, filtering, file access, preview and Git/export tests |
| `npm run check` | TypeScript, lint, all unit and integration tests, production build |
| `npm run smoke:game` | Built Electron app, temporary profile and local Git projects, including a larger populated example |
| `npm run smoke:game -- --snapshot` | Same walkthrough with local screen captures under out, including game-overview-populated.png |
| `npm run smoke:dev` | Development renderer and desktop bridge |
| `npm run verify` | Full checks, build and production desktop walkthrough |

Run a build before either focused Electron command. The test suite creates isolated projects and stubs native pickers. It does not launch Unreal, use a real GitHub account or modify personal games.

For a manual review, make two disposable games. Verify eight milestones, seven planned cards and zero approvals. Open Playable Prototype, add one suggestion and reload. Verify that it is no longer offered. Mark that card Done, cancel approval and confirm the count stays at zero. Approve, restart and check that the scope is locked. Reopen and confirm that the card and its status remain.

Add a milestone to just one, move an edited feature, record an independent fix and switch games. Reopen the first game and check order and totals. Link a source file, record it in a revision, rename it and refresh. Verify the old reference remains in the decision history. Open a real exported GLB and compare it with the authoring tool, then use Unreal for the playtest. Open the feature again and verify the [task plan and assignment history](tasks.md) stayed with it.
