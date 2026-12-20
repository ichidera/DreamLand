# DreamLand

**See your vision for your land.** DreamLand turns the bearings, distances or corner coordinates from a survey plan into a scaled, interactive plot. Import a photo of a plan locally, place a house, drive, lawn, trees, pool or fence on it, check how everything fits against the real boundary, save alternatives, and export a shareable image in flat or illustrated perspective view.

> **For visualization only. Confirm boundaries with a licensed surveyor.**
> DreamLand is not a surveying, legal or engineering product.

![DreamLand workspace: the synthetic five-sided demo plot with a home, drive, lawn, path, pool, crop plot, tree, plant and garden fence, all inside the boundary](docs/visual-changelog/v0.2.0_20261220T060334Z_04-workspace.png)

_v0.2.0 milestone capture (2026-12-20 06:03 UTC). See the [visual changelog](docs/visual-changelog/README.md) for every timestamped capture, including local photo import, resize handles, the 2.5D illustration view and both export styles._

## Status — v0.2.0

DreamLand runs entirely in the browser with no account, no backend and no analytics.

**Working now**

- **Enter a plot** by bearings and distances (whole-circle `80°32'16"` or quadrant `N12°30'E` bearings, DMS or decimal) or by corner coordinates (eastings and northings), in metres or feet.
- **Live preview** drawn to scale: computed area, perimeter, closure gap and closure ratio, and a check against the area printed on your plan.
- **Synthetic demo plots** to explore: a 50 × 30 m rectangle, an irregular five-sided plot, a US corner lot in feet, and a four-corner coordinates plot.
- **Import from a photo, locally.** Choose or drop a survey plan image (JPEG, PNG, WebP or BMP), or try the synthetic sample plan. On-device OCR highlights distances, bearings and stated areas as tappable chips on the photo; you tap a reading and its field (or a field and its reading) to assign it. Edit any value before assigning, add or remove sides, set the plot name and units, then apply. Nothing is placed automatically, and every value stays editable afterwards. The photo is never uploaded, and the OCR engine assets are served by this app itself — no CDN or runtime download.
- **Optional corrections log, off by default.** If you opt in, owner corrections are kept only in this browser: the field, text before and after, units, confidence, app version and a small crop of the reading. Review, export as JSON or delete at any time.
- **Expanded vision palette:** House, Driveway, Path, Pool, Lawn, Crop plot, Tree, Plant and Fence. Add from the palette; drag to move; change label, size, position, rotation and optional height (House, Tree, Plant) in the inspector; duplicate or remove. Flat view has resize handles — rectangle corners (keeping the opposite corner anchored and respecting rotation), a radius handle for circles, and endpoint handles for fences.
- **Two views, honestly labelled:** *Flat* is the precise, top-down, to-scale view with survey labels, scale bar and north arrow. *Perspective* is a 2.5D illustration — extruded building walls, tree and plant sprites, fence posts and rails, soft shadows and depth sorting — that is explicitly **not to scale**; survey labels and handles are hidden there, and dragging moves items along the ground only.
- **Honest fit checks** that update live in both views: covered and free ground area, land use by category (built, paved, planted, water, open lawn), coverage bar, clearance to the boundary, % inside / area outside when an item crosses the boundary, and overlap detection between items. Out-of-bound parts are hatched on the flat plot. Fences are line items: length and clearance only, not counted as land area or overlaps.
- **Saved layouts** and an autosaved working draft in this browser's `localStorage`.
- **PNG export** of a shareable 2400 × 1650 sheet (from a 1600 × 1100 design) reflecting the current view: flat exports keep the scale bar, north arrow and survey labels; perspective exports carry the illustration note and omit scale/north arrow. Both include the plot, legend (including fence lengths), date and mandatory notice.

