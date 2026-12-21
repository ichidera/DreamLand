# DreamLand

**See your vision for your land.** DreamLand turns the bearings, distances or corner coordinates from a survey plan into a scaled, interactive plot. Import a photo of a plan locally, place a house, drive, lawn, trees, pool or fence on it, check how everything fits against the real boundary, save alternatives, and export a shareable image in flat or illustrated perspective view.

> **For visualization only. Confirm boundaries with a licensed surveyor.**
> DreamLand is not a surveying, legal or engineering product.

![DreamLand workspace: the synthetic five-sided demo plot with a home, drive, lawn, path, pool, crop plot, tree, plant and garden fence, all inside the boundary](docs/visual-changelog/v0.4.0_20261221T160004Z_04-workspace.png)

_v0.4.0 milestone capture (2026-12-21 16:00 UTC). See the [visual changelog](docs/visual-changelog/README.md) for every timestamped capture, including owner-selected crop photo import, resize handles, workspace zoom/pan, side-by-side comparison, local sharing, the 2.5D illustration view and both export styles._

## Status — v0.4.0

DreamLand runs entirely in the browser with no account, no backend and no analytics.

**Working now**

- **Enter a plot** by bearings and distances (whole-circle `80°32'16"` or quadrant `N12°30'E` bearings, DMS or decimal) or by corner coordinates (eastings and northings), in metres or feet.
- **Live preview** drawn to scale: computed area, perimeter, closure gap and closure ratio, and a check against the area printed on your plan.
- **Synthetic demo plots** to explore: a 50 × 30 m rectangle, an irregular five-sided plot, a US corner lot in feet, and a four-corner coordinates plot.
- **Import from a photo (experimental), locally.** Choose or drop a survey plan image (JPEG, PNG, WebP or BMP), or try the synthetic sample plan. **Photo import is experimental and not a dependable time-saver yet.** Zoom and pan the plan in a stage beside the assignment table, rotate the photo in 90° steps if it is sideways, then draw a small box around one number or bearing — or tap it. Only that crop is sent to the local on-device reader; it tries rotation passes and upscaling, tolerates common minute/degree delimiter swaps, returns at most one editable candidate, and you tap the reading and its field (or the field and the reading) to assign it. The plan stays beside the table so you can verify each reading visually. Nothing is placed automatically, every value stays editable afterwards, and the whole-page read remains only as an explicit experimental fallback. The photo is never uploaded, and the OCR engine assets are served by this app itself — no CDN or runtime download. On the same eight real plans the earlier whole-page reader scored 7/47 distances, 0/47 full bearings and 2/13 stated areas; the owner-selected crop reader scored **15/47 distances (31.9%), 7/47 complete bearings (14.9%) and 11/13 stated areas (84.6%)**. A photo with a long edge of 1024 px or less warns as soon as it loads, the empty state lists capture tips (hold the phone flat, use even light, fill the frame, or photograph the plan in sections), and a missed crop that is too small suggests zooming in or retaking the photo. Those results are still not dependable — read the privacy-safe [OCR evaluation](docs/OCR-EVALUATION.md) for method, ablations, timings and limits.
- **Optional corrections log, off by default.** If you opt in, owner corrections are kept only in this browser: the field, text before and after, units, confidence, app version and a small crop of the reading. Review, export as JSON or delete at any time.
- **Expanded vision palette:** House, Driveway, Path, Pool, Lawn, Crop plot, Tree, Plant and Fence. Add from the palette; drag to move; change label, size, position, rotation and optional height (House, Tree, Plant) in the inspector; duplicate or remove. Flat view has resize handles — rectangle corners (keeping the opposite corner anchored and respecting rotation), a radius handle for circles, and endpoint handles for fences.
- **Two views, honestly labelled:** *Flat* is the precise, top-down, to-scale view with survey labels, scale bar and north arrow. *Perspective* is a 2.5D illustration — extruded building walls, tree and plant sprites, fence posts and rails, soft shadows and depth sorting — that is explicitly **not to scale**; survey labels and handles are hidden there, and dragging moves items along the ground only.
- **Workspace zoom and pan:** scroll the mouse wheel or pinch to zoom around the pointer, drag empty canvas to pan, or use the on-canvas `−` / zoom % / `+` / **Reset** controls. It works in both Flat and Perspective views; the scale bar and edge labels follow the zoom, while export and fit checks always use the fitted, unscaled geometry.
- **Honest fit checks** that update live in both views: covered and free ground area, land use by category (built, paved, planted, water, open lawn), coverage bar, clearance to the boundary, % inside / area outside when an item crosses the boundary, and overlap detection between items. Out-of-bound parts are hatched on the flat plot. Fences are line items: length and clearance only, not counted as land area or overlaps.
- **Saved layouts** and an autosaved working draft in this browser's `localStorage`.
- **Side-by-side comparison:** choose **Compare** on any saved layout to see it beside the current draft in flat previews drawn at the same scale. Cards show each layout's plot area, coverage, covered and free ground, item count and fit flags; a delta table reports saved-minus-current differences for plot area, coverage (percentage points), covered/free ground, all five land-use categories and item count. You can switch the saved layout from the dialog; the boundary notice stays in view.
- **Local sharing:** **Share** opens a dialog that renders the PNG sheet on your device, shows a preview, offers your device's share sheet when it supports PNG files, always offers a PNG download as fallback, and provides a copyable privacy-safe plain-text summary (areas, coverage, land use, item/fit counts, view label and the boundary notice). Nothing is uploaded and no network request is made.
- **PNG export** of a shareable 2400 × 1650 sheet (from a 1600 × 1100 design) reflecting the current view: flat exports keep the scale bar, north arrow and survey labels; perspective exports carry the illustration note and omit scale/north arrow. Both include the plot, legend (including fence lengths), date and mandatory notice.

