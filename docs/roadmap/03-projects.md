# 03 · SQLite and project management

[Roadmap](README.md) · [Next phase](04-animated-studio.md)

**Goal** — Register multiple game projects and retain independent local records across restarts.

**Depends on** — Phases 01 and 02.

## Deliverables

1. Add a main-process repository using `node:sqlite` in Electron’s app data directory. Use versioned migrations, parameterised statements, transactions, foreign keys and a tested backup and recovery path.
2. Create studio project records with stable IDs, names, descriptions, optional artwork, directories and available engine metadata. Support registration before a game exists and importing an existing `.uproject` via a native picker.
3. Normalise Windows paths and check duplicate registrations. Validate file size and descriptor structure. Handle missing files, custom engine identifiers and moved directories without silently changing projects.
4. Add create, select, edit, relink and archive flows. Scope repository queries by project. Return narrow data objects over IPC. Keep game directories intact on archive.

## Game workspaces

Use `C:\coding\codex\games` as the configurable default parent, alongside `aistudio`. Keep the parent outside Git. Each new game owns one local Git repository at its workspace root. AI Studio and sibling games keep independent histories.

```text
games/
  <GameName>/
    .git/
    .gitignore
    AGENTS.md
    README.md
    CHANGELOG.md
    Unreal/<GameName>/
      <GameName>.uproject
      Content/
      Config/
      Source/                      when using C++
    Assets/                        original art, models, textures and audio
    Documentation/                 game design, requirements and decisions
    Builds/                        local build outputs
    Reports/
    References/
    .ai-studio/
      project.json
      context.md
```

### Creation and linking

1. Offer a planning record, a new workspace or an existing game import. Preview the destination before creating folders. Reject unsafe names, collisions and nested repositories. Never overwrite existing work.
2. For a new workspace, initialize Git only inside the game folder. Seed game-specific Codex instructions, build and test notes, development history, and a Git ignore file for generated Unreal caches, intermediate files, local builds, secrets and machine-specific state. Track authored assets, code, configuration, documentation and the Unreal descriptor. Review large binary storage before the first asset commit.
3. Create the Unreal directory for a new game. The user creates the actual game in Unreal or links a valid existing descriptor. Until linked, show Planning. Never fabricate a descriptor or launch Unreal automatically. Preserve existing repositories, remotes, instructions and assets during import. Offer Git setup separately for unversioned imports.
4. Record the first local scaffold commit when Git identity is configured. Report setup failures and support retry without overwriting files. Keep subsequent commits, GitHub creation and pushes explicit. Use Git history for revisions and the game changelog for milestone summaries.
5. SQLite owns the stable project ID, active selection, local root, directory mappings and connection status. Store the same ID and portable relative paths in the game manifest. Keep current development context in versioned Markdown. Exclude local database files from game repositories.
6. On open or refresh, reconcile paths and report missing folders or descriptors. Watch registered roots for basic connection changes, release watchers on switch and offer manual relinking. Never mirror, delete or auto-import assets. Detailed event history, asset indexing and build analysis remain in Phases 7, 10 and 11.
7. Support removal of a studio registration separately from archive. Preserve the entire game directory and its Git history in both cases.

## Exit checks

- [x] Create two projects and restart. Verify project identity, selection and edits persist and remain isolated.
- [x] Exercise paths with spaces, mixed case and Unicode. Reject invalid descriptors and duplicates with useful feedback.
- [x] Test failed migration rollback and recovery from a backup on a disposable database.
- [x] Import, relink and archive a fixture. Verify no Unreal files were modified or deleted.
- [x] Create two disposable game workspaces. Confirm each Git root is its own game folder, a commit in one leaves the other and AI Studio unchanged, and generated files stay untracked.
- [x] Verify game-specific instructions, source assets and development history survive restart and removal from Studio. Check missing Git identity and retry.
- [x] Link an Unreal descriptor after planning. Move the fixture and verify detection, explicit relinking and watcher cleanup without changing game files.

## Verification record

The [project guide](../projects.md) covers creation, linking, backup, recovery and manual acceptance. Run `npm run test:projects` for 27 focused checks. The full `npm run verify` run passed with 45 tests and a production Electron smoke test. The development launch passed with `npm run smoke:dev` as well.

The desktop checks use an isolated profile, temporary Git repositories, a fixture descriptor and simulated native selections. Opening a real game in Unreal remains a manual step.
