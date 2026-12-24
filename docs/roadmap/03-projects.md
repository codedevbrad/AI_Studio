# 03 · SQLite and project management

[Roadmap](README.md) · [Next phase](04-animated-studio.md)

**Goal** — Register multiple game projects and retain independent local records across restarts.

**Depends on** — Phases 01 and 02.

## Deliverables

1. Add a main-process repository using `node:sqlite` in Electron’s app data directory. Use versioned migrations, parameterised statements, transactions, foreign keys and a tested backup and recovery path.
2. Create studio project records with stable IDs, names, descriptions, optional artwork, directories and available engine metadata. Support registration before a game exists and importing an existing `.uproject` via a native picker.
3. Normalise Windows paths and check duplicate registrations. Validate file size and descriptor structure. Handle missing files, custom engine identifiers and moved directories without silently changing projects.
4. Add create, select, edit, relink and archive flows. Scope repository queries by project. Return narrow data objects over IPC. Keep game directories intact on archive.

## Exit checks

- [ ] Create two projects and restart. Verify project identity, selection and edits persist and remain isolated.
- [ ] Exercise paths with spaces, mixed case and Unicode. Reject invalid descriptors and duplicates with useful feedback.
- [ ] Test failed migration rollback and recovery from a backup on a disposable database.
- [ ] Import, relink and archive a fixture. Verify no Unreal files were modified or deleted.
