# Visual changelog

Screenshots with timestamps: a visual record of what DreamLand looked like at each milestone, so progress can be seen at a glance and old states are never silently lost.

Every milestone or commit that changes the interface gets a fresh, timestamped capture set in this folder. **Existing sets are never overwritten or replaced** — new captures are added alongside them.

## Naming

```text
<version>_<UTC timestamp>_<NN>-<label>.png
```

- `version` — the release being captured, for example `v0.1.0`.
- `UTC timestamp` — compact ISO-8601 in UTC, for example `20261219T224402Z` (2026-12-19 22:44:02 UTC). All images from one run share the same stamp.
- `NN-label` — step number and scenario: `01-entry`, `02-entry-preview`, `03-workspace`, `04-boundary-check`, `05-export-sheet`.

## How to capture

```bash
npm run build
npm run visual:changelog -- v0.1.0
```

The script (`scripts/visual-changelog.mjs`):

1. Serves the production bundle from `dist/` on `127.0.0.1` using Vite preview.
2. Launches a headless browser through Playwright — it tries the `PW_CHANNEL` channel if set, then installed Microsoft Edge, then Chrome, then bundled Chromium. Edge works on the current development machine, so no browser download is needed.
3. Clears `localStorage` so every run starts from a clean device.
4. Drives the real UI: loads the synthetic *Five-sided plot* demo, places a Home, Drive, Crop plot and two trees through the inspector, checks the fit panel, drags the Home across the boundary to show the honest fit warnings, restores it, and downloads the PNG export.
5. Writes screenshots to this folder and exits non-zero if the page reported any errors.

The demo layout is deliberately synthetic; real survey plans never appear in captures.

## Index

### v0.1.0 — 2026-12-19 22:44:02 UTC

First milestone. Viewport 1440 × 960 (full-page where noted). Export sheet is the 2400 × 1650 PNG downloaded from the app.

| # | File | What it shows |
| --- | --- | --- |
| 01 | [`v0.1.0_20261219T224402Z_01-entry.png`](v0.1.0_20261219T224402Z_01-entry.png) | Landing / plot entry screen in its empty state: unit and mode selectors, demo plots, blank edge table, live preview placeholder, mandatory notice. Full page. |
| 02 | [`v0.1.0_20261219T224402Z_02-entry-preview.png`](v0.1.0_20261219T224402Z_02-entry-preview.png) | Five-sided synthetic demo typed in: bearings and distances, live plot preview, closure ratio, stated-area match. Full page. |
| 03 | [`v0.1.0_20261219T224402Z_03-workspace.png`](v0.1.0_20261219T224402Z_03-workspace.png) | Workspace with Home, Drive, Crop plot and two trees all fitting inside the plot (19% coverage): palette, survey labels, scale bar, north arrow and fit panel. |
| 04 | [`v0.1.0_20261219T224402Z_04-boundary-check.png`](v0.1.0_20261219T224402Z_04-boundary-check.png) | Honest fit check after moving Home across the right boundary: hatched outside strip, "Crosses boundary" status, 70% inside / 41.97 m² outside, overlap with Tree 2 flagged, and the inspector values that produced it. Full page. |
| 05 | [`v0.1.0_20261219T224402Z_05-export-sheet.png`](v0.1.0_20261219T224402Z_05-export-sheet.png) | Shareable image PNG downloaded from the app (2400 × 1650): title, date, scaled plot, legend, north arrow, scale bar and the disclaimer baked in. |

## Conventions for future captures

- Run `npm run build` immediately before capturing so `dist/` matches the code being recorded.
- Pass the version as the first argument (`-- v0.2.0`, or `-- v0.1.1` for a fix release). Without an argument the prefix is `dev` — use that only for local experiments, and don't commit `dev_*` or `test_*` captures.
- Update the index above and add the filenames to [`../CHANGELOG.md`](../CHANGELOG.md) in the same commit as the images.
- Keep the scenario list stable (`01`–`05`) unless the UI changes, then describe the change in the index row.
