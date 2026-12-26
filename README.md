# DreamLand

**See your vision for your land.** DreamLand turns the sides you know — or the bearings, distances or corner coordinates from a survey plan — into a scaled, interactive plot. Pick a starter layout or place a house, drive, lawn, trees, pool or fence on it, give houses an optional roof style, colours and windows/door, check how everything fits against the real boundary, undo and adjust freely, save alternatives, back up the project as a file, print or save a PDF sheet, and export a shareable image in flat or 3D illustration view. The root page is a short, static home page explaining what DreamLand is and its honest limits before it opens the planner at `/app/`.

> **For visualization only. Confirm boundaries with a licensed surveyor.**
> DreamLand is not a surveying, legal or engineering product.

![DreamLand 3D workspace: the synthetic five-sided demo plot with a styled gable-roofed house with windows and a door, drive, lawn, path, pool, crop plot, tree, plant and garden fence, all inside the boundary](docs/visual-changelog/v0.6.0_20261226T141212Z_09-3d.png)

_v0.6.0 release capture (2026-12-26 14:12 UTC). See the [visual changelog](docs/visual-changelog/README.md) for every timestamped capture, including owner-selected crop photo import, resize handles with house-style controls, workspace zoom/pan, side-by-side comparison, local sharing, the styled 3D illustration view, both export styles, the Privacy Policy and Terms of Use pages and the off-by-default Data contribution consent screen; the earlier v0.6.0 and v0.5.0 sets are kept there too._

## Status — v0.6.0

DreamLand runs entirely in the browser with no account, no backend and no analytics.

**Working now**

