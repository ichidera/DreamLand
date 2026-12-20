# Changelog

All notable changes to DreamLand are documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [Unreleased]

### Planned

- Photo import refinements: corner-point tables, trees/markers, handwriting and tilted photos, always owner-confirmed.
- Curved boundaries, setbacks, easements and contours.
- Side-by-side comparison of saved layouts.
- Installable offline PWA and print-friendly export.

## [0.2.0] - 2026-12-20

Second milestone: survey photos can be read locally and assigned by hand, the vision palette covers every common land feature with resize handles, fit checks break land use down by category, and the plot can be seen as a labelled 2.5D illustration.

### Added

- **Local photo import (on-device OCR + tap-to-assign)**
  - Choose or drop a survey plan image (JPEG, PNG, WebP or BMP; 25 MB limit) or use the synthetic sample plan. The photo stays in the browser.
  - Image preparation (grayscale, contrast stretch, upscaling for small images) and Tesseract.js OCR in a Web Worker, lazily loaded only when importing. Upright pass runs first; 90°/270°/180° passes run only when the upright result looks weak.
  - OCR engine files are copied from installed npm packages (`tesseract.js`, `@tesseract.js-data/eng`) into gitignored `public/ocr/` by `scripts/vendor-ocr-assets.mjs` at `postinstall`; no CDN or runtime fetch is used.
  - Candidate finder recognizes whole-circle and quadrant bearings, distances, areas and unit hints, with editable/original/raw text, confidence and normalised boxes. Nothing is auto-placed.
  - Import dialog overlays tappable candidate chips on the photo; assign chip → target or target → chip, with kind compatibility checks and plain-language refusals. Edit a value before assigning; add or remove sides (starts at four); set plotted name, stated area and inferred/overridden units; review low-confidence readings; apply into the normal editable survey entry form.
  - Applying an import always shows a "Please check these before you trust the import" reminder on the entry screen, followed by any unreadable/low-confidence reader flags.
  - Plans without bearings can use the area-based quadrilateral estimate from the reader contract; it is explicitly labelled as estimated rather than treated as a measured shape.
- **Optional corrections log (off by default)**
  - Opt-in consent toggle in the import dialog; stores corrected readings in local `localStorage` only (field, text before/after, units, confidence, app version `0.2.0`, and a small JPEG crop of the reading; capped at 120).
  - Panel with count, saved confirmation, JSON export with privacy note, and delete; nothing is uploaded.
- **Expanded vision catalog**
  - Nine kinds: House (`building`), Driveway (`road`), Path, Pool, Lawn, Crop plot, Tree, Plant and Fence, with categories built, paved, planted, water and open lawn.
  - Optional height field for House, Tree and Plant (used only for the perspective illustration; fit checks remain flat/to scale). Fence is a length-and-rotation line item.
  - Shape-aware inspector fields (width/depth, diameter, length, height, rotation, position, label), duplicate/remove, and local-storage validation for the new kinds and shapes.
  - Flat-view resize handles: four rectangle corners (opposite corner anchored, rotation respected, minimum sizes enforced), one circle radius handle, and two fence endpoint handles. Handles are UI-only and hidden in perspective view.
- **2.5D perspective illustration view**
  - `Flat | Perspective` toggle in the workspace. Perspective uses a screen-based ground projection (yaw 35°, depth squash 0.56, height scale 0.72), far-to-near depth sorting, extruded building wall faces, crown/trunk tree sprites, plant sprites, fence posts/rails and soft ground shadows.
  - Clearly marked "Perspective illustration · not to scale"; survey labels and resize handles are disabled, and dragging moves items along the ground only. The fit panel keeps reporting flat, scaled values.
- **Fit check expansions**
  - Fit panel now reports Plot area, Covered, Free ground, coverage bar and land use by kind (Built, Paved, Planted, Water, Open lawn).
  - Fence lines report inside length/outside length and boundary clearance only; fences are excluded from used area, category areas and overlap checks. Area items clipped/union-covered logic remains for footprints.
  - Added polygon segment-inside fraction and segment-to-boundary minimum distance helpers with tests.
- **Export updates**
  - New export supports the active view: flat exports keep scale bar, north arrow and edge labels; perspective exports render the illustration, state "(not to scale)" in the subtitle, add an explanatory note and omit scale bar/north arrow.
  - Legend supports all item kinds, uses line swatches for fences with length ("long"), and caps at eight entries with a "+ N more" indicator.
- **Tests and docs**
  - Domain tests for import candidates, reading-to-draft/area estimate, expanded catalog and fit rules, resize geometry, projection and polygon helpers; suite now 11 files / 127 tests.
  - Updated README, CONTRIBUTING, scripts docs, visual-changelog capture script and this changelog.

### Changed

- Workspace palette shows all nine kinds in a two-column grid with fence spanning the row; workspace header carries the flat/perspective toggle; palette helper text explains resize and fence semantics.
- Inspector and fit panel wording updated for the expanded catalog ("Covered" / "Free ground", land-use category breakdown, line-item notices).
- Saved-layout storage validates new kinds, shapes and optional positive `heightM` while keeping v0.1 layouts loadable.
- Export sheet accepts `viewMode`, renders `PerspectiveScene` when appropriate and passes the active view through the PNG export flow.
- App version bumped to `0.2.0` (`package.json`, lockfile, corrections log metadata); `postinstall` now vendors OCR assets.

### Removed

- Temporary porting reference kit and specs, removed once their reading contract, adapter and guidance were implemented and verified inside DreamLand.

### Visual record

Second timestamped capture set — **v0.2.0**, 2026-12-20 06:03:34 UTC (details in [`visual-changelog/README.md`](visual-changelog/README.md)):

- `docs/visual-changelog/v0.2.0_20261220T060334Z_01-entry.png`
- `docs/visual-changelog/v0.2.0_20261220T060334Z_02-entry-preview.png`
- `docs/visual-changelog/v0.2.0_20261220T060334Z_03-import-photo.png`
- `docs/visual-changelog/v0.2.0_20261220T060334Z_04-workspace.png`
- `docs/visual-changelog/v0.2.0_20261220T060334Z_05-flat-resize.png`
- `docs/visual-changelog/v0.2.0_20261220T060334Z_06-perspective.png`
- `docs/visual-changelog/v0.2.0_20261220T060334Z_07-export-sheet.png`
- `docs/visual-changelog/v0.2.0_20261220T060334Z_08-export-perspective.png`

### Known limitations

- Photo import reads printed measurement text only; it does not detect corner-point tables, sketches, trees/markers, seals or handwriting, and tilted/photographed plans may read poorly. OCR candidates are heuristic and can be missed or misread; owner assignment/editing is always required.
- The optional corrections log stores data only in this browser and caps at 120 entries; exporting it is a manual JSON download.
- Perspective is a flat-ground illustration only — no true 3D, terrain/contours, sun/shade simulation or multi-storey buildings. Heights affect illustrations only, not fit checks.
- Fences are straight line items only; curved boundaries and curved fences are not supported. Fences do not participate in area or overlap calculations.
- Still no zoom/pan in the workspace (the plot auto-fits the canvas), no side-by-side saved-layout compare, no PWA/offline install and no print-friendly PDF.
- OCR engine assets add roughly 12 MB of locally served files in `public/ocr/` (generated at install, not committed); the first read can take tens of seconds depending on the device.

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
