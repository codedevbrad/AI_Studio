# Studio Inspiration Library

[Phase 14](roadmap/14-library.md) · Branch `feature/inspiration-library`

Open Inspiration from the global navigation, even with an empty Projects library. Discover, Art Direction, Collections and Favourites belong to the studio. Do not attach references to a game, alter M01 or change the project wizard in this phase.

## Library design

Use a local SQLite catalogue separate from game records. Keep relative paths, stable identities, file hashes, source notes, generation prompts and many-to-many classifications. Category or collection changes never move the original. Store media outside the checkout under `C:\coding\codex\inspiration` by default. Select storage in Settings. A move must verify the destination before switching. Keep the source available for recovery.

The supplied vocabulary has 17 categories, 53 visual styles in six families and 34 independent thematic aesthetics. Game names illustrate the vocabulary. They are not bundled artwork.

## Media workflow

Import local stills, GIFs and rendered animation clips. Use lightweight gallery previews and start playback only on demand. An active Codex chat can register generated files with their brief and credit. Preparing a request does not start a provider or spend allowance.

## Recovery and review

Back up media plus portable catalogue metadata to a separate folder. Check content integrity before restoring. A missing file must stay identifiable. Exercise recovery, bad input and project independence with disposable files. Cloud providers, scheduled backups and project linking are later work.