- **Home page before the planner:** the root URL is a static, semantic landing page with no JavaScript required to read it. It explains the problem DreamLand helps with, how it works, what is built today, privacy and honest limits, with clear calls to **Open the planner** at `/app/`. The planner header links back home, and missing URLs return a helpful `404` page rather than the app shell.
- **Privacy Policy and Terms of Use:** separate plain-language legal pages at `/legal/privacy/` and `/legal/terms/`, written as static HTML and CSS with no JavaScript. They cover the current local-only storage truth (including GitHub Pages hosting logs), local photo processing, optional data contributions, retention and deletion, privacy rights under Nigeria's NDPA 2023, EU/EEA GDPR and California CCPA/CPRA, and the visualization-only limits, accuracy limits, ownership, acceptable use, Apache-2.0 code versus the hosted site, warranty/liability limits and governing law. Both pages are linked from the home page, planner footer, photo-import footer and Data contribution consent screen, and listed in `sitemap.xml`. They are project copy, not a substitute for qualified legal review.
- **Search and link previews:** the home page, planner, Privacy Policy, Terms of Use and Data contribution consent carry descriptive titles and short descriptions, canonical URLs, Open Graph tags and a Twitter summary-large-image card with a generated 1200 × 630 preview image, plus a web app manifest with PNG home-screen icons and an Apple touch icon. The home page and planner include valid JSON-LD (`WebSite`, `Organization` and `WebApplication`). `robots.txt`, `sitemap.xml` (including the three legal URLs) and the social image are served locally from the site. `VITE_SITE_URL` supplies absolute metadata URLs for the deployment (defaulting to `https://ichidera.github.io/DreamLand/`).
- **Enter a plot simply (default):** pick **Rectangle** (two side lengths), **Four sides + area** (estimated outline) or **Draw** corners on a grid and type each real side length (estimated fit to the sketch). Every estimated shape is labelled as an estimate in the preview, workspace, share/export sheet and print sheet, with a prominent **ESTIMATE — NOT SURVEYED** banner on the printable sheet. Bearings & distances and corner coordinates remain under **Advanced (survey plan)**, in metres or feet.
- **Live preview** drawn to scale: computed area, perimeter, closure gap and closure ratio (for traverse entry), and a check against the area printed on your plan.
- **Synthetic demo plots** to explore: a 50 × 30 m starter rectangle in simple entry mode, an irregular five-sided plot, a US corner lot in feet, and a four-corner coordinates plot.
- **Import from a photo (experimental), locally.** Choose or drop a survey plan image (JPEG, PNG, WebP or BMP), or try the synthetic sample plan. **Photo import is experimental and not a dependable time-saver yet.** Zoom and pan the plan in a stage beside the assignment table, rotate the photo in 90° steps if it is sideways, then draw a small box around one number or bearing — or tap it. Only that crop is sent to the local on-device reader; it tries rotation passes and upscaling, tolerates common minute/degree delimiter swaps, returns at most one editable candidate, and you tap the reading and its field (or the field and the reading) to assign it. The plan stays beside the table so you can verify each reading visually. Nothing is placed automatically, every value stays editable afterwards, and the whole-page read remains only as an explicit experimental fallback. The photo is never uploaded, and the OCR engine assets are served by this app itself — no CDN or runtime download. On the same eight real plans the earlier whole-page reader scored 7/47 distances, 0/47 full bearings and 2/13 stated areas; the owner-selected crop reader scored **15/47 distances (31.9%), 7/47 complete bearings (14.9%) and 11/13 stated areas (84.6%)**. A photo with a long edge of 1024 px or less warns as soon as it loads, the empty state lists capture tips (hold the phone flat, use even light, fill the frame, or photograph the plan in sections), and a missed crop that is too small suggests zooming in or retaking the photo. Those results are still not dependable — read the privacy-safe [OCR evaluation](docs/OCR-EVALUATION.md) for method, ablations, timings and limits.
- **Optional corrections log, off by default.** If you opt in, owner corrections are kept only in this browser: the field, text before and after, units, confidence, app version and a small crop of the reading. Review, export as JSON or delete at any time.
- **Optional data contribution consent, off by default, local package only.** The separate `/legal/contribution/` screen asks whether selected corrections may help **improve the app's ability to read plan photos**. Nothing is pre-ticked and the **No thanks** and **Allow selected items** buttons look the same and sit side by side. You can choose corrected-value text and/or small canvas-re-encoded JPEG crops (whole plan photos, layouts and app usage are not requested), confirm you own the plans or have permission, preview every included item, remove items, and see the exact JSON package before downloading. A random local contribution ID (`dlc-…`) is stored so a withdrawal or deletion request can be matched without an account. A visible switch withdraws future consent; **Delete what I've shared** clears local choices, selection and ID (not the saved corrections log, plots, or files already downloaded/emailed). Today there is no upload endpoint and DreamLand sends nothing automatically: the download is a local JSON file you would have to send yourself. Changing selected data types, permission or included items turns consent back off until you allow again; a changed notice version or purpose resets consent and asks again.
- **Expanded vision palette:** House, Driveway, Path, Pool, Lawn, Crop plot, Tree, Plant and Fence. Add from the palette; drag to move; change label, size, position, rotation and optional height (House, Tree, Plant) in the inspector; duplicate or remove. Flat view has resize handles — rectangle corners (keeping the opposite corner anchored and respecting rotation), a radius handle for circles, and endpoint handles for fences.
- **Optional house styles:** any building can stay an unstyled flat box or take a style in the inspector: roof shape (**Flat**, **Gable** or **Hip**), pitch from 10° to 45° (default 30° gable / 25° hip), gable ridge direction (**Long side** or **Short side**), curated wall swatches (White, Cream, Sand, Grey, Terracotta, Sage, Blue-grey) and roof swatches (Terracotta tile, Slate, Brown, Dark red, Green), plus a **Windows and door** toggle. Curated swatch text meets WCAG contrast, and unknown imported style values fall back to defaults instead of breaking a project. Storeys are a quick height helper at about 3 m per storey: they change only the wall/eaves height, and roof pitch, colours, storeys and facade openings affect only the 3D illustration — fit checks, snapping, measuring, resize handles and coverage stay footprint-only.
- **Curated house presets:** twelve editable starting sizes appear in the inspector and quick-add palette, each with a roof glyph, size in your display unit, floor area, storeys and roof/pitch: Cabin / tiny home (3 × 6 m), 1-bedroom cottage (6 × 8 m), 2-, 3- and 4-bedroom bungalows (9 × 11, 11 × 13 and 13 × 15 m), Two-storey family home (9 × 12 m), Duplex (10 × 12 m), Modern flat-roof house (8 × 14 m), Row/terrace unit (5 × 12 m), Staff/guest quarters (5 × 6 m), Garage (double) (6 × 6 m) and Farm shed / barn (8 × 16 m, gable at 20°). Cards are labelled **“Typical, edit freely”** and state they are starting points, not building code or a design. Applying one sets size, storeys and roof as one undoable step while keeping position, rotation, label, colours, window setting and lock state; changes from the multi-select panel apply only to unlocked selected houses.
- **Starter layouts, quick add and Option B:** ready-made editable starting points for a family home with garden, a small farm and rental plots; quick-add buttons for a house + drive, a garden corner and a farm bed; and **Copy current as Option B** to save a comparison copy before changing the canvas. Applying a starter layout can be undone.
- **Editing comforts:** undo/redo buttons and `Ctrl/Cmd+Z`, `Ctrl/Cmd+Y` or `Shift+Ctrl/Cmd+Z`; snapping to plot edges, corners and other items with alignment guides (toggleable); a two-point **Measure** tool that shows the distance between two clicked points; **Select many** mode, Shift/Ctrl/Cmd selection, group move/duplicate/lock/remove, item **lock** (protects geometry and disables geometry fields), and item rename. `Delete`/`Backspace` removes selected items when you are not typing in a field.
- **Project file backup and import:** **Export project file** downloads a versioned JSON backup of the open plot and saved layouts. **Import project file** reads it locally on another device or browser and asks for confirmation before replacing the current plot. Before replacing anything, DreamLand automatically keeps the plot that was open just before the latest import in this browser for 24 hours so **Undo import** can restore it (saved layouts stay as they are; a newer import replaces that copy, and the control disappears when it expires). Import and **Undo import** both switch back to Flat and reset the 3D camera to its default angle, even when the restored outline has the same geometry. If browser storage is too full to save that extra copy, DreamLand recommends **Export project file** first and asks separately before importing without a local Undo copy. Saved layouts already on the device are kept, and an imported layout that shares an ID with a different saved layout is kept too, renamed with a unique `(imported)` suffix instead of overwriting the local copy. Optional house styles stay inside the same version 1 project format; import clamps pitches to 10°–45°, falls back on unknown roof/palette/ridge values and drops junk fields.
- **Two views, honestly labelled:** *Flat* is the precise, top-down, to-scale view with survey labels, scale bar and north arrow. *3D* is a true perspective illustration with an orbiting camera, real perspective foreshortening and depth sorting, extruded buildings — either the original flat box or an optional flat, gable or hip roof with palette colours and windows/door — rounded tree and plant canopies, fence posts and rails, and soft world-space shadows cast from a fixed sun — explicitly **not to scale**. Roof faces are culled using outward normals and drawn back-to-front after walls; facade openings live in wall coordinates, project each corner separately and are capped per wall for fast layouts; cast shadows use the convex hull of the footprint plus every roof vertex. Every 3D view, 3D PNG/print export and 3D share summary keeps **“Illustration, not to scale”** visible. Survey labels, handles and snapping stay in flat view, and dragging moves items along the ground only. Drag empty space in 3D to orbit or tilt the view; scroll or pinch to zoom; **Reset** restores the default angle. The 3D renderer is dependency-free SVG (no 3D engine or WebGL payload), and the flat view stays the source of truth for scale, fit checks, measurement, snapping and handles.
- **Workspace zoom and pan:** scroll the mouse wheel or pinch to zoom around the pointer, drag empty canvas to pan in flat view, or drag empty space in 3D to orbit and tilt, and use the on-canvas `−` / zoom % / `+` / **Reset** controls. The canvas stays fitted while you orbit; **Reset** restores zoom, pan and the default 3D camera. Scale bar and edge labels follow zoom in flat view, while export and fit checks always use the fitted, unscaled geometry.
- **Honest fit checks** that update live in both views: covered and free ground area, land use by category (built, paved, planted, water, open lawn), coverage bar, clearance to the boundary, % inside / area outside when an item crosses the boundary, and overlap detection between items. Out-of-bound parts are hatched on the flat plot and outlined on the 3D illustration. Fences are line items: length and clearance only, not counted as land area or overlaps.
- **Saved layouts** and an autosaved working draft in this browser's `localStorage`. If browser storage is full or blocked, DreamLand shows a clear alert explaining that changes may not be saved and pointing you to **Export project file**; failed working-draft, saved-layout, import/merge and optional corrections-log writes are also reported in place with the same backup advice instead of failing silently.
- **Side-by-side comparison:** choose **Compare** on any saved layout to see it beside the current draft in flat previews drawn at the same scale. Cards show each layout's plot area, coverage, covered and free ground, item count and fit flags; a delta table reports saved-minus-current differences for plot area, coverage (percentage points), covered/free ground, all five land-use categories and item count. You can switch the saved layout from the dialog; the boundary notice stays in view.
- **Local sharing:** **Share** opens a dialog that renders the PNG sheet on your device, shows a preview, offers your device's share sheet when it supports PNG files, always offers a PNG download as fallback, and provides a copyable privacy-safe plain-text summary (areas, coverage, land use, item/fit counts, view label, 3D `Illustration, not to scale` note when applicable, and the boundary notice). Nothing is uploaded and no network request is made.
- **PNG export** of a shareable 2400 × 1650 sheet (from a 1600 × 1100 design) reflecting the current view: flat exports keep the scale bar, north arrow and survey labels and are unchanged for houses; 3D exports keep the current orbit angle, styled roofs, palette colours and facade openings, carry the illustration note and omit scale/north arrow. Both include the plot, plot size, legend (including fence lengths), date, any shape-estimate note and the mandatory notice.
- **Printable sheet / Save as PDF:** **Print / Save PDF** opens the browser's print dialog with a print-only A4 landscape sheet containing the plot layout, plot size, legend, scale bar/north arrow (flat) or styled 3D illustration note and angle (3D), shape-estimate note and the mandatory notice. When the outline is estimated, the sheet carries a prominent amber **ESTIMATE — NOT SURVEYED** banner and the note says it is not a surveyed boundary. Choose **Save as PDF** in the print dialog to keep a PDF. No extra dependency or upload is involved.
- **Phone and touch improvements:** touch-sized controls and inputs, larger visual resize handles with 48 px-diameter hit areas on coarse pointers, a tappable draw grid, pinch zoom and pan, group dragging in Select many mode, and a responsive single-column entry and workspace layout. On coarse pointers, hints say **pinch to zoom** instead of scroll-or-pinch. A physical-phone check (Xiaomi `2201122G`, Android 13, Chrome 104, synthetic demo data, real touch events dispatched over ADB/CDP to the locally served build) verified that single-finger 3D orbit and empty-canvas pan in flat view do not conflict, switching to 3D resets canvas zoom/pan, dragging an item in 3D moves it along the ground without orbiting, and a two-finger pinch that starts with one finger on an item zooms (to 194% in the check) without dragging the item or orbiting. That check caught and fixed a real gesture conflict: an unmoved item drag now yields to a second touch as a pinch, while second touches during active item/resize drags are ignored. No console errors were reported.
- **First-run help and accessibility:** a dismissible Quick tips panel on the first workspace visit (remembered locally), a sample plot to try, plainer labels and hints, a skip link, visible keyboard focus styles, modal focus trapping and restoration, keyboard-operable grid drawing, stronger muted-text contrast, screen-reader labels/live status messages and reduced-motion support.

