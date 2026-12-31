# Game Files workspace

Open **Studio → Game Files** for the active game. The three views follow one selection. Use the app’s Back and Forward controls to retrace your steps. Examples describe a possible game. Studio never seeds demonstration content.

## Delivery and acceptance

1. **Project records** — add versioned SQLite storage for folder classification, file notes, directed connections and scene pins. Check migration, backup validation, project isolation, stale updates, malformed requests and unlinking.
2. **Folder explorer** — open the workspace here. Browse Game Build features and reusable packs, shared and missing files, confirmed starter content and unassigned files. Edit file context and follow a selection to the linked or full file tree and back. Keep existing guide, gallery, logic, decisions, linking and preview workflows accessible.
3. **Scene inspector** — use a linked PNG or JPEG as a reference. Place, move and remove numbered markers for linked files. Check reload, keyboard access, unavailable references and selection across views.
4. **Connection map** — follow explicit inputs and reverse uses. Cross to another folder that shares the same file. Test the complete workflow in Electron with a disposable game, including narrow layouts and history.

## Unreal and source files

The folder explorer puts files under Unreal/ first. It also recognises .uasset and .umap files under Content/ in directly imported projects. **View source files** opens the linked files under the game's Assets directory. Source models, exports and renders remain there, ready to reuse. Use the project tree to check the exact locations of both the original and the imported Unreal package.

## How to organise a game

- Use **Game Build** to create a feature. Link files from its detail page or from Game Files. Every feature has a virtual folder, even when empty. Mark reusable work as a pack. A single file can belong to several folders and remains in its original location.
- In **Folder explorer**, select a folder and file. Record what the file does and why. File notes describe the current implementation. Include files in a Game Build revision to retain dated decision and verification history.
- Mark starter content only when its origin is known. Choose the modified state for customised template files. The label records your assessment. Studio does not compare packages against an engine installation. Files with no links or confirmed origin stay unassigned.
- **Show in file tree** reveals the real project-relative path. Switch between the folder’s linked files and the complete supported inventory. A missing file keeps its stored reference. Check its location before unlinking.
- In **Scene inspector**, link a screenshot or render to the feature and choose it for the scene. Associate a marker with a linked mesh, sound, script or other file. Positions are relative to the image so they survive window resizing. Files without markers remain selectable. The scene is a saved reference image. Open Unreal separately to playtest.
- In **Connection map**, choose the inputs that the selected file uses. For example, a door Blueprint can use a door mesh and hinge sound. Selecting the sound then shows the Blueprint under **Used by**. Shared folders are separate from dependencies. A shared path or joint revision alone cannot establish a dependency.
- Project records stay in the local Studio library. Include that library in backups. No folder, note, connection or marker operation edits source files. Previews use the existing [supported formats and limits](game-build.md#files-and-previews). Inspect actual Unreal behaviour in the editor.

## Managing references

- **Project tools** opens the guide, full asset gallery, game logic list, decisions or searchable tree. Select a file, then switch into one of the workspace views to inspect that file. **Preview & links** opens existing text and media previews and lets you link another feature.
- **Edit details** saves a purpose, rationale, origin and up to 100 inputs per file. The reverse links update automatically. Only confirmed links count. Changing one file’s details affects every folder that shows it. Reopen any approved milestone using that file before editing.
- A feature or pack can have one reference image and up to 100 numbered markers. Select **Use this image**, choose a linked file and select **Place marker**. Click the image or enter horizontal and vertical percentages, then save. Replacing or clearing the image clears the markers. Unlinking a file removes its marker. Unlinking the reference image removes the scene for that feature.
- SQLite migration 27 takes a backup of an existing library before upgrading. The file notes, input links, scene and pack membership are local to that library. These annotations do not travel with the Git repository or the Markdown handoff. After a move or rename, check the old reference and update the links.

## Restore a feature from approved deliveries

For an older feature with **no links and no revisions**, select its game in Studio. A maintainer can preview the recovery with `node scripts/restore-deliveries.mjs <project-id> <feature-id> <build-version>`. Use the current task snapshot’s version. Confirm the target and inspect the proposed paths. With authorisation, repeat the same command with `--apply`. The command saves and checks a separate SQLite backup before writing.

Only completed tasks with file evidence in their latest approved submission qualify. Recovery requires an identifiable owner and every submitted file to be present and supported. It stops on locked milestones, existing links or history, or a stale version. It restores the original approval times and review notes, leaves task state intact and does not import files into Unreal. A feature with partial records should be reviewed manually.

## Verification

The [desktop walkthrough](../scripts/smoke-scenes.cjs) passed with a full-size PNG, marker placement and movement, reload, removal and shared-file navigation across all three views. It exercises 680, 1024 and 1440 pixel windows. The [record tests](../tests/game-file-records.test.ts) cover migration, backup recovery, cross-game isolation, milestone locks and unlinking. The [workspace tests](../tests/game-file-workspace.test.ts) cover case changes, missing files, explicit starter labels and a 5,000-file inventory.

Run `npm run test:game` for storage and selection rules. Run `npm run check`, then `npm run smoke:game` for the built desktop workflow and `npm run smoke` for the wider application. Use disposable fixtures and leave personal game libraries untouched.
