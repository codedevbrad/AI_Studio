# Appearance

AI Studio starts with **Mineral** and **Cyan**. The palette button in the top navigation opens Quick theme. Choose a base for the workspace and an accent for controls, then select **Apply**. Press Escape or close the picker to discard the preview.

Open **Settings → Appearance** for larger previews and **Custom colour**. **Restore defaults** previews Mineral and Cyan. Select **Apply theme** to save or **Cancel** to keep your previous choice. Resetting workflow preferences leaves appearance alone.

The same choice applies across games on this desktop profile. The swatch keeps your exact colour. AI Studio lightens the accent on controls when necessary to keep text readable. Artwork, game media and employee appearances retain their own colours.

## Acceptance checks

- Run `npm run check` for the build, palette contrast checks and saved preference compatibility. Run `npm run smoke` against the build for preview, dismissal, reload, quick apply, layout and navigation in a temporary Electron profile. Run `npm run smoke:inspiration` for the library.
- At 640 × 560, 1120 × 760 and a larger desktop size, check all four previews, the accent labels, the current breadcrumb and every navigation destination. In the compact menu open Switch game, cancel and return to the same page.
- With an unsaved edit, preview a different theme and cancel. Check the text and scroll position. Apply a custom colour, switch games and restart. Confirm that the same pair appears in Settings.
- On Windows, try dragging the header, Snap, maximise, restore and mixed monitor scaling. Check that the window buttons stay clear of project actions, media controls and dialogs. Closing a project must leave the app open.
- Check keyboard focus, radio selection with arrow keys, reduced motion and Windows contrast themes. Verify that status messages and destructive actions remain identifiable with any accent.
