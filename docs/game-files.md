# Game Files workspace

Open **Studio → Game Files** for the active game. The three views follow one selection. Use the app’s Back and Forward controls to retrace your steps. Examples describe a possible game. Studio never seeds demonstration content.

## Delivery and acceptance

1. **Project records** — add versioned SQLite storage for folder classification, file notes, directed connections and scene pins. Check migration, backup validation, project isolation, stale updates, malformed requests and unlinking.
2. **Folder explorer** — open the workspace here. Browse Game Build features and reusable packs, shared and missing files, confirmed starter content and unassigned files. Edit file context and follow a selection to the linked or full file tree and back. Keep existing guide, gallery, logic, decisions, linking and preview workflows accessible.
3. **Scene inspector** — use a linked PNG or JPEG as a reference. Place, move and remove numbered markers for linked files. Check reload, keyboard access, unavailable references and selection across views.
4. **Connection map** — follow explicit inputs and reverse uses. Cross to another folder that shares the same file. Test the complete workflow in Electron with a disposable game, including narrow layouts and history.

## How to organise a game

- Use **Game Build** to create a feature. Link files from its detail page or from Game Files. Every feature has a virtual folder, even when empty. Mark reusable work as a pack. A single file can belong to several folders and remains in its original location.
- In **Folder explorer**, select a folder and file. Record what the file does and why. File notes describe the current implementation. Include files in a Game Build revision to retain dated decision and verification history.
- Mark starter content only when its origin is known. Choose the modified state for customised template files. The label records your assessment. Studio does not compare packages against an engine installation. Files with no links or confirmed origin stay unassigned.
- **Show in file tree** reveals the real project-relative path. Switch between the folder’s linked files and the complete supported inventory. A missing file keeps its stored reference. Check its location before unlinking.
- In **Scene inspector**, link a screenshot or render to the feature and choose it for the scene. Associate a marker with a linked mesh, sound, script or other file. Positions are relative to the image so they survive window resizing. Files without markers remain selectable. The scene is a saved reference image. Open Unreal separately to playtest.
- In **Connection map**, choose the inputs that the selected file uses. For example, a door Blueprint can use a door mesh and hinge sound. Selecting the sound then shows the Blueprint under **Used by**. Shared folders are separate from dependencies. A shared path or joint revision alone cannot establish a dependency.
- Project records stay in the local Studio library. Include that library in backups. No folder, note, connection or marker operation edits source files. Previews use the existing [supported formats and limits](game-build.md#files-and-previews). Inspect actual Unreal behaviour in the editor.

## Verification

Run `npm run test:game` for storage and selection rules. Run `npm run check`, then `npm run smoke:game` for the built desktop workflow and `npm run smoke` for the wider application. Use disposable fixtures and leave personal game libraries untouched.
