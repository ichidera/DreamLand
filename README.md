# DreamLand

**See your vision for your land.** DreamLand turns the bearings, distances or corner coordinates from a survey plan into a scaled, interactive plot. Place a house, a drive, crops and trees on it, check how everything fits against the real boundary, save alternatives, and export a shareable image.

> **For visualization only. Confirm boundaries with a licensed surveyor.**
> DreamLand is not a surveying, legal or engineering product.

![DreamLand workspace: the synthetic five-sided demo plot with a house, drive, crop plot and two trees, all inside the boundary](docs/visual-changelog/v0.1.0_20261219T224402Z_03-workspace.png)

_First milestone capture (`v0.1.0`, 2026-12-19 22:44 UTC). See the [visual changelog](docs/visual-changelog/README.md) for every timestamped capture._

## Status — v0.1.0

DreamLand is at an early, usable stage. It runs entirely in the browser with no account and no server.

**Working now**

- **Enter a plot** by bearings and distances (whole-circle `80°32'16"` or quadrant `N12°30'E` bearings, DMS or decimal) or by corner coordinates (eastings and northings), in metres or feet.
- **Live preview** drawn to scale: computed area, perimeter, closure gap and closure ratio, and a check against the area printed on your plan.
- **Synthetic demo plots** to explore: a 50 × 30 m rectangle, an irregular five-sided plot, a US corner lot in feet, and a four-corner coordinates plot.
- **Workspace** with the plot, survey labels, scale bar and north arrow. Add houses, roads, crop plots and trees from the palette; drag them on the plot or edit them in the inspector (label, size, rotation, position); duplicate or remove them.
- **Honest fit checks** that update live: covered area, open space, coverage bar, clearance to the boundary, % inside / area outside when an item crosses the boundary, and overlap detection between items. Out-of-bound parts are hatched on the plot.
- **Saved layouts** and an autosaved working draft in this browser's `localStorage`.
- **PNG export** of a shareable sheet (2400 × 1650 px) with the plot, legend, north arrow, scale bar and the mandatory notice baked in.

**Not in v0.1.0 yet** (see [Roadmap](#roadmap))

- Photo upload and assisted extraction from survey-plan images.
- Curved boundaries, fences, easements, setbacks and contours.
- Side-by-side option comparison and a dedicated open-space item.
- Installing as an offline PWA.

## Quick start

Requirements: **Node.js 22 or newer** and npm.

```bash
npm install
npm run dev
```

Open the URL Vite prints (usually <http://localhost:5173>). Pick a demo plot or type your own dimensions, press **Open in workspace**, and start placing things.

```bash
npm run build       # type-check and build the production bundle into dist/
npm run preview     # serve the production build locally
npm test            # run the domain test suite once
npm run typecheck   # strict TypeScript check
```

### Scripts

| Script | What it does |
| --- | --- |
| `npm run dev` | Start the Vite dev server with hot reload. |
| `npm run build` | Run `tsc --noEmit` and build `dist/`. |
| `npm run preview` | Serve the built `dist/` bundle. |
| `npm run typecheck` | Strict TypeScript check, no emit. |
| `npm test` / `npm run test:watch` | Run Vitest once / in watch mode. |
| `npm run visual:changelog -- vX.Y.Z` | After `npm run build`, drive the real UI with Playwright and write timestamped screenshots into `docs/visual-changelog/`. |
| `scripts/archive-repository.ps1` | Make a git-aware ZIP of the repository (PowerShell; see [`scripts/README.md`](scripts/README.md)). |

The visual changelog capture uses an installed Edge or Chrome through Playwright. Override the browser with `PW_CHANNEL=chrome` (or `msedge`).

## How precision and honesty are handled

- **Units:** everything is stored and computed in metres (`1 ft = 0.3048 m`). Switching display units converts typed values and the stated area so the physical plot stays the same.
- **Closure:** bearings and distances are solved as a traverse. The leftover closing gap is reported as a distance and a ratio (for example `1 : 29,063`, `0.006 m` gap) instead of being hidden; coordinate entry needs no closure figure.
- **Area:** computed from the solved corner coordinates. If you enter the area printed on the plan, DreamLand shows both numbers and how far apart they are, in display units and percent.
- **Fit checks:** footprints are clipped against the real plot polygon, not a bounding box. Covered area is the union of all footprints clipped to the plot, so overlapping items are never counted twice. Each item reports *Fits inside* (with clearance to the nearest boundary), *Crosses boundary* (with % inside and area outside) or *Outside plot*; every overlapping pair is flagged with its shared area.
- **Approximations:** tree canopies are circles approximated as 64-sided polygons for area and clipping maths. Items are 2D footprints only.
- **Boundaries are not legal:** the mandatory notice, **"For visualization only. Confirm boundaries with a licensed surveyor."**, appears on every screen that shows a plot and on exported images.

## Privacy

- There is no backend and no analytics. Your draft, layouts and plot data stay in this browser's `localStorage` (keys `dreamland.working.v1` and `dreamland.layouts.v1`).
- Real survey plans carry names, seals, addresses and registration details. They are **never** committed to this repository. The demo plots are original, synthetic inputs defined in [`src/domain/survey/demo-surveys.ts`](src/domain/survey/demo-surveys.ts); any local reference material lives in gitignored folders.

## Project structure

```text
src/
  app/            top-level app shell, state, autosave, header
  domain/         pure TypeScript, no UI dependencies
    units/        metres ↔ feet, formatting, lenient number parsing
    geometry/     vectors, polygon area, centroid, boundary distance
    survey/       bearing parsing, traverse solver, draft evaluation, demos, disclaimer
    vision/       item catalog, footprints, polygon clipping, fit checks
    shared/       small shared helpers
  features/
    survey-entry/ entry form, coordinate editor, live preview
    plot-view/    SVG scene, world→screen transform, labels, scale bar, north arrow, drag/select
    workspace/    palette, inspector, fit panel, workspace layout
    export/       1600 × 1100 export sheet → PNG via SVG + canvas
    layouts/      localStorage schema and saved-layout UI
  ui/             small shared UI primitives
  styles/         design tokens and base styles
docs/
  About.md        product vision and background
  CHANGELOG.md    running changelog
  visual-changelog/  timestamped screenshots + index
scripts/          visual changelog capture and repository archiving
```

The stack is TypeScript (strict), React 19, Vite, and Vitest, with [`polygon-clipping`](https://github.com/mfogel/polygon-clipping) for polygon boolean operations and Playwright for the visual changelog.

## Roadmap

- **Assisted survey-plan import:** upload or photograph a plan and have DreamLand suggest edges and corners for the owner to confirm. Every extracted value stays editable; extraction is never presented as perfect or authoritative.
- **More survey shapes:** curved boundaries (arc/chord), and more item types such as fences, open space and setback lines.
- **Compare options:** view saved layouts side by side and compare coverage.
- **Offline use:** installable PWA with local-first storage.
- **Broader feedback:** export sheets with metric and imperial values, print-friendly PDF.

See [`docs/About.md`](docs/About.md) for the product background and [`docs/CHANGELOG.md`](docs/CHANGELOG.md) for what changed in each release.

## Contributing

Contributions are welcome. Read [`CONTRIBUTING.md`](CONTRIBUTING.md) first — especially the privacy rules about real survey plans and the changelog + visual-changelog expectations.

## License

[Apache License 2.0](LICENSE).

DreamLand is a visualization aid. It does not produce legal boundaries, titles or approvals. Always confirm boundaries with a licensed surveyor.
