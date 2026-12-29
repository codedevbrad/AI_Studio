# Studio Inspiration Library

[Phase 14](roadmap/14-library.md) · Branch `feature/inspiration-library`

Open Inspiration from the global navigation, even with an empty Projects library. Discover, Categories, Collections and Favourites belong to the studio. References are independent of game projects. The project wizard and M01 stay unchanged.

Open **Categories** to browse all 16 cards. The two pickers above the cards work independently.

- **Art style** groups 53 styles into six families. Browse a family, then choose an individual style or **Select whole family**. A family matches any of its styles.
- **Thematic style** groups 34 themes with example games. Choose a theme alone or combine it with the art style.
- **Apply** updates the counts and gallery. **Cancel** or Escape discards the draft. **Clear style filters** removes both selections.

A reference counts once in the total and once per matching category. Open a card to search its matching references. **Clear search filters** resets only the local search and extra filters. **All categories** returns to the cards with your style selections intact. Switching to Discover, Collections or Favourites leaves those views unfiltered by the pickers.

## Library design

Use a local SQLite catalogue separate from game records. Keep relative paths, stable identities, file hashes, source notes, generation prompts and many-to-many classifications. Category or collection changes never move the original. Store media outside the checkout under `C:\coding\codex\inspiration` by default. Select storage in Settings. The desktop verifies each copy before switching and retains the original folder for recovery.

The library has 16 categories, 53 visual styles in six families and 34 independent thematic aesthetics. Game names illustrate the vocabulary. They are not bundled artwork.

When opening an older library or restoring a backup, AI Studio removes the retired Art Direction category from references and keeps their other categories. If it was their only category, they move to General Inspiration. This leaves media files, collections and the Game Art Direction planning card in each game untouched.

## Media workflow

Import local stills, GIFs and rendered animation clips. Use lightweight gallery previews and start playback only on demand. An active Codex chat can register generated files with their brief and credit. Preparing a request does not start a provider or spend allowance.

## Recovery and review

Back up media plus portable catalogue metadata to a separate folder. Check content integrity before restoring. A missing file must stay identifiable. Exercise recovery, bad input and project independence with disposable files. Cloud providers, scheduled backups and project linking are later work.

## Browse and organise

1. Open **Inspiration → Discover**. Add up to 100 local files at once using **Add media** or drop files onto the page. Paste a copied image with Ctrl+V. One set of classifications applies to the batch. Edit individual items afterwards.
2. Images and GIFs are limited to 64 MiB each, 64 megapixels and 16,384 pixels per side. Use JPEG, PNG, WebP, GIF, MP4 or WebM. Video is limited to 2 GiB each. Playback depends on Electron codec support. Use rendered clips for animation. No Blender scenes or Unreal assets are loaded.
3. Compare the grid and masonry views, change thumbnail size and open a reference. Use Left, Right and Escape in the viewer. Start video or GIF playback explicitly. Previews near the viewport are decoded locally. Missing media keeps its record.
4. Use the heart for Favourites. Create a named moodboard in **Collections**, then edit a reference with the pencil to assign multiple boards, categories, styles, themes, notes and tags. Removing a collection keeps the media. A duplicate file is skipped by content hash.
5. From Categories, **Add media** and **Generate with Codex** prefill the open category, individual art style and theme. A whole family is a browsing choice only. Choose a specific style when importing to make the new item appear in that family. These filters never change a game.

## Generate with Codex

Choose **Generate with Codex** to prepare a brief for an image, GIF, video or animation clip. Copy it into an active Codex conversation. The app does not call an external provider. Only a completed local file can be imported. Availability of generation depends on the active session.

For authorised studio-wide imports, open Inspiration at least once. From this checkout, pass one UTF-8 JSON object per file to `npm run --silent inspiration -- import` on standard input. Example in PowerShell, replacing the example path with an actual local file:

```powershell
@{
  path = 'C:\Art\Pines.png'
  title = 'Pines in mist'
  source = 'Codex'
  categories = @('Environments', 'Mood & Atmosphere')
  styles = @('Hand-Painted')
  themes = @('Post-Apocalyptic')
  prompt = 'Paint overlapping pine silhouettes disappearing into morning mist.'
} | ConvertTo-Json -Compress | npm run --silent inspiration -- import
```

Supply the absolute path. Other fields are optional. The desktop and CLI share validation and support existing collection names. Verify the returned ID and revision. The open library checks for changes every 2.5 seconds. Files copied by hand into the media folder are not registered. No selected game or project database is needed.

## Storage and recovery procedure

The local catalogue is `%APPDATA%\AI Studio\inspiration.sqlite`. The media root contains only managed originals under Images, GIFs and Videos. Choose a local empty folder outside repositories and separate from the previous root. Avoid junctions, links and network paths. **Change folder** copies and verifies the originals before switching. Keep the previous copy until satisfied. **Verify files** reports missing or changed IDs.

Use **Back up library** to save a snapshot into an empty directory, preferably on another drive. Keep the media, `catalogue.json` and `catalogue.sha256` together. Backups include private prompts and source notes. Checksums detect damage and do not establish authorship. Only restore trusted backups.

To recover, back up any current work first. Choose **Restore from backup**, select the backup, choose a separate empty destination, then review the replacement warning. The application validates the snapshot before replacing the active catalogue. Previous originals remain on disk. This operation replaces current metadata and does not merge changes. Run **Verify files** afterwards.

The local implementation supports up to 10,000 items and 100 collections. Portable backup metadata is limited to 64 MiB. Scheduled backups and cloud storage remain future work.

## Repeatable checks

- `npm test -- tests/inspiration` exercises the catalogue, SQLite, import, filters, byte ranges, handoff, move and recovery.
- `npm run build` followed by `npm run smoke:inspiration` exercises the packaged renderer and isolated bridge in a temporary profile. Append `-- --snapshot` to the smoke command to capture review images in out.
- `npm run verify` covers the complete suite and general desktop walkthrough. `npm run smoke:dev` exercises the development server.