**Not in v0.4.0 yet** (see [Roadmap](#roadmap))

- Photo import reads printed measurements only and, as the [OCR evaluation](docs/OCR-EVALUATION.md) shows, still misses most distances and complete bearings on real plans. It does not detect corner-point tables, trees/markers, handwriting or tilted photos reliably — the owner always confirms them.
- Curved boundaries, setbacks, easements and contours; true 3D terrain, sun/shade or multi-storey buildings.
- Installable/offline PWA packaging and print-friendly PDF export.

## Quick start

Requirements: **Node.js 22 or newer** and npm.

```bash
npm install
npm run dev
```

`npm install` also runs `scripts/vendor-ocr-assets.mjs`, which copies the OCR worker, LSTM WebAssembly builds and English model from the installed npm packages into the gitignored `public/ocr/` folder. Nothing is fetched at runtime. If that folder is missing, run `npm run postinstall` (or `node scripts/vendor-ocr-assets.mjs`); if a read starts without it, the photo reader stops with that instruction and never falls back to a remote engine. The clean-install/import path was verified from a fresh clone as part of the [OCR evaluation](docs/OCR-EVALUATION.md).

Open the URL Vite prints (usually <http://localhost:5173>). Pick a demo plot or type your own dimensions, press **Open in workspace**, and start placing things. To try the experimental photo import, press **Open photo import** and choose the synthetic sample plan, then draw a box around one value.

```bash
npm run build       # type-check and build the production bundle into dist/
npm run preview     # serve the production build locally
npm test            # run the domain test suite once
npm run typecheck   # strict TypeScript check
```

The first local OCR read starts the local engine in the browser; reading a selected crop is much faster than the explicit whole-page fallback, and the worker is reused across boxes in one import. Nothing leaves your device.

### Scripts

| Script | What it does |
| --- | --- |
| `npm run dev` | Start the Vite dev server with hot reload. |
| `npm run build` | Run `tsc --noEmit` and build `dist/`. |
| `npm run preview` | Serve the built `dist/` bundle. |
| `npm run typecheck` | Strict TypeScript check, no emit. |
| `npm test` / `npm run test:watch` | Run Vitest once / in watch mode. |
| `npm run postinstall` | Copy OCR engine files from installed packages into gitignored `public/ocr/`. |
| `npm run visual:changelog -- vX.Y.Z` | After `npm run build`, drive the real UI with Playwright (including local sample crop reads, zoom/pan, comparison, sharing and exports) and write timestamped screenshots into `docs/visual-changelog/`. |
| `scripts/archive-repository.ps1` / `.sh` / `.py` | Make a git-aware ZIP of the repository (see [`scripts/README.md`](scripts/README.md)). |

The visual changelog capture uses an installed Edge or Chrome through Playwright. Override the browser with `PW_CHANNEL=chrome` (or `msedge`).

## How precision and honesty are handled

- **Units:** everything is stored and computed in metres (`1 ft = 0.3048 m`). Switching display units converts typed values and the stated area so the physical plot stays the same.
- **Closure:** bearings and distances are solved as a traverse. The leftover closing gap is reported as a distance and a ratio (for example `1 : 29,063`, `0.006 m` gap) instead of being hidden; coordinate entry needs no closure figure.
- **Area:** computed from the solved corner coordinates. If you enter the area printed on the plan, DreamLand shows both numbers and how far apart they are, in display units and percent.
- **Photo readings:** OCR only proposes candidate text on the picture. Nothing is assigned until the owner taps a pair; unreadable values stay blank rather than being guessed. Applying an import always shows a review reminder on the entry screen, plus any low-confidence or unreadable flags. If a plan has four side lengths and a stated area but no bearings, the import falls back to an **estimated** quadrilateral and labels that estimate clearly — four sides and an area do not define a unique shape.
- **Fit checks:** footprints are clipped against the real plot polygon, not a bounding box. Covered area is the union of all footprint polygons clipped to the plot, so overlapping items are never counted twice. Each area item reports *Fits inside* (with clearance to the nearest boundary), *Crosses boundary* (with % inside and area outside) or *Outside plot*; every overlapping pair is flagged with its shared area. Fences report line length and clearance only and are excluded from used area, category areas and overlap checks.
- **Approximations:** tree canopies and plants are circles approximated as 64-sided polygons for area and clipping maths; buildings are rectangular footprints with an optional height used only for the perspective illustration. The flat view is the reference for scale and distances; the perspective view is an illustration only and never feeds fit calculations.
- **Comparison:** both previews are flat and share the same pixels-per-metre scale (the tighter-fitting plot sets the scale; each plot is centred in its own card). Every delta is explicitly saved minus current. Coverage is shown in percentage points and land-use deltas reuse the clipped category areas, so overlapping items and fences are counted the same way as the fit panel.
- **Sharing stays local:** the PNG sheet and summary are generated in the browser. The system share sheet is called only when you press **Share image…** and the browser reports PNG file sharing support; otherwise the PNG is downloaded. The preview and share image include the mandatory notice, and the summary repeats it.
- **Boundaries are not legal:** the mandatory notice, **"For visualization only. Confirm boundaries with a licensed surveyor."**, appears on every screen that shows a plot, in the import dialog, on both workspace views, in the comparison and share dialogs, in the shared summary and on exported/shared images.

## Privacy

- There is no backend, no analytics and no external CDN or runtime fetch. Your draft, layouts and any opt-in corrections stay in this browser's `localStorage` (`dreamland.working.v1`, `dreamland.layouts.v1`, and only if enabled `dreamland.reader-corrections.v1` with consent key `dreamland.reader-corrections-consent.v1`).
- The photo reader runs in a Web Worker created from locally served files (`public/ocr/`, generated at install from the installed npm packages). The photo is read only in the browser and is never uploaded. Only the owner-selected crop goes to the worker, which is reused across boxes and torn down when the import closes. The reader module and engine only load after an owner starts a read.
- Sharing is one-way and owner-initiated: the PNG and summary are created locally. Nothing is sent until the owner uses the browser/OS share sheet, downloads the file or pastes the summary. There is no backend upload path.
- The corrections log is **off by default**. When enabled it stores corrected readings and a small JPEG crop locally, caps the list at 120 entries, and offers JSON export and deletion. It never sends anything.
- Real survey plans carry names, seals, addresses and registration details. They are **never** committed to this repository. The demo plots are original, synthetic inputs defined in [`src/domain/survey/demo-surveys.ts`](src/domain/survey/demo-surveys.ts), and the sample plan offered in the import dialog is a synthetic image in [`public/sample-plans/sample-survey-plan.png`](public/sample-plans/sample-survey-plan.png); any local reference material lives in gitignored folders.

## Project structure

```text
src/
  app/            top-level app shell, state, autosave, header
  domain/         pure TypeScript, no UI dependencies
    units/        metres ↔ feet, formatting, lenient number parsing
    geometry/     vectors, polygon area, centroid, boundary distance, clipping helpers
    survey/       bearing parsing, traverse solver, draft evaluation, demos, disclaimer
      import/     reading contract, OCR candidates, reading-to-draft, area-based quadrilateral estimate
    vision/       item catalog, footprints, fit checks, resize handles
    shared/       small shared helpers
  features/
    survey-entry/ entry form, coordinate editor, live preview, import launch
    import/       owner-selected crop reader (experimental), zoomable photo stage, tap-to-assign dialog, optional corrections log
    plot-view/    flat SVG scene, world→screen transform, zoom/pan helpers, labels, scale bar, north arrow, drag/select
      projection/ 2.5D illustration projection and SVG renderer
    workspace/    palette, inspector, fit panel, workspace layout
    compare/      shared-scale saved-layout comparison dialog and metric helpers
    share/        local share dialog (PNG preview, Web Share/download, copyable summary)
    export/       1600 × 1100 export sheet → PNG via SVG + canvas (flat or perspective)
    layouts/      localStorage schema and saved-layout UI
  ui/             small shared UI primitives (including the modal shell)
  styles/         design tokens and base styles
public/
  sample-plans/   synthetic sample survey plan for trying photo import
  ocr/            OCR worker, WASM and English model; generated at postinstall, gitignored
docs/
  About.md        product vision and background
  OCR-EVALUATION.md  privacy-safe aggregate accuracy and fresh-clone validation report
  CHANGELOG.md    running changelog
  visual-changelog/  timestamped screenshots + index
scripts/          visual changelog capture, OCR asset vendoring and repository archiving
```

The stack is TypeScript (strict), React 19, Vite, and Vitest, with [`polygon-clipping`](https://github.com/mfogel/polygon-clipping) for polygon boolean operations, [`tesseract.js`](https://github.com/naptha/tesseract.js) with the `@tesseract.js-data/eng` model for local OCR, and Playwright for the visual changelog.

## Roadmap

- **Photo import refinements (experimental):** improve real-plan accuracy further (currently 31.9% distances, 14.9% complete bearings, 84.6% areas with owner-selected crops on eight plans), then add human-confirmed corner coordinates, tree/marker notes and harder photos (handwriting, tilt, low light), always keeping candidate assignment owner-driven. Do not train a model while the plan set is this small.
- **More survey shapes:** curved boundaries (arc/chord), setbacks, easements and contours.
- **Offline use and print:** installable PWA with local-first storage, print-friendly PDF export and clearer metric/imperial sheet options.

See [`docs/About.md`](docs/About.md) for the product background and [`docs/CHANGELOG.md`](docs/CHANGELOG.md) for what changed in each release.

## Contributing

Contributions are welcome. Read [`CONTRIBUTING.md`](CONTRIBUTING.md) first — especially the privacy rules about real survey plans and the changelog + visual-changelog expectations.

## License

[Apache License 2.0](LICENSE).

DreamLand is a visualization aid. It does not produce legal boundaries, titles or approvals. Always confirm boundaries with a licensed surveyor.
