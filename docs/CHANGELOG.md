# Changelog

All notable changes to DreamLand are documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [Unreleased]

### Planned

- Assisted survey-plan photo import: suggest edges and corners for the owner to confirm, never auto-trusted.
- Curved boundaries and additional item kinds (fence, open space, setback lines).
- Side-by-side comparison of saved layouts.
- Installable offline PWA and print-friendly export.

## [0.1.0] - 2026-12-19

First usable milestone: type in a survey plan, see the plot to scale, place a simple vision on it, check how it fits, save it locally, and export an image.

### Added

- **Survey entry**
  - Bearings and distances: whole-circle bearings (`80°32'16"`) and quadrant bearings (`N12°30'E`), in DMS or decimal degrees, with add/remove side rows.
  - Corner coordinates: eastings and northings, with add/remove corner rows.
  - Metres or feet, switching units converts distances, coordinates and the stated area so the physical plot is unchanged.
  - Live preview drawn to scale with computed area, perimeter, closure gap and ratio, and a comparison against the stated area on the plan. Mismatches are surfaced, not hidden.
  - Row-level validation messages that keep the rest of the form usable.
  - Four original synthetic demo plots: starter rectangle (1,500 m²), irregular five-sided plot (~1,779.04 m²), US corner lot in feet (~18,779.67 sq ft) and a four-corner coordinates plot (1,184 m²).
- **Vision workspace**
  - SVG plot view with a truthful world-to-screen scale, corner beacons and labels, bearing/distance edge labels, a scale bar, a north arrow, and a *Survey labels* toggle.
  - Palette with House, Road, Crop plot and Tree items; click to add, drag on the plot to move, or select and edit in the inspector (label, width, depth, diameter, rotation, easting/northing).
  - Duplicate and remove actions; selected item highlight; out-of-bound parts of a footprint are shown hatched on the plot.
- **Honest fit checks**
  - Covered area and open space from the union of footprints clipped to the real plot polygon (no double counting; concave plots handled correctly).
  - Per-item status: *Fits inside* with clearance to the nearest boundary, *Crosses boundary* with percentage inside and area outside, or *Outside plot*.
  - Overlap detection between every pair of items, with shared area, warnings when something sits outside or across the boundary, and an overlap notice worded as "overlap".
- **Persistence and export**
  - Saved layouts and an autosaved working draft in `localStorage` (`dreamland.layouts.v1`, `dreamland.working.v1`).
  - Shareable PNG export (2400 × 1650 px) rendered from a 1600 × 1100 sheet with title, date, plot, legend, north arrow, scale bar and the mandatory notice.
- **Trust and privacy**
  - The notice **"For visualization only. Confirm boundaries with a licensed surveyor."** is shown on every screen that displays a plot and is baked into exported images.
  - No backend, accounts, analytics or network calls; data stays in the browser.
- **Project scaffolding**
  - Unit tests for units, bearings, traverse solving, draft evaluation, fit checks and item catalog helpers (6 files, 71 tests).
  - Playwright visual changelog script (`scripts/visual-changelog.mjs`) that drives the real UI and writes timestamped screenshots.
  - `README.md`, `CONTRIBUTING.md`, `.github/` issue and pull request templates, CI workflow (type-check, test, build), and this changelog.

### Visual record

First timestamped capture set — **v0.1.0**, 2026-12-19 22:44:02 UTC (details in [`visual-changelog/README.md`](visual-changelog/README.md)):

- `docs/visual-changelog/v0.1.0_20261219T224402Z_01-entry.png`
- `docs/visual-changelog/v0.1.0_20261219T224402Z_02-entry-preview.png`
- `docs/visual-changelog/v0.1.0_20261219T224402Z_03-workspace.png`
- `docs/visual-changelog/v0.1.0_20261219T224402Z_04-boundary-check.png`
- `docs/visual-changelog/v0.1.0_20261219T224402Z_05-export-sheet.png`

### Known limitations

- Photo upload and extraction from survey-plan images are not implemented yet; entry is manual.
- Boundaries must be straight-sided; curved edges, fences, easements and contours are not supported.
- No zoom/pan in the workspace — the plot auto-fits the canvas.
- Saved layouts cannot yet be compared side by side.