**Not yet**

- **Data contribution upload endpoint:** none exists in this hosted version. The consent screen only prepares, previews and downloads a local JSON package; you would have to send it yourself, and DreamLand has no server that receives it. Adding an endpoint would change the privacy and no-network claims and must update the Privacy Policy, contribution notice version, README, About page and app copy first.
- **Broader phone coverage:** one physical Android Chrome device has been checked with synthetic data, and the house styles/presets/windows work was verified in a desktop browser plus a touch-emulated 390 × 844 viewport (including a 30-house layout with windows/door); a physical-phone ~30-house check, wider range of phones, browsers and manual finger testing are still to do.
- **House styles stay illustration only:** roof shapes, pitch, storeys, colours and windows/door are rough 3D visual aids. They are not architectural plans, construction details, code checks, floor layouts or real sun/shade studies.
- Photo import reads printed measurements only and, as the [OCR evaluation](docs/OCR-EVALUATION.md) shows, still misses most distances and complete bearings on real plans. It does not detect corner-point tables, trees/markers, handwriting or tilted photos reliably — the owner always confirms them.
- **Slope, contours and drainage (out of scope for v1):** no terrain model, grading, drainage or building-on-hills analysis. These move up only if owners raise drainage or building on slopes as a priority.
- **Boundary helpers still to come:** setbacks, easements and curved boundaries are planned, not built yet; an owner-entered setback guide is the first of these we would tackle. See [An honest roadmap](#an-honest-roadmap).
- Installable/offline PWA packaging and direct PDF file download (today **Print / Save PDF** uses the browser's print dialog).

## Quick start

Requirements: **Node.js 22 or newer** and npm.

```bash
npm install
npm run dev
```

`npm install` also runs `scripts/vendor-ocr-assets.mjs`, which copies the OCR worker, LSTM WebAssembly builds and English model from the installed npm packages into the gitignored `public/ocr/` folder. Nothing is fetched at runtime. If that folder is missing, run `npm run postinstall` (or `node scripts/vendor-ocr-assets.mjs`); if a read starts without it, the photo reader stops with that instruction and never falls back to a remote engine. The clean-install/import path was verified from a fresh clone as part of the [OCR evaluation](docs/OCR-EVALUATION.md).

Open the URL Vite prints (usually <http://localhost:5173>). Read the home page, then press **Open the planner** (or go to <http://localhost:5173/app/>). Pick the **Starter rectangle** sample or type your own shape and sides, press **Open in workspace**, and start placing things. Try a starter layout or quick-add group to see the workspace quickly. To try the experimental photo import, press **Open photo import** and choose the synthetic sample plan, then draw a box around one value.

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
| `npm run site:assets` | After `npm run build`, regenerate the home-page workspace preview, Open Graph image and PWA/apple icons in `public/`. |
| `npm run visual:changelog -- vX.Y.Z` | After `npm run build`, drive the real planner UI at `/app/` with Playwright (including local sample crop reads, zoom/pan, comparison, sharing and exports) plus the Privacy Policy, Terms of Use and contribution consent pages, and write timestamped screenshots into `docs/visual-changelog/`. |
| `scripts/archive-repository.ps1` / `.sh` / `.py` | Make a git-aware ZIP of the repository (see [`scripts/README.md`](scripts/README.md)). |

The visual changelog capture uses an installed Edge or Chrome through Playwright. Override the browser with `PW_CHANNEL=chrome` (or `msedge`).

## Deployment and public link

`npm run build` writes a static `dist/` folder with HTML entries: the landing page at `dist/index.html`, the planner at `dist/app/index.html`, the static Privacy Policy at `dist/legal/privacy/index.html`, the static Terms of Use at `dist/legal/terms/index.html`, the Data contribution consent screen at `dist/legal/contribution/index.html` and a helpful `dist/404.html`. For subpath hosting set `VITE_BASE_PATH` at build time — for example `VITE_BASE_PATH=/DreamLand/ npm run build` (in PowerShell: `$env:VITE_BASE_PATH='/DreamLand/'; npm run build`). Vite's `base` and the app's runtime asset URLs (the synthetic sample plan and local `ocr/` files) follow that path, and the legal links use the same base path. This was verified by building with `/DreamLand/`, serving `dist/` at that subpath, and loading the home page, planner, legal pages, contribution consent screen, sample plan and OCR assets there.

Canonical links, Open Graph/Twitter image URLs and JSON-LD use `VITE_SITE_URL` as an absolute URL with a trailing slash (default: `https://ichidera.github.io/DreamLand/`). Override it for another host or a local preview, for example `$env:VITE_SITE_URL='http://127.0.0.1:4173/'; npm run build`. `public/screenshots/workspace-preview.jpg`, `public/og-image.png`, `public/apple-touch-icon.png` and `public/icons/` are committed; regenerate them with `npm run site:assets` after a build. The static home, Privacy Policy and Terms of Use pages have no JavaScript, no analytics and no external asset requests; the planner and Data contribution consent screen load only this site's bundled assets. Link previews, social card, icons, manifest, `robots.txt`, `sitemap.xml` (including the three legal URLs) and structured data are all served locally from `dist/`.

[`.github/workflows/deploy-pages.yml`](.github/workflows/deploy-pages.yml) typechecks, tests, builds and deploys `dist/` to GitHub Pages on pushes to `main` and on manual `workflow_dispatch` (so `feat/3d-view` can be published for a preview without merging it into `main`). Enable Pages once under **Settings → Pages → Build and deployment → Source: GitHub Actions**. For this repository's remote the Pages URL is <https://ichidera.github.io/DreamLand/> once the workflow runs.

For an immediate public link from a local production build without a hosting account:

```bash
npm run build
npm run preview -- --host 127.0.0.1 --port 4173
cloudflared tunnel --url http://127.0.0.1:4173 --http-host-header localhost:4173
```

`--http-host-header localhost:4173` lets the tunneled request match Vite preview's allowed host check. The quick-tunnel URL is temporary and has no uptime guarantee; the Pages workflow is the durable deployment path. Neither path adds a backend or runtime external request to the app.

## How precision and honesty are handled

- **Units:** everything is stored and computed in metres (`1 ft = 0.3048 m`). Switching display units converts typed values and the stated area so the physical plot stays the same.
- **Closure:** bearings and distances are solved as a traverse. The leftover closing gap is reported as a distance and a ratio (for example `1 : 29,063`, `0.006 m` gap) instead of being hidden; coordinate entry needs no closure figure.
- **Area:** computed from the solved corner coordinates (or the simple rectangle's typed sides). If you enter the area printed on the plan, DreamLand shows both numbers and how far apart they are, in display units and percent.
- **Simple shapes and estimates:** Rectangle entry assumes right angles. Four sides + area does not define a unique outline, so DreamLand uses the existing convex estimate and labels it clearly. The grid sketch fits the typed side lengths to the sketched proportions by constraint relaxation, so angles and area are an estimate rather than a survey result. Estimate labels appear in the editor, preview, workspace, share/export image and printable sheet; each note says **not a surveyed boundary** and the printable sheet adds the **ESTIMATE — NOT SURVEYED** banner. Always check estimates against your plan.
- **Project files:** The backup JSON contains the open draft and saved layouts in a versioned `dreamland-project` format (version 1). Import validates the file and confirms before replacing the open plot. Import and **Undo import** switch to Flat and reset the 3D camera even when the geometry is unchanged. The plot from just before the latest import is auto-backed up locally for 24 hours for **Undo import**; each new import overwrites the previous snapshot, and once the 24 hours pass the copy is cleared and the Undo control disappears. Saved layouts are merged without discarding local layouts: matching same-ID layouts with identical content are skipped, while differing same-ID layouts are both kept and the imported copy gets a fresh ID and a unique `(imported)` name. Undo import restores the plot from just before the latest import only, leaving saved layouts (including newly imported ones) in place. If browser storage is too full for the extra Undo copy, DreamLand explains the failed backup, points to **Export project file first**, and asks before importing without a local Undo copy; importing without it still updates the open plot in memory and reports any further save failure.
- **Photo readings:** OCR only proposes candidate text on the picture. Nothing is assigned until the owner taps a pair; unreadable values stay blank rather than being guessed. Applying an import always shows a review reminder on the entry screen, plus any low-confidence or unreadable flags. If a plan has four side lengths and a stated area but no bearings, the import falls back to an **estimated** quadrilateral and labels that estimate clearly — four sides and an area do not define a unique shape.
- **Fit checks:** footprints are clipped against the real plot polygon, not a bounding box. Covered area is the union of all footprint polygons clipped to the plot, so overlapping items are never counted twice. Each area item reports *Fits inside* (with clearance to the nearest boundary), *Crosses boundary* (with % inside and area outside) or *Outside plot*; every overlapping pair is flagged with its shared area. Fences report line length and clearance only and are excluded from used area, category areas and overlap checks.
- **Approximations:** tree canopies and plants are circles approximated as 64-sided polygons for area and clipping maths; buildings are rectangular footprints for fit checks and coverage. Their optional height, storeys (~3 m each), roof shape/pitch/ridge, palette colours and windows/door affect only the 3D illustration; height is wall/eaves height and storeys only change that height, not the footprint or a floor plan. Roof rises are clamped for tiny or very wide footprints, gable ends and hip ridges follow orientation, and facade openings are placed inside wall bounds with per-wall caps; these are illustrative details. Unstyled buildings render exactly like the earlier flat box in 3D. Tree/plant heights only squash the drawn canopy volume while the flat footprint stays the reference. The flat view is the reference for scale, distances, snapping and measurements; the 3D view is a perspective illustration only and never feeds fit calculations.
- **Comparison:** both previews are flat and share the same pixels-per-metre scale (the tighter-fitting plot sets the scale; each plot is centred in its own card). Every delta is explicitly saved minus current. Coverage is shown in percentage points and land-use deltas reuse the clipped category areas, so overlapping items and fences are counted the same way as the fit panel.
- **Sharing and printing stay local:** the PNG sheet, printable sheet and summary are generated in the browser, and printing uses the browser's own print/Save as PDF dialog. The system share sheet is called only when you press **Share image…** and the browser reports PNG file sharing support; otherwise the PNG is downloaded. The preview, share image, printable sheet and summary include the mandatory notice, and the summary repeats it.
- **Boundaries are not legal:** the mandatory notice, **"For visualization only. Confirm boundaries with a licensed surveyor."**, appears on every screen that shows a plot, in the import dialog, on both workspace views, in the comparison and share dialogs, in the shared summary, on exported/shared images and on the printable sheet.

## Privacy

- There is no backend, no analytics and no external CDN or runtime fetch. The home page, Privacy Policy and Terms of Use are plain HTML and CSS with no script; the planner and contribution consent screen run React locally. The planner's draft, layouts, workspace help preference, short-lived pre-import undo backup and any opt-in corrections stay in this browser's `localStorage` (`dreamland.working.v1`, `dreamland.layouts.v1`, `dreamland.import-undo.v1`, `dreamland.workspaceHelp.v1`, and only if enabled `dreamland.reader-corrections.v1` with consent key `dreamland.reader-corrections-consent.v1`). The import-undo copy is overwritten by the next import, cleared by **Undo import**, removed when its 24 hours expire, and ignored if a stale copy is ever read later.
- **Data contribution choices stay in `dreamland.contribution.v1` and nothing is uploaded today.** The optional `/legal/contribution/` screen is separate from the planner and off by default. It can store your selection of corrected-value text and/or small crops, permission confirmation, removed item IDs, notice/purpose version, granted time and random local `dlc-…` ID. The downloaded package contains only allowlisted fields: corrected values (field, text before/after, units, confidence, recorded app version) and/or small canvas-re-encoded JPEG crops; it omits whole plan photos, layouts, usage data, file names, local correction IDs, timestamps and original photos. Remember that a crop can still show names, stamps or a location, so we do not call contributions "anonymous"; we say visible names and contact details are removed before labelling. There is no upload endpoint, no automatic send and no emailing from the app. The screen states the purpose, limited permission, retention (raw crops and email deleted once labelled and within 90 days, values/labels kept up to 12 months, deletion requests within 30 days except data already used to train or tune a model) and withdrawal/deletion limits. **Delete what I've shared** clears local contribution choices and ID, but not the saved corrections log/plots or copies you already downloaded or sent. See the Privacy Policy and Data contribution consent screen for the full wording.
- **Hosting logs:** when published on GitHub Pages, GitHub processes standard web request data such as IP address, browser type, requested URL, referrer and time under its own privacy statement. DreamLand has no access to those logs and adds no tracking. The Privacy Policy discloses this instead of claiming the hosted site sees no server at all.
- A project backup file is created only when you press **Export project file** and is read locally when you choose one with **Import project file**; it is never uploaded. Importing replaces only the open plot and merges backup layouts into the local list under the conflict rule above.
- The photo reader runs in a Web Worker created from locally served files (`public/ocr/`, generated at install from the installed npm packages). The photo is read only in the browser and is never uploaded. Only the owner-selected crop goes to the worker, which is reused across boxes and torn down when the import closes. The reader module and engine only load after an owner starts a read.
- Sharing is one-way and owner-initiated: the PNG and summary are created locally. Nothing is sent until the owner uses the browser/OS share sheet, downloads the file or pastes the summary. There is no backend upload path.
- The corrections log is **off by default**. When enabled it stores corrected readings and a small JPEG crop locally, caps the list at 120 entries, and offers JSON export and deletion. It never sends anything.
- Real survey plans carry names, seals, addresses and registration details. They are **never** committed to this repository. The demo plots are original, synthetic inputs defined in [`src/domain/survey/demo-surveys.ts`](src/domain/survey/demo-surveys.ts), and the sample plan offered in the import dialog is a synthetic image in [`public/sample-plans/sample-survey-plan.png`](public/sample-plans/sample-survey-plan.png); any local reference material lives in gitignored folders.

## Project structure

```text
index.html        static home page (no JS) with SEO metadata, JSON-LD, social card and legal links
404.html          helpful not-found page; served with a real 404 for unknown URLs
app/
  index.html      Vite entry for the planner at /app/, including its own metadata
legal/
  privacy/index.html       static Privacy Policy (plain HTML/CSS, no script)
  terms/index.html         static Terms of Use (plain HTML/CSS, no script)
  contribution/index.html  Vite entry for the optional Data contribution consent screen
src/
  app/            top-level app shell, state, autosave, header (brand links home)
  home/           styles for the static home page, 404 page and shared home visuals
  domain/         pure TypeScript, no UI dependencies
    units/        metres ↔ feet, formatting, lenient number parsing
    geometry/     vectors, polygon area, centroid, boundary distance, clipping helpers
    survey/       bearing parsing, traverse solver, draft evaluation, simple shapes/estimate notes, demos, disclaimer
      import/     reading contract, OCR candidates, reading-to-draft, area-based quadrilateral estimate
    vision/       item catalog, starter layouts, fit checks, resize handles, snapping, building styles/presets, roof and facade geometry
    shared/       small shared helpers
  features/
    survey-entry/ simple shape/side entry, draw grid, coordinate editor, live preview, import launch
    import/       owner-selected crop reader (experimental), zoomable photo stage, tap-to-assign dialog, optional corrections log
    plot-view/    flat SVG scene, world→screen transform, zoom/pan helpers, labels, scale bar, north arrow, drag/select/snap/measure
      projection/ 3D orbit camera, perspective projection, roof culling, window/door projection, sun shadows and SVG renderer
    workspace/    palette, starter layouts, inspector, multi-selection, fit panel, quick tips, print sheet, workspace layout
      building/   building style controls, preset picker, roof glyph
    compare/      shared-scale saved-layout comparison dialog and metric helpers
    share/        local share dialog (PNG preview, Web Share/download, copyable summary)
    export/       1600 × 1100 export sheet → PNG via SVG + canvas (flat or styled 3D)
    layouts/      localStorage schema, project-file backup format, saved-layout and backup UI
    legal/        shared legal metadata and URLs, footer links, optional local contribution consent state/UI and base-aware links
  ui/             small shared UI primitives (modal shell, history state, hooks)
  styles/         design tokens and base styles
public/
  sample-plans/   synthetic sample survey plan for trying photo import
  screenshots/    committed synthetic workspace preview used on the home page
  icons/          generated PNG home-screen icons (192 px and 512 px)
  apple-touch-icon.png, og-image.png, site.webmanifest, robots.txt, sitemap.xml, favicon.svg
  ocr/            OCR worker, WASM and English model; generated at postinstall, gitignored
docs/
  About.md        product vision and background
  OCR-EVALUATION.md  privacy-safe aggregate accuracy and fresh-clone validation report
  CHANGELOG.md    running changelog
  visual-changelog/  timestamped screenshots + index
scripts/          site asset generation, visual changelog capture, OCR asset vendoring and repository archiving
```

The stack is TypeScript (strict), React 19, Vite, and Vitest, with [`polygon-clipping`](https://github.com/mfogel/polygon-clipping) for polygon boolean operations, [`tesseract.js`](https://github.com/naptha/tesseract.js) with the `@tesseract.js-data/eng` model for local OCR, and Playwright for the visual changelog.

## An honest roadmap

This is what we expect to work on next, in rough order — not a promise of dates. Anything not already listed under **Working now** is still future work.

**Planned or being explored**

- **Photo import refinements (experimental):** improve real-plan accuracy further (currently 31.9% distances, 14.9% complete bearings, 84.6% areas with owner-selected crops on eight plans), then consider human-confirmed corner coordinates, tree/marker notes and harder photos (handwriting, tilt, low light), always keeping candidate assignment owner-driven. Do not train a model while the plan set is this small.
- **A contribution upload endpoint?** Not built and not assumed. Before any endpoint could be added, DreamLand would need a real host, retention/withdrawal process and updated Privacy Policy and consent notice version; it would also change the app's no-network wording and require asking contributors again rather than reusing old consent.
- **Setbacks first among boundary helpers:** let the owner enter setback distances they want to see on the plot — for example from a rule or plan they are checking — and draw them as an **owner-entered guide**. This would never be legal advice, a zoning or planning determination, or a confirmation that a building is allowed. The owner still checks current rules with the local planning authority and a licensed professional. This is the most useful next boundary feature because many owners do not know where they can build.
- **Easements and curved boundaries:** let owners mark easement areas or corridors as their own notes/overlays, and enter curved boundary edges as arc/chord approximations labelled as estimates. Both would be visualization inputs only, not legal interpretations of title, access rights or boundaries.
- **Offline use, PDF and wider phone coverage:** installable PWA with local-first storage, optional direct PDF download and more print presets, and testing across more physical phones and browsers alongside the existing touch emulation and one Android Chrome check.

**Deliberately not planned for v1**

- **Slope, contours and drainage:** the v1 brief put these out of scope. DreamLand has no terrain model and does not assess drainage, grading, earthworks or whether a building suits a hillside. If owners ask for help with drainage or building on hills, this moves up the list — likely as a separately scoped terrain feature with its own limits, not a casual add-on.
- **True 3D terrain, dynamic sun/shade studies or architectural design tools:** optional house styles, storeys, windows/door and fixed-sun illustration shadows are simple visual aids, not terrain modelling, shadow analysis, floor plans or construction documents.
- **Legal, surveying or engineering sign-off:** DreamLand does not produce legal boundaries, titles, permits, construction details or approvals.

What moves an item up: owners saying it is the job they actually need done, and a version we can build honestly without overstating what it proves.

See [`docs/About.md`](docs/About.md) for the product background and [`docs/CHANGELOG.md`](docs/CHANGELOG.md) for what changed in each release.

## Contributing

Contributions are welcome. Read [`CONTRIBUTING.md`](CONTRIBUTING.md) first — especially the privacy rules about real survey plans and the changelog + visual-changelog expectations.

## License

[Apache License 2.0](LICENSE).

DreamLand is a visualization aid. It does not produce legal boundaries, titles or approvals. Always confirm boundaries with a licensed surveyor.
