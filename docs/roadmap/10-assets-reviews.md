# 10 · Assets, previews and reviews

[Roadmap](README.md) · [Next phase](11-unreal-playtesting.md)

**Goal** — Let the technical director inspect a specific revision and approve it or request changes.

**Depends on** — Phase 03 project isolation, Phase 06 review states and Phase 07 file evidence.

## Deliverables

1. Build an asset catalogue for concept art, textures, models, animation, audio, materials, UI, code, documentation and Unreal packages. Index project-relative locations, creators, tasks, timestamps and revision identities.
2. Generate bounded previews for supported formats. Cache by revision and invalidate on change. Fall back to metadata when a format needs Unreal tooling. Never execute active content from imported files.
3. Link tasks and feed entries to a revision inspector with comparisons, review comments and approval, rejection or revision requests. Record reviewer identity, time and rationale.
4. Preserve historical decisions and distinguish available source versions from metadata-only history. Invalidate pending approval when the file changes underneath the review.

## Exit checks

- [ ] Open a completed task, inspect its preview, request a revision and approve the replacement. Recover both decisions after restart.
- [ ] Reject paths escaping the project, including redirected directories. Handle oversized, corrupt, missing and unsupported files without freezing.
- [ ] Verify a new revision cannot inherit an old approval. Ensure unavailable historical content is clearly labelled.
