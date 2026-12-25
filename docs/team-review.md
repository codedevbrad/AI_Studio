# Team acceptance walkthrough

Run from the AI Studio repository with dependencies installed. Leave the regular app and real games out of the test.

| Command | Coverage |
| --- | --- |
| `npm run test:team` | SQLite, validation, migration, hierarchy, capacity, appearance, desk placement and camera logic |
| `npm run test:skills` | Assignments, private overrides, version recovery, validation, imports and export approval |
| `npm run smoke:dev` | Full desktop walkthrough using the development server |
| `npm run verify` | Types, lint, all tests, production build and desktop walkthrough |
| `npm run smoke -- --snapshot` | Optional screenshots from the desktop walkthrough in ignored `out/` |

The desktop script creates a temporary profile and game folders and uses simulated GitHub replies. SQLite tests close and reopen the database. The Electron walkthrough reloads the renderer. For a cold launch, use a separate test profile and repeat the manual checks below.

## Manual review

1. Create two test games. Verify that Team and the animated studio show the same staff. Open a seated employee from both places. Close with Escape and check that focus returns.
2. Create or recruit eight people. Save a custom appearance, assign a project lead and two departments, move a department lead and verify the former lead slot is cleared. Test an invalid reporting loop.
3. Assign one person 60% in one game and 40% in the other. Increase the second share to 55%. Check the first profile for a 15% warning. Clear the manual status and check that simulated activity does not replace it.
4. Move a person to desk 48 and locate them from the directory. Unseat them and try again. Verify that the picker targets only that person. Pause motion, resize to a narrow window and navigate with the keyboard.
5. Archive a test employee, restore and recruit them. Close and reopen the app. Check that saved appearances, assignments and game-specific settings survived.
6. Use the automated full-floor fixture for 49 people. Expect four rows of twelve, one unseated member and a single canvas after every game switch. The same suite tries a stale save and leaves a draft while switching games.
7. Assign environment art to two employees. Revise the skill, check both names in the impact review and restore v1. Check the two assignments after reopening. Remove one and give the other a private game override. Confirm the instructions change when switching games.
8. In a disposable linked game, preview an export, cancel and check that no files appeared. Repeat with approval. Edit an exported file outside Studio and verify that Studio blocks a second write. The automated walkthrough uses a simulated native approval for this temporary game.

## Limits

The room has 48 physical seats. Profiles and poses describe planned staffing. They cannot confirm work, authorise tool access or measure usage. The checks run against fixtures and do not open Unreal, use network accounts or start an AI session.
