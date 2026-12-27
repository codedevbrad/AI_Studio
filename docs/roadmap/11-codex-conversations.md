# 11 · Codex Conversations

[Roadmap](README.md) · [Next phase](12-windows-release.md)

**Goal** — Revisit your questions and Codex replies across AI Studio and link selected discussions to the games and work they inform.

**Depends on** — Phase 03 project identities, Phase 06 features and decisions, and Phase 07 tasks.

## Deliverables

1. Start with a read-only trial against a user-selected Codex desktop conversation. Verify supported history access, pagination, message order and refresh. Document gaps in voice transcripts, attachments and live updates before expanding the integration.
2. Add Conversations to global navigation with a thread list, search, bookmarks and game filters. Display user questions and visible Codex answers with Markdown, code, tables and available images. Keep unavailable items clearly labelled.
3. Add a Conversations page to each game. Let the user preview and link a whole conversation, a message or a range of messages to one or more projects. Show only explicitly shared material in game views, searches and previews.
4. Keep Codex as the original source. Use SQLite for a local cache of selected content, source identifiers, bookmarks and links. Refresh without duplication. Support unlinking a game and clearing a local copy without deleting source history.
5. Link discussions to features and tasks. Let the user review a proposed task, feature, decision or documentation excerpt before saving it with a source reference. Reading a message cannot run work, grant approval or change game files.

## Exit checks

- [ ] Verify an authorised read-only desktop thread and test repeated refresh, older pages, offline access and missing media with disposable fixtures.
- [ ] Link different excerpts from one mixed chat to two games. Confirm search, bookmarks, attachments and surrounding messages respect the selected scope after restart and project switching.
- [ ] Confirm unlinking one game preserves the other links. Clearing the local copy leaves the original conversation intact.
- [ ] Verify that cancelling a proposed task or decision saves nothing. Confirm an accepted item retains its source reference and raw chats stay out of logs and default exports.