**Not in v0.2.0 yet** (see [Roadmap](#roadmap))

- Photo import reads printed measurements only; it does not yet detect corner-point tables, trees/markers, handwriting or tilted photos reliably. Candidates can be missed or misread — the owner always confirms them.
- Curved boundaries, setbacks, easements and contours; true 3D terrain, sun/shade or multi-storey buildings.
- Side-by-side comparison of saved layouts and installable/offline PWA packaging.

## Quick start

Requirements: **Node.js 22 or newer** and npm.

```bash
npm install
npm run dev
```

`npm install` also runs `scripts/vendor-ocr-assets.mjs`, which copies the OCR worker, LSTM WebAssembly builds and English model from the installed npm packages into the gitignored `public/ocr/` folder. Nothing is fetched at runtime. If that folder is missing, run `npm run postinstall` (or `node scripts/vendor-ocr-assets.mjs`).

Open the URL Vite prints (usually <http://localhost:5173>). Pick a demo plot or type your own dimensions, press **Open in workspace**, and start placing things. To try photo import, press **Import from a photo** and choose the synthetic sample plan.

```bash
npm run build       # type-check and build the production bundle into dist/
npm run preview     # serve the production build locally
npm test            # run the domain test suite once
npm run typecheck   # strict TypeScript check
```

The first local OCR read takes tens of seconds while the engine starts and processes the image; the work stays on your device.

### Scripts

| Script | What it does |
| --- | --- |
| `npm run dev` | Start the Vite dev server with hot reload. |
| `npm run build` | Run `tsc --noEmit` and build `dist/`. |
| `npm run preview` | Serve the built `dist/` bundle. |
| `npm run typecheck` | Strict TypeScript check, no emit. |
| `npm test` / `npm run test:watch` | Run Vitest once / in watch mode. |
| `npm run postinstall` | Copy OCR engine files from installed packages into gitignored `public/ocr/`. |
| `npm run visual:changelog -- vX.Y.Z` | After `npm run build`, drive the real UI with Playwright (including a local sample OCR read) and write timestamped screenshots into `docs/visual-changelog/`. |
| `scripts/archive-repository.ps1` / `.sh` / `.py` | Make a git-aware ZIP of the repository (see [`scripts/README.md`](scripts/README.md)). |

The visual changelog capture uses an installed Edge or Chrome through Playwright. Override the browser with `PW_CHANNEL=chrome` (or `msedge`).

## How precision and honesty are handled

- **Units:** everything is stored and computed in metres (`1 ft = 0.3048 m`). Switching display units converts typed values and the stated area so the physical plot stays the same.
- **Closure:** bearings and distances are solved as a traverse. The leftover closing gap is reported as a distance and a ratio (for example `1 : 29,063`, `0.006 m` gap) instead of being hidden; coordinate entry needs no closure figure.
- **Area:** computed from the solved corner coordinates. If you enter the area printed on the plan, DreamLand shows both numbers and how far apart they are, in display units and percent.
- **Photo readings:** OCR only proposes candidate text on the picture. Nothing is assigned until the owner taps a pair; unreadable values stay blank rather than being guessed. Applying an import always shows a review reminder on the entry screen, plus any low-confidence or unreadable flags. If a plan has four side lengths and a stated area but no bearings, the import falls back to an **estimated** quadrilateral and labels that estimate clearly — four sides and an area do not define a unique shape.
- **Fit checks:** footprints are clipped against the real plot polygon, not a bounding box. Covered area is the union of all footprint polygons clipped to the plot, so overlapping items are never counted twice. Each area item reports *Fits inside* (with clearance to the nearest boundary), *Crosses boundary* (with % inside and area outside) or *Outside plot*; every overlapping pair is flagged with its shared area. Fences report line length and clearance only and are excluded from used area, category areas and overlap checks.
- **Approximations:** tree canopies and plants are circles approximated as 64-sided polygons for area and clipping maths; buildings are rectangular footprints with an optional height used only for the perspective illustration. The flat view is the reference for scale and distances; the perspective view is an illustration only and never feeds fit calculations.
- **Boundaries are not legal:** the mandatory notice, **"For visualization only. Confirm boundaries with a licensed surveyor."**, appears on every screen that shows a plot, in the import dialog, on both workspace views and on exported images.

## Privacy

- There is no backend, no analytics and no external CDN or runtime fetch. Your draft, layouts and any opt-in corrections stay in this browser's `localStorage` (`dreamland.working.v1`, `dreamland.layouts.v1`, and only if enabled `dreamland.reader-corrections.v1` with consent key `dreamland.reader-corrections-consent.v1`).
- The photo reader runs in a Web Worker created from locally served files (`public/ocr/`, generated at install from the installed npm packages). The photo is read in the browser, is never uploaded, and the worker is torn down after a read.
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
    import/       on-device OCR reader, tap-to-assign dialog, optional corrections log
    plot-view/    flat SVG scene, world→screen transform, labels, scale bar, north arrow, drag/select
      projection/ 2.5D illustration projection and SVG renderer
    workspace/    palette, inspector, fit panel, workspace layout
    export/       1600 × 1100 export sheet → PNG via SVG + canvas (flat or perspective)
    layouts/      localStorage schema and saved-layout UI
  ui/             small shared UI primitives
  styles/         design tokens and base styles
public/
  sample-plans/   synthetic sample survey plan for trying photo import
  ocr/            OCR worker, WASM and English model; generated at postinstall, gitignored
docs/
  About.md        product vision and background
  CHANGELOG.md    running changelog
  visual-changelog/  timestamped screenshots + index
scripts/          visual changelog capture, OCR asset vendoring and repository archiving
```

The stack is TypeScript (strict), React 19, Vite, and Vitest, with [`polygon-clipping`](https://github.com/mfogel/polygon-clipping) for polygon boolean operations, [`tesseract.js`](https://github.com/naptha/tesseract.js) with the `@tesseract.js-data/eng` model for local OCR, and Playwright for the visual changelog.

## Roadmap

- **Photo import refinements:** human-confirmed corner coordinates, tree/marker notes and harder photos (handwriting, tilt, low light), always keeping candidate assignment owner-driven.
- **More survey shapes:** curved boundaries (arc/chord), setbacks, easements and contours.
- **Compare options:** view saved layouts side by side and compare coverage.
- **Offline use and sharing:** installable PWA with local-first storage, print-friendly PDF export and clearer metric/imperial sheet options.

See [`docs/About.md`](docs/About.md) for the product background and [`docs/CHANGELOG.md`](docs/CHANGELOG.md) for what changed in each release.

## Contributing

Contributions are welcome. Read [`CONTRIBUTING.md`](CONTRIBUTING.md) first — especially the privacy rules about real survey plans and the changelog + visual-changelog expectations.

## License

[Apache License 2.0](LICENSE).

DreamLand is a visualization aid. It does not produce legal boundaries, titles or approvals. Always confirm boundaries with a licensed surveyor.
