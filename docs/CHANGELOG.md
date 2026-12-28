# Changelog

All notable changes to DreamLand are documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [Unreleased]

### Added

- **On-load capture quality checks and condition detection:** when a photo loads, the local import flow measures blur (variance of the Laplacian), exposure (256-bin luminance histogram mean/spread), glare (clipped highlight share, without treating a normal white page background as glare), image size, uneven illumination range (4×4 grid of 90th-percentile paper brightness) and text-line skew (dark-ink projection profile over −15° to +15°). Each warning still shows one plain message and any severe finding shows an explicit **Retake photo** prompt; checks are advisory and never block a reading. The same assessment exposes one dominant capture condition (`detectedCondition`: shadowed, angled, dim, bright or far) using named thresholds in `capture-quality.ts`.
- **Switchable local photo-prep pipeline with conditional steps:** pure `PixelImage` helpers and prep steps under `src/domain/survey/import/` cover perspective/deskew from page corners, background flattening, adaptive threshold or CLAHE, and plain non-generative bilinear upscaling. The crop reader accepts per-step options, caches the deskewed page and remaps owner boxes into it, and applies non-perspective crop steps locally. `prepForCaptureCondition` enables only evidence-backed steps for the detected condition: shadowed uses background flattening + CLAHE; far/small uses background flattening; bright, dim and angled leave every step off. `DEFAULT_PREP_PIPELINE` remains all-off, and `ImportSheet` builds the crop reader with the loaded photo's condition-mapped prep. Everything stays on-device; no new dependency, external request or generative model.
- **Local-only OCR evaluation bench:** `scripts/ocr-eval.mjs` (`npm run eval:ocr`) runs the real crop reader in a local headless browser against every evaluated plan and reports per field type (`distance`, `bearing`, `area`) and total: exact, within-1%/1° near-miss, wrong, blank, wrong with high confidence (confidence ≥ 80%), total high-confidence readings and how many are correct. It ablates every prep step on every condition (original, bright, dim, shadowed, angled, far), enables conditional steps only where exact matches rise without wrong-high-confidence rising, evaluates capture-conditioned prep, reports capture-gate recall of failing images and false-alarm share of flagged images that read correctly, and scores a separately reported local camera-simulated printed-plan photo set when its manifest is present. `--workers=`, `--resume`, `--matrix-only`, `--skip-real-photos` and `--photo-set=` are supported. Detailed plans, boxes, ground truth, photo images and results stay in gitignored local folders; only aggregate numbers are published in `docs/OCR-EVALUATION.md`.
- **Alternative recognizer spike (not shipped):** a local Guten OCR browser (`@gutenye/ocr-browser` 1.4.9, PP-OCRv4 ONNX Runtime Web) spike ran on the same 107 crops and was scored with the same rules; because it produced 17 wrong-high-confidence readings versus Tesseract's 0 it was rejected and all dependency, bundle and spike assets stay only in gitignored `.scratch/ocr-eval/spike/guten/`. No runtime dependency or network request was added.
- **Synthetic unit coverage:** `capture-quality.test.ts` covers Laplacian blur, histogram/exposure, clipped highlights/glare, size/severity/retake behaviour, illumination range, ink-line skew, related condition detection priority/thresholds and the white-page-background case; `prep.test.ts` covers corner detection, homography/box mapping, each prep step, pipeline ordering/switches, the conditional mapping and the all-off default using synthetic pixel images.

### Changed

- **Public contact and feedback links:** removed the personal public email from general pages, README and docs. General contact now uses plain outbound **Send feedback** links to `https://ichiderafeedback.lovable.app/` (new tab, `rel="noopener noreferrer"`, no query parameters) on the home footer, planner footer, Privacy Policy, Terms of Use, photo-import sheet footer, contribution page footer and contribution consent screen; these are ordinary anchors only and add no runtime requests. Deletion requests and contribution packages use the configured project email alias only where needed, as plain `mailto:` links with `rel="nofollow"` and no query parameters; senders are told to put their contribution ID in the message body so it does not appear in a URL. The address is isolated in `src/features/legal/contact.ts` and imported at runtime only by the consent screen, so shared/general JS bundles and docs do not carry it.
- **Feedback site disclosure:** the Privacy Policy adds a section explaining that the feedback site is a separate site run by the DreamLand project owner on Lovable's hosting. It stores the project name, message, feedback type, tags, timestamp, and a contact only if the sender chooses one. Anonymous messages cannot be deleted afterwards because nothing identifies them; messages with a contact can be deleted on request; the host may keep its own technical logs outside the owner's control.
- **Contribution package ID and hygiene:** every package carries a random local `dlc-…` ID generated on the owner's device once selected items are allowed; the consent screen and tests now explicitly instruct contributors to quote that ID in any deletion request. `contributions/` is gitignored, and the legal pages now show **Last updated 26 December 2026**. No version bump or visual capture set was added.

### Verification

- `npm run typecheck`, `npm test` (**33 files / 315 tests** final count; see below) and `npm run build` passed. Tests check plain no-query **Send feedback** anchors with `target="_blank"` and `rel="noopener noreferrer"` on the home, planner, photo-import and legal footers plus the contribution consent screen; the restricted deletion/contribution email links with no query parameters on the Privacy Policy and consent screen; that general pages, general footers, README and docs do not expose the email address; the feedback-site Privacy Policy disclosures; and the local contribution ID in every package with the quote-in-deletion instruction.
- **Capture checks, conditional prep, OCR matrix, gate, real-photo set and spike verification:** `npm run typecheck`, `npm test` (**33 files / 315 tests**) and `npm run build` passed. On the local gitignored eight-plan / 107-box bench the baseline crop reader scored **33/107 exact (30.8%)**, 2 near, 24 wrong, 48 blank, **0 wrong at high confidence** and 13 high-confidence readings all correct. The full matrix re-ran every prep step on original, bright, dim, shadowed, angled and far: no step qualified for original, bright, dim or angled; shadowed background flattening (+9 exact, WrongHC unchanged at 1) and CLAHE (+7, WrongHC 1) qualified, and far background flattening (+4, WrongHC 0) qualified. The shipped conditional mapping (shadowed background flattening + CLAHE, far background flattening, default all-off) scored conditional shadowed **16/107 exact** and far **11/107** (both without raising WrongHC); conditional bright 28, dim 0, angled 14, original 32/107 (-1 from far detection on small original scans). Capture-gate results on the 40 lighting images (39 failing, 1 passing) were: retake prompt recall 23.1% / false-alarm share 10.0%; any quality warning 71.8% / 3.4%; detected condition and combined warning-or-condition 100.0% / 2.5%. The separately reported camera-simulated printed-plan set (12 photos, 60 boxes; not physical camera photos) scored baseline **23/60 exact** and conditional **25/60**, both with 16/16 high-confidence readings correct and 0 WrongHC. The Guten ONNX/WASM spike scored 34/107 exact with 17 wrong-high-confidence readings versus Tesseract's 0, so it was not shipped. Detailed results, photo assets, spike dependencies and cached tasks stayed under gitignored `.scratch/ocr-eval/`; README, `scripts/README.md` and `docs/OCR-EVALUATION.md` record the method and aggregate-only tables.

## [0.6.0] - 2026-12-26

Sixth milestone: optional 3D house styles and editable presets, plus plain-language Privacy Policy, Terms of Use and an optional, off-by-default local-only data contribution consent package.

### Added

- **Home page before the planner:** the root URL `/` is now a static, semantic landing page written in plain HTML and CSS with no JavaScript, analytics or external asset requests. It explains what DreamLand is, how it works, what owners can do today, the local-only privacy model and honest limits — experimental photo import, estimates versus surveyed boundaries, items not built yet, and slope/contours/drainage out of scope for v1 — before linking to the planner at `/app/`. The planner's header brand links back home.
- **Search, link previews and install metadata:** the home page and `/app/` entry now carry descriptive titles and descriptions, `meta robots`, canonical URLs, Open Graph tags and Twitter `summary_large_image` tags with absolute image URLs, 1200 × 630 dimensions and alt text, plus JSON-LD (`WebSite`, `Organization`, `WebApplication` on home; `WebPage` on the planner). `public/` adds plain-text `robots.txt`, valid XML `sitemap.xml`, `site.webmanifest`, generated 192/512 px PNG icons, a 180 px Apple touch icon and a generated 1200 × 630 `og-image.png`. `index.html` and `app/index.html` use a `__SITE_URL__` token replaced in `vite.config.ts` from `VITE_SITE_URL` (default `https://ichidera.github.io/DreamLand/`).
- **Helpful 404 page:** `404.html` explains what happened and links back to the home page and planner. The Vite build is now multi-page (`appType: 'mpa'`) with home, planner, privacy, terms, contribution and 404 entries; missing page requests return a real HTTP 404 with the helpful body in build preview as well as production.
- **Legal links at every entry point:** the home page privacy card and footer, planner footer and photo-import footer link to Privacy Policy and Terms of Use (the contribution screen also links both and the planner/footer/consent header link to Data contribution). Styles keep the links readable on dark home bands, wrap cleanly, and meet touch-target sizing in the app, import and legal navigation/footers. `public/sitemap.xml` lists `/legal/privacy/`, `/legal/terms/` and `/legal/contribution/`. `README.md`, `docs/About.md`, `scripts/README.md` and `docs/visual-changelog/README.md` now state the current local-only/no-upload-endpoint truth, link the legal pages and document that adding a contribution backend would change the privacy/no-network story.
- **Committed synthetic site assets and generator:** `public/screenshots/workspace-preview.jpg` (a synthetic demo workspace used on the home page), `public/og-image.png` and the PNG icons are regenerated from the production build by `npm run site:assets` (`scripts/generate-site-assets.mjs`).
- **Optional 3D house styles:** buildings now accept an optional `style` (`roof: flat | gable | hip`, `pitchDeg` 10°–45° defaulting to 30° gable / 25° hip and ignored for flat roofs, `ridge: long | short` for gables, curated wall/roof palette IDs and a `windows` toggle). A building without `style` renders exactly as the previous flat box; `heightM` remains wall/eaves height. `building-style.ts` holds schema, palette/contrast helpers, normalisation and equality; `roof.ts` builds flat/gable/hip roof faces, unit normals, ridge geometry and envelope points from the footprint, rotation, pitch and ridge direction (gable rise `span / 2 × tan(pitch)`, clamps for spans under 2 m and `MAX_ROOF_RISE_M = 6`, square hips become an apex without division by zero); `facade.ts` places doors on the long wall and spaced windows in wall coordinates, projects each corner separately and caps openings per wall (no openings under 1.5 m wall height). The 3D scene draws shaded walls first, culls roof faces against outward normals and draws them far-to-near, gives roofs tilt-aware sun shading, projects openings in perspective and builds cast shadows from the convex hull of the footprint plus all roof vertices. Fit checks, snapping, measuring, resize handles, coverage and the flat view stay footprint-only and unchanged; project files remain version 1, with imported styles sanitised, pitches clamped and unknown values falling back to defaults.
- **House presets, style controls and storeys:** twelve editable presets — Cabin / tiny home 3 × 6 m gable, 1-bedroom cottage 6 × 8 m gable, 2/3/4-bedroom bungalows 9 × 11 / 11 × 13 / 13 × 15 m hip, Two-storey family home 9 × 12 m gable, Duplex 10 × 12 m hip, Modern flat-roof house 8 × 14 m, Row/terrace unit 5 × 12 m gable, Staff/guest quarters 5 × 6 m flat, Garage (double) 6 × 6 m gable and Farm shed / barn 8 × 16 m gable at 20° — appear as cards with roof glyphs, owner-unit size/area, storeys and roof in the inspector and quick-add palette. Cards carry **“Typical, edit freely — sizes are starting points, not building code or a design.”** Applying a preset sets size, storeys and roof in one undoable history step and preserves position, rotation, label, lock state, colours and window preference; multi-select uses pure locked-aware helpers so only unlocked selected buildings change. The inspector adds roof/pitch/ridge/storeys controls, curated wall and roof swatches with verified WCAG text contrast (white, cream, sand, grey, terracotta, sage, blue-grey walls; terracotta tile, slate, brown, dark red, green roofs) and a windows/door toggle; the storeys stepper changes only `heightM` at about 3 m per storey. `useHistoryState` exposes pure update helpers while keeping drag/coalescing behaviour; style edits coalesce as one pitch drag.
- **Privacy Policy and Terms of Use pages:** two separate static pages at `/legal/privacy/` and `/legal/terms/` (plain HTML and CSS, no script and no external run-time asset requests, each with skip link, header/footer navigation, canonical URL, Open Graph/Twitter card, manifest/touch icon metadata and sitemap entry). The Privacy Policy has a plain-language summary at the top, the current local-only truth with the actual `localStorage` keys (`dreamland.working.v1`, `dreamland.layouts.v1`, `dreamland.import-undo.v1`, `dreamland.workspaceHelp.v1`, `dreamland.reader-corrections-consent.v1`, `dreamland.reader-corrections.v1`, `dreamland.contribution.v1`), non-collection, honest GitHub Pages hosting-log disclosure, local photo/OCR processing, optional contributions (including no upload endpoint, EXIF/GPS-stripped canvas crops, no “anonymous” promise, removing visible names/contact details before labelling, concrete 90-day/12-month/30-day retention and deletion limits, withdrawal, ownership/licence, no selling/ads, separate choices, under-18s, NDPA 2023 / GDPR / CCPA rights, version/date/contact). The Terms of Use cover visualization-only status, **“Confirm boundaries with a licensed surveyor.”**, estimates, experimental photo import, 3D **“Illustration, not to scale”**, no slope/contours/drainage, user content/permission, acceptable use, Apache-2.0 code versus the hosted site, as-is warranty and liability limits with mandatory-rights carve-outs, changes, Nigerian governing law and contact. Shared metadata lives in `src/features/legal/content.ts`; `LegalLinks.tsx` and base-aware `legalPageUrl` render the links in the home privacy card/footer, planner footer, photo-import footer and legal page footers (plus links throughout the consent screen). General contact is a plain outbound link to the separate feedback site (`https://ichiderafeedback.lovable.app/`, new tab, `rel="noopener noreferrer"`, no query parameters); the legal pages disclose that Lovable-hosted feedback site's stored fields, anonymous-message deletion limit and host logs. Legal copy is plain-language project drafting, not lawyer-reviewed and not legal advice; deletion requests and contribution packages use the configured project email alias only where needed, with plain `mailto:` links without query parameters.
- **Optional Data contribution consent screen:** `/legal/contribution/` is a separate React entry (plain HTML fallback shell, local CSS/bundle only, no external requests) with consent off by default and no pre-ticked boxes. It offers separate choices for corrected values (field, before/after text, units, confidence if recorded, app version) and/or small canvas-re-encoded JPEG crops around numbers; whole plan photos, layouts and app usage are explicitly not requested. It requires ownership/permission confirmation, lists every saved correction with its data preview/thumbnail, allows removing/re-including items, and only enables the package and exact JSON preview after choosing **Allow selected items**. **No thanks** and **Allow selected items** share identical neutral styling, size and side-by-side placement; a visible switch withdraws future consent; **Delete what I've shared** clears local choices, selection and ID after confirmation and explains it does not delete the saved corrections log, plots, or packages already downloaded/sent. Allowing creates a random local `dlc-<16 hex>` contribution ID so a withdrawal or deletion request can be matched without an account. Changing data categories, permission or included items turns consent back off until allowed again; loading a stored notice with an older version or purpose resets consent and displays a re-consent notice (preserving a valid ID). Storage writes failing (blocked/unavailable `localStorage`) surface `CONTRIBUTION_STORAGE_FAILURE_MESSAGE` and leave choices unchanged. The screen explains there is currently **no upload endpoint**: DreamLand sends nothing, the download is a local `dreamland-contribution` version 1 JSON package (allowlisted fields only; no file names, local correction IDs, timestamps, original photos, unrequested categories or original metadata), and the owner would email it themselves if they choose. Package/notice copy states the exact purpose **“improve the app's ability to read plan photos”**, limited permission/licence, retention/deletion limits including the trained-model limit, and no selling/ads/third-party sharing; an added backend endpoint would change these privacy/no-network claims and requires updated pages and fresh consent. The flow stays accurate by saying visible names and contact details are removed before labelling, never promising anonymity.
- **Legal tests:** `src/features/legal/contribution.test.ts` covers defaults, documented storage key, storage failure/unavailable path, stale version/purpose re-consent, ID persistence/format, validation, scope changes resetting consent, decline/withdraw/delete behaviour, include/exclude/removal, crops-only values-only/both package allowlists, metadata/unselected-field exclusion, JSON preview redaction and safe filenames. `src/features/legal/legal-pages.test.ts` checks the static Privacy/Terms/contribution shells (no scripts/remote assets in static pages, version/date/restricted email contact, all required policy/terms sections, exact disclaimers), sitemap entries, base-aware legal URLs, non-preticked/off defaults, equal-choice markup, SSR of `LegalLinks`, `ContributionScreen`, `App` footer and import footer links.

### Changed

- Planner entry moved from root `index.html` to `app/index.html`; root `index.html` is the static home page. Home actions and the planner brand link work under both `/` and the `/DreamLand/` GitHub Pages subpath.
- `scripts/visual-changelog.mjs` now opens the planner at `/app/` after serving the production build and captures the static home page first; it also clears `localStorage` at the end and captures the Privacy Policy, Terms of Use and off-by-default contribution consent pages. `README.md` / `CONTRIBUTING.md` / `scripts/README.md` document the new entries, routes, metadata variables, asset generator, legal links and current no-upload contribution truth.
- Hidden project-import and photo-import file inputs now use the `hidden` attribute with explicit `aria-label` values instead of the 1 × 1 `sr-only` class, so they are no longer exposed as tiny unlabeled controls.
- The 3D workspace hint, canvas tag, 3D PNG export footer and perspective share summary now keep the exact wording **“Illustration, not to scale”** visible alongside the existing illustration notes; flat view/export wording and layout are unchanged. 3D exports and print sheets now show the styled house geometry and facade openings while keeping the mandatory boundary notice and stale-free camera reset behaviour.
- `scripts/visual-changelog.mjs` now gives Home a gable roof, sage walls, slate roof and windows/door before saving layouts, so the captured flat inspector, export sheet and 3D illustration record the new style controls and roof/facade rendering; preset cards use a readable single-column layout in the palette, inspector and narrow screens.
- Both new pure domain prefixes (`building-style.ts`, `roof.ts`, `facade.ts`, `building-presets.ts`) and workspace building UI live in dedicated files under their owning folders, with the existing flat renderer untouched when `style` is absent.
- App version bumped to `0.6.0` (`package.json`, `package-lock.json`, corrections-log metadata `APP_VERSION`).

### Verification

- Linkpreview MCP baseline before the change: **SEO 81 (B), Social sharing 67 (D), Icons 74 (C), Accessibility 70 (C)** with missing canonical, Open Graph/Twitter tags, social image, JSON-LD, invalid `robots.txt`/`sitemap.xml`, soft 404, missing manifest, unlabeled/tiny file inputs and missing `h1`.
- Linkpreview MCP after the change (local production preview): home page **SEO 100, Social sharing 100, Icons 100, Accessibility 100**, zero issues and zero warnings; `/app/` also **100 / 100 / 100 / 100**. Desktop (1440 × 900) and phone (390 × 844) screenshots reviewed. JSON-LD, canonical/OG/Twitter URLs, `robots.txt`, `sitemap.xml`, manifest, icons, social image and custom 404 were validated by the scan; the home page makes no external requests.
- Typecheck and unit suite passed at **29 files / 253 tests**, including roof geometry (face/plan-area sums, gable rise and ridge formula, square hip apex, clamps, orientation and malformed footprints), outward-normal culling/order across camera angles, roof+footprint shadow hull containment, projection of opening corners, palette/contrast/default/clamp/sanitising rules, all 12 preset definitions and locked-aware preset/style/history updates, facade placement/caps, scene markup for legacy vs styled gable/flat/hip buildings, project-file style sanitising and the exact 3D disclaimer in exports/share summaries.
- Browser verification in headless Edge against the production build: preset add/apply with Undo/Redo, a fast four-step pitch scrub collapsing to one undo, storeys changing only height, multi-select style/preset changes skipping a locked house, exact `Illustration, not to scale` text, no console/page errors. A 30-house layout on the synthetic demo plot with **Windows and door** enabled rendered 93 roof faces and 226 visible openings; switching to 3D committed in about 166 ms and an orbit pointer sequence took about 177 ms in the headless desktop run. A touch-emulated 390 × 844 viewport had no horizontal overflow (roof buttons 103 × 56 px, swatches 76 × 44 px). A physical-phone ~30-house check and real-owner timing/feedback were not performed, so those remain open manual checks.
- Release capture set completed with 12 timestamped images and no page/console errors (OCR noise filter as documented); the later 15-image capture set below adds the legal pages and contribution consent screen with no errors. LinkPreview-style heuristic checks on the built local pages (accessibility 100 on home and all three legal/contribution pages) informed adding Open Graph/Twitter, manifest, touch-icon and concise description metadata to the legal entries; local canonical/OG image warnings only reflect scanning on localhost against the deployed canonical URL.
- **Legal pages, links and contribution consent verification:** `npm run typecheck`, `npm test` at **31 files / 295 tests** (including entry metadata checks), `npm run build`, subpath build with `VITE_BASE_PATH=/DreamLand/` and `git diff --check` passed. Headless Edge checks against the built site verified: all static legal pages and home load with 200, no external requests and no horizontal overflow at 1440 × 960 or 390 × 844; nav/footer/app/import legal links meet 44 px touch targets; home/app/privacy/terms/contribution links resolve under `/DreamLand/`; contribution screen starts off with no pre-ticked boxes, identical computed style/size/placement for **No thanks** and **Allow selected items**, disabled download before consent, visible error when invalid, values-only and crops-only selection previews/removals, exact JSON preview with crop data redacted, downloaded local JSON packages matching selection/ID with local IDs/timestamps/unselected data excluded and no base64 leak into preview, switch withdrawal keeping ID, **No thanks** clearing choices/permission to off while keeping ID, **Delete what I've shared** clearing only contribution storage, stale notice re-consent reset, storage-failure error without changing the controlled choice, no console/page errors, and import footer links visible on mobile. Subpath serving confirmed sample-plan fetch still uses `/DreamLand/sample-plans/...` and contribution JS/CSS/links stay under the base. A physical-phone pass and real-owner usability/timing pass were not performed; the legal copy was not independently lawyer-reviewed, the deletion-request and contribution-package email is limited to those two contexts, and the owner should review the feedback site wording before public launch.

### Visual record

Release capture set — **v0.6.0**, 2026-12-26 14:12:12 UTC (viewport 1440 × 960; exports are 2400 × 1650 PNGs), indexed in [`docs/visual-changelog/README.md`](visual-changelog/README.md). Existing v0.5.0 sets and the earlier 13:09:18 UTC v0.6.0 set are kept unchanged.

- `docs/visual-changelog/v0.6.0_20261226T141212Z_00-home.png`
- `docs/visual-changelog/v0.6.0_20261226T141212Z_01-entry.png`
- `docs/visual-changelog/v0.6.0_20261226T141212Z_02-entry-preview.png`
- `docs/visual-changelog/v0.6.0_20261226T141212Z_03-import-photo.png`
- `docs/visual-changelog/v0.6.0_20261226T141212Z_04-workspace.png`
- `docs/visual-changelog/v0.6.0_20261226T141212Z_05-flat-resize.png`
- `docs/visual-changelog/v0.6.0_20261226T141212Z_06-zoom-pan.png`
- `docs/visual-changelog/v0.6.0_20261226T141212Z_07-compare.png`
- `docs/visual-changelog/v0.6.0_20261226T141212Z_08-share.png`
- `docs/visual-changelog/v0.6.0_20261226T141212Z_09-3d.png`
- `docs/visual-changelog/v0.6.0_20261226T141212Z_10-export-sheet.png`
- `docs/visual-changelog/v0.6.0_20261226T141212Z_11-export-3d.png`
- `docs/visual-changelog/v0.6.0_20261226T141212Z_12-privacy-policy.png`
- `docs/visual-changelog/v0.6.0_20261226T141212Z_13-terms-of-use.png`
- `docs/visual-changelog/v0.6.0_20261226T141212Z_14-contribution-consent.png`

Earlier v0.6.0 capture set (kept as history, before the legal screens) — **v0.6.0**, 2026-12-26 13:09:18 UTC:

- `docs/visual-changelog/v0.6.0_20261226T130918Z_00-home.png`
- `docs/visual-changelog/v0.6.0_20261226T130918Z_01-entry.png`
- `docs/visual-changelog/v0.6.0_20261226T130918Z_02-entry-preview.png`
- `docs/visual-changelog/v0.6.0_20261226T130918Z_03-import-photo.png`
- `docs/visual-changelog/v0.6.0_20261226T130918Z_04-workspace.png`
- `docs/visual-changelog/v0.6.0_20261226T130918Z_05-flat-resize.png`
- `docs/visual-changelog/v0.6.0_20261226T130918Z_06-zoom-pan.png`
- `docs/visual-changelog/v0.6.0_20261226T130918Z_07-compare.png`
- `docs/visual-changelog/v0.6.0_20261226T130918Z_08-share.png`
- `docs/visual-changelog/v0.6.0_20261226T130918Z_09-3d.png`
- `docs/visual-changelog/v0.6.0_20261226T130918Z_10-export-sheet.png`
- `docs/visual-changelog/v0.6.0_20261226T130918Z_11-export-3d.png`

## [0.5.0] - 2026-12-26

Fifth milestone: merge `main`'s import safeguards, 24-hour **Undo import** and storage-failure warnings with simple shape entry, starter layouts, true orbiting 3D illustration, printable sheets, physical-phone touch verification and a static deployment path that produces a public link.

### Added

- **True 3D perspective illustration view:** the workspace's **Flat | 3D** toggle now renders a real orbiting perspective camera instead of the fixed 2.5D depth squash (`projection/project.ts`). Drag empty space to orbit or tilt; scroll or pinch to zoom; **Reset** restores the default 35° yaw / 40° pitch view. Buildings are 3D prisms with camera-facing walls shaded by a fixed southwest sun, roofs and world-space convex-hull cast shadows; trees and plants are rounded canopy volumes with perspective-scaled ellipses, trunks and ground shadows; fences project posts and two rails at real fence height with cast shadows. True perspective foreshortening and depth sorting replace screen-space offsets; dragging items still unprojects pointer movement onto the flat ground plane through the orbit camera (`unprojectGround`), while fit checks, snapping, measuring, labels and handles stay in the flat view. The camera angles carry through PNG export, share preview/summary and the printable sheet. The renderer stays dependency-free SVG with no 3D engine or WebGL payload, so the production bundle grows by about 3 kB raw (~1.2 kB gzip). Copy is now explicitly **3D view · illustration, not to scale**.
- **Simple plot entry is now the default:** owners pick a shape — **Rectangle** (two side lengths), **Four sides + area** (estimated outline), or **Draw** corners on a grid and type each real side length — with bearings/distances and corner coordinates kept under **Advanced (survey plan)**. Estimated shapes carry an estimate label and note through the editor, preview, workspace, share/PNG export and printable sheet (`simple-draft.ts`, `SimpleEntry.tsx`, `DrawGrid.tsx`, `shapeEstimateNote`). The wording explicitly says **not a surveyed boundary**, and both export and print sheets show a prominent amber **ESTIMATE — NOT SURVEYED** banner with the note wrapped at readable size (the north arrow moves below it). The four-sides-plus-area estimator now refines around the maximum-area peak so exact square inputs (for example four 20 m sides and 400 m²) resolve instead of missing the peak.
- **Starter layouts, quick add and Option B:** editable starter layouts for a family home with garden, a small farm and rental plots (`starter-layouts.ts`, `StarterLayoutsPanel.tsx`); quick-add groups for a house + drive, garden corner and farm bed (`ItemPalette.tsx`); and **Copy current as Option B** with unique naming (`SavedLayouts.tsx`). Starter layouts replace canvas items as one undoable history step.
- **Editing comforts:** undo/redo history (`useHistoryState`) with toolbar buttons and `Ctrl/Cmd+Z` / `Ctrl/Cmd+Y` / `Shift+Ctrl/Cmd+Z`; flat-view snapping to plot edges/corners and other items with alignment guides (`snap.ts`); a two-point measure tool showing distance and a live status message; **Select many** and Shift/Ctrl/Cmd multi-select with group move, duplicate, lock and remove; item lock that blocks drag/resize and disables geometry fields; and item rename. Delete/Backspace removes selected items outside text fields, and drag/resize operations are bracketed into single history entries.
- **Project file backup and import:** versioned `dreamland-project` format (version 1) exported as JSON and validated on import (`project-file.ts`, `ProjectFileControls.tsx`). Import asks for confirmation in a focus-trapped dialog before replacing the open plot, opens the workspace when the imported geometry is valid, and merges backup layouts into saved layouts already on the device. Same-ID layouts with identical content are skipped; conflicting same-ID layouts are both kept, with the imported copy assigned a fresh ID and a unique `(imported)` name. The entry and workspace screens both expose export/import controls.
- **Import safety and undo:** before an import replaces the open plot, the working plot is automatically snapshotted in `localStorage` under `dreamland.import-undo.v1` for **24 hours** (`writeImportUndoBackup` / `readImportUndoBackup` / `clearImportUndoBackup` / `importUndoRemainingMs`). Each import overwrites the previous snapshot, so **Undo import** always restores the plot that was open just before the latest import, and the control says so; undo leaves saved layouts in place. The panel survives reloads, clears its stored copy and disappears when the 24 hours pass, and import success messages no longer leave a stale promise of recovery. If the extra Undo copy cannot be written because browser storage is nearly full or blocked, the import dialog explains that and recommends **Export project file first**, then asks separately before choosing **Import without Undo copy**; that fallback clears any older snapshot and still lets the import update the open plot in memory while reporting any further storage failure.
- **Storage failures are never silent:** `writeWorkingState`, layout save/delete/merge, the pre-import backup and the optional corrections log now report failed writes. The app shows a persistent alert (and inline messages where the action failed) explaining that browser storage is full or blocked and pointing to **Export project file** to keep a backup; failed layout merges still keep the merged result in memory so it can be exported immediately.
- **Honest roadmap in the README:** an **An honest roadmap** section separates planned/being-explored work (photo-import refinements, owner-entered setback guides first among boundary helpers, easement annotations and curved boundaries) from what is deliberately out of scope for v1 (slope, contours, drainage and hillside suitability, which move up only if owners ask around drainage or building on hills). Setback and boundary helpers are framed as the owner's visual input, never legal advice or a planning determination.
- **Printable / Save as PDF sheet:** a print-only A4 landscape sheet (`PrintSheet.tsx`) reuses `ExportSheet` for plot layout, plot size, legend, scale bar/north arrow or perspective note, shape-estimate banner and the mandatory notice. Print CSS isolates the sheet so it prints as one page; the workspace adds **Print / Save PDF** using the browser print dialog (choose Save as PDF). No new dependency was added.
- **Deployment path for a public link:** `.github/workflows/deploy-pages.yml` typechecks, tests, builds and deploys `dist/` to GitHub Pages on `main` pushes or manual `workflow_dispatch` (previewable from `feat/3d-view` without merging it into `main`). `vite.config.ts` accepts `VITE_BASE_PATH` (normalising leading/trailing slashes) so `base`, the synthetic sample plan and the local `ocr/` asset URLs work under a repository subpath; no backend or runtime fetch is added. README documents enabling Pages and a quick-tunnel route for an immediate temporary public link from a local production build.
- **Phone/touch and accessibility improvements:** coarse-pointer hit radius (48 px diameter) and larger visual resize handles, touch-sized controls and inputs, responsive single-column layout, and a fix for a mobile entry-grid min-content feedback loop that previously caused the preview canvas and form to keep widening. Coarse-pointer hints now say **pinch to zoom** instead of scroll-or-pinch, and the Quick tips note two-finger pinch. A physical-phone check on a connected Android handset (Xiaomi `2201122G`, Android 13, Chrome 104, synthetic demo data, real touch events dispatched over ADB/CDP to the locally served production build) verified that single-finger 3D touch orbit and empty-canvas pan in flat view do not conflict: orbit changes the camera while zoom stays 100%, an item drag moves ground coordinates without orbiting, Flat from 3D keeps its view, switching from flat to 3D resets canvas zoom/pan, and a two-finger pinch beginning on an item zooms (to 194%) without moving the item. Added a dismissible first-run Quick tips panel (`dreamland.workspaceHelp.v1`), a simple-mode **Starter rectangle** sample plot, plainer copy across entry/workspace/fit/inspector, a skip link, focus-visible styles, modal focus trap/restoration, keyboard-operable draw grid, stronger muted-text contrast, screen-reader labels/live announcements and reduced-motion support.
- After a missed crop, photo import explains when the crop or photo resolution is likely too small and suggests zooming in or retaking the photo (`cropLikelyTooSmall` / `isLowResolutionPhoto` helpers, with named 16 px crop-side and 1024 px photo long-edge thresholds).
- Photo import now warns as soon as a loaded photo has a long edge of 1024 px or less (“This photo is quite small… try a larger photo”), before the owner starts drawing. The empty state lists capture tips: hold the phone flat above the plan, use even light, fill the frame, and photograph the plan in sections so the numbers are large.
- The photo stage has 90° rotate-left / rotate-right controls; **Reset** restores zoom, pan and rotation. Boxes drawn in a rotated view map back to source coordinates before OCR and candidate overlays map into the rotated view.
- Single-value crop normalisation now tolerates a minutes prime read as a double quote before seconds, a minutes prime read as a degree sign, and a letter `o`/`O` where a degree sign belongs. This recovered two delimiter-swap bearings on the same evaluation set (5→7/47 complete bearings; 33 exact values; noise 28→26) without changing blanks, distances or areas.
- Privacy-safe evaluation in [`docs/OCR-EVALUATION.md`](OCR-EVALUATION.md): 41 of 48 empty crops were small or low-resolution, 7 were rotated/overlapping labels, and none were stamp-covered. The far/unparsed bucket is now split into parseable wrong numbers and unparseable/wrong-kind outputs (bearings 10 = 4 + 6; distances 8 = 6 + 2; areas 2 = 2 + 0); none of the 8 unparseable outputs was a safely recoverable symbol swap. After correcting a local near-miss parser bug, 6 of 74 failed readings are near-misses (4 bearings, 2 distances), so closure-based correction suggestions were not added. No owner timing study was run; import stays **experimental**.

### Changed

- The old **Perspective (2.5D)** view is now the **3D** view in the workspace toggle, canvas tag, hints, inspector height note, export subtitle/note and share summary. The 3D camera resets when the plot shape changes, when a project is imported or restored with **Undo import**, or when **Reset** is pressed, and stays put while renaming the plot or switching between Flat and 3D.
- Rotated photo views are fitted to the viewport without upscaling small images; nearest-point/tap boxes and drag boxes use display orientation then convert to source coordinates. The existing experimental label, local-only operation, owner confirmation and boundary notice are unchanged.
- PNG/share exports now optionally include the shape-estimate note when the plot was entered as a four-sided sides+area estimate or grid sketch; the estimate note and print banner use stronger "not a surveyed boundary" wording, and the mandatory notice is unchanged.
- The **Import project file** control is a real keyboard-focusable button triggering the local file input rather than a non-focusable label.
- Unit tests extended to **23 files / 202 tests** (3D orbit projection, true perspective foreshortening, ground unprojection, orbit clamping, building face visibility/sun shading, convex-hull shadows and 3D export sheet with estimate banner; simple-draft shapes/units/estimate notes, project-file parse/serialize, layout conflict merging, two-import undo snapshot overwrite, undo-backup retention/expiry, nearly full storage refusing the extra Undo copy while still allowing the working plot to be replaced, storage-write failure reporting, corrections storage errors, snapping, starter layouts and printable/export sheet banner, plus updated existing tests). Desktop browser checks covered 3D orbit/Reset/ground dragging, estimate banners on entry/workspace/3D export/print sheet (including print-media banner layout in the printable SVG and PDF), same-geometry import and Undo import restoring the default camera, and subpath hosting under `/DreamLand/` (assets, synthetic sample plan and local OCR files loading with no root-relative leaks). A physical Android phone check verified single-finger 3D orbit, item ground drag, flat pan, Flat↔3D view switching, touch hint copy and item-origin pinch zoom with no console errors. Earlier browser checks covered entry shapes and draw grid, starter/quick-add/Option B, undo/redo, snapping guides, measure, multi-select group drag, lock, rename, project export/import, conflict-preserving merge, sequential imports with Undo restoring the plot from just before the latest import, undo expiry hiding the control, nearly-full storage fallback (export-first advice and Import without Undo copy), simulated-full storage warnings for autosave/layouts/import/corrections, PNG/share export, print-estimate banner fit and print PDF page count.
- App version bumped to `0.5.0` (`package.json`, `package-lock.json`, corrections-log metadata `APP_VERSION`).

### Fixed

- **3D touch gesture conflict:** on the physical Android Chrome 104 device, a two-finger pinch that started with one finger on a Home item moved the item instead of zooming. `PlotCanvas` now treats a second touch during an unmoved item drag as the start of a pinch, ignores competing extra touches during active item/resize drags, and lets the SVG handle the two-finger pinch; coarse-pointer hints changed to **pinch to zoom**. Re-checked on the phone: item-origin pinch zoomed to 194% with the item's coordinates unchanged, and single-touch orbit/pan/item-drag remained independent.
- **Stale 3D camera after import and Undo import:** same-geometry project import or Undo import previously kept the previous plot's orbit angles because resetting depended only on geometry. `App` now increments a `projectResetKey` on both import and Undo import and `WorkspaceScreen` includes it in the camera-reset effect, so the default 35° yaw / 40° pitch view is restored even when geometry is unchanged.

### Visual record

Release capture set — **v0.5.0**, 2026-12-26 08:22:17 UTC (viewport 1440 × 960; exports are 2400 × 1650 PNGs), full index in [`docs/visual-changelog/README.md`](visual-changelog/README.md):

- `docs/visual-changelog/v0.5.0_20261226T082217Z_01-entry.png`
- `docs/visual-changelog/v0.5.0_20261226T082217Z_02-entry-preview.png`
- `docs/visual-changelog/v0.5.0_20261226T082217Z_03-import-photo.png`
- `docs/visual-changelog/v0.5.0_20261226T082217Z_04-workspace.png`
- `docs/visual-changelog/v0.5.0_20261226T082217Z_05-flat-resize.png`
- `docs/visual-changelog/v0.5.0_20261226T082217Z_06-zoom-pan.png`
- `docs/visual-changelog/v0.5.0_20261226T082217Z_07-compare.png`
- `docs/visual-changelog/v0.5.0_20261226T082217Z_08-share.png`
- `docs/visual-changelog/v0.5.0_20261226T082217Z_09-3d.png`
- `docs/visual-changelog/v0.5.0_20261226T082217Z_10-export-sheet.png`
- `docs/visual-changelog/v0.5.0_20261226T082217Z_11-export-3d.png`

Earlier pre-release v0.5.0 capture set, kept unchanged as history and still indexed in the visual changelog:

- `docs/visual-changelog/v0.5.0_20261222T095455Z_01-entry.png`
- `docs/visual-changelog/v0.5.0_20261222T095455Z_02-entry-preview.png`
- `docs/visual-changelog/v0.5.0_20261222T095455Z_03-import-photo.png`
- `docs/visual-changelog/v0.5.0_20261222T095455Z_04-workspace.png`
- `docs/visual-changelog/v0.5.0_20261222T095455Z_05-flat-resize.png`
- `docs/visual-changelog/v0.5.0_20261222T095455Z_06-zoom-pan.png`
- `docs/visual-changelog/v0.5.0_20261222T095455Z_07-compare.png`
- `docs/visual-changelog/v0.5.0_20261222T095455Z_08-share.png`
- `docs/visual-changelog/v0.5.0_20261222T095455Z_09-3d.png`
- `docs/visual-changelog/v0.5.0_20261222T095455Z_10-export-sheet.png`
- `docs/visual-changelog/v0.5.0_20261222T095455Z_11-export-3d.png`

### Planned

- Run an import-versus-typing timing comparison with real owners; import stays labelled **experimental** until then.
- Continue expanding the real-plan OCR test set before considering any model training; improve crop reader accuracy on tiny text, split labels and low-resolution scans.
- Setbacks as owner-entered visual guides first (never legal advice or a planning determination), then easement annotations and curved-boundary approximations.
- Slope, contours and drainage are deliberately out of scope for v1; revisit only if owners raise drainage or building on hills as a priority.
- Installable offline PWA, optional direct PDF download and broader physical-phone/browser verification.

## [0.4.0] - 2026-12-21

Fourth milestone: make photo import honestly experimental, switch the primary path to owner-selected crop reading with a zoomable plan beside the assignment table, and evaluate each crop OCR change independently on the same eight-plan set.

### Added

- **Experimental crop-first photo import**
  - Import dialog is labelled **Experimental** and states that photo import is not a dependable time-saver yet; entry-screen copy and docs carry the same framing.
  - Zoomable/pannable plan stage beside the always-visible assignment table: wheel/pinch zoom anchored at the pointer, toolbar `−` / zoom % / `+` / reset, select/pan tool toggle, drag-to-draw boxes and tap-to-select boxes, source-coordinate overlays and tappable reading chips.
  - Owner-selected crop reader (`crop-ocr.ts`, `canvas.ts`, `crop.ts`) reads only the chosen box with a warm local Tesseract worker reused across boxes in one import session. Returns at most one candidate per crop; owner still confirms and taps to assign.
  - Whole-page reading remains available only as an explicit experimental fallback button; it no longer runs automatically.
  - Crop strategy defaults to upscaling plus 30° rotation passes, chosen from the measured ablation; restricted character whitelist and single-line mode remain configurable experiment options.
  - Pure crop helpers for box clamping, rotation angles, anchoring-aware candidate selection, crop OCR text normalisation and usable-box checks, with unit tests.
- **Crop OCR evaluation**
  - Same eight evaluable plans, 107 simulated owner boxes, privacy-safe aggregate results in [`docs/OCR-EVALUATION.md`](OCR-EVALUATION.md): crop reader **15/47 distances (31.9%), 5/47 complete bearings (10.6%), 11/13 stated areas (84.6%)** versus the earlier whole-page baseline 7/47 (15%), 0/47 (0%), 2/13 (15%).
  - Independent ablations tested upscaling, rotation attempts, restricted whitelist and single-line mode; adopted upscaling + rotations because the other features lost punctuation or area-unit context. 107 boxes in 130.3 s (~1.2 s average per box with a warm worker).
  - Candidate parser now recognises common acre (`AC`/acres), square-foot (`SF`) and square-metre (`SQ. METRES`, `SQR MTRS`) area labels, and crop parsing recovers a decimal point that low-resolution OCR split into a space.

### Changed

- Photo import UI refocused around one-value crop reading: plan beside table, zoom/pan controls, selection box, immediate chip creation, clearer error/info states and experimental wording throughout.
- Crop extraction uses a tiny source margin plus synthetic white margin instead of generous source padding, preventing adjacent labels from bleeding into a crop.
- Removed contrast stretching from crop preparation because it amplified paper stripes on low-resolution crops.
- Cross-rotation scoring now rewards anchored matches and coverage; whitelist passes returning clean text with confidence 0 keep a conservative fallback confidence.
- App version bumped to `0.4.0` (`package.json`, `package-lock.json`, corrections-log metadata `APP_VERSION`).

### Fixed

- Integer-only area values with no context/unit are no longer invented as candidates; grouped area parsing and unit handling cover more real survey labels.
- Candidate selection no longer lets an unanchored fragment from a wrong rotation outrank a clean upright value.
- Crop worker is disposed on file change/dialog close; aborts are handled without leaking worker state.

### Tests and docs

- Added crop helper and import-view tests, plus parser coverage for acre/square-foot/square-metre area labels and split-decimal crop text; suite now **16 files / 157 tests**.
- Rewrote photo-import sections in `README.md`, `docs/About.md`, `docs/OCR-EVALUATION.md` and in-app copy with the measured crop results and limitations.
- Updated visual changelog capture for the crop-first/zoomable import flow and README hero capture.
- New timestamped v0.4.0 visual capture set (1440 × 960 viewport; exports are 2400 × 1650 PNGs).

### Visual record

Fourth timestamped capture set — **v0.4.0**, 2026-12-21 16:00:04 UTC (details in [`visual-changelog/README.md`](visual-changelog/README.md)):

- `docs/visual-changelog/v0.4.0_20261221T160004Z_01-entry.png`
- `docs/visual-changelog/v0.4.0_20261221T160004Z_02-entry-preview.png`
- `docs/visual-changelog/v0.4.0_20261221T160004Z_03-import-photo.png`
- `docs/visual-changelog/v0.4.0_20261221T160004Z_04-workspace.png`
- `docs/visual-changelog/v0.4.0_20261221T160004Z_05-flat-resize.png`
- `docs/visual-changelog/v0.4.0_20261221T160004Z_06-zoom-pan.png`
- `docs/visual-changelog/v0.4.0_20261221T160004Z_07-compare.png`
- `docs/visual-changelog/v0.4.0_20261221T160004Z_08-share.png`
- `docs/visual-changelog/v0.4.0_20261221T160004Z_09-perspective.png`
- `docs/visual-changelog/v0.4.0_20261221T160004Z_10-export-sheet.png`
- `docs/visual-changelog/v0.4.0_20261221T160004Z_11-export-perspective.png`

### Known limitations

- **Photo import remains experimental.** On eight real plans the crop reader still returned no candidate for 48 of 107 boxes and produced 28 extra/unmatched candidates; only 5/47 complete bearings were read exactly. Split bearing labels, tiny table text and low-resolution scans remain weak. The plan set is small; no model training is planned yet.
- Whole-page fallback still has the v0.3.0 limitations and low accuracy.
- OCR engine assets remain locally served from gitignored `public/ocr/` (~14 MB generated at install).

## [0.3.0] - 2026-12-21

Third milestone: validate v0.2.0 honestly on real plans, make heavy features load only when needed, and add workspace zoom/pan, side-by-side layout comparison and local sharing.

### Added

- **OCR validation and fresh-clone verification**
  - Clean-clone validation in a gitignored scratch copy: `npm ci` ran `postinstall`, generated `public/ocr/` (14.1 MB), built successfully and completed a real local photo import in Edge (11 candidates in about 7 s) with only same-origin requests and no external fetch.
  - Measured v0.2.0 local OCR accuracy on ten private local plans (eight distinct evaluable after excluding a byte-identical duplicate and a too-low-resolution copy): **distances 7/47 (15%), full bearings 0/47 (0%), stated areas 2/13 (15%)**; 49 candidates total, 9 matched, 40 extra/noise. Full 10-file runtime 276 s; evaluated-plan runtime 240 s.
  - Privacy-safe report in [`docs/OCR-EVALUATION.md`](OCR-EVALUATION.md) with only aggregate counts, timings, method and limitations. All real plans, candidates and ground truth stayed in gitignored local scratch folders.
  - Runtime asset guard in the reader: missing local OCR files stop with clear `npm run postinstall` instructions instead of a vague failure, and never fall back to a remote engine.
- **Workspace zoom and pan**
  - Mouse-wheel and two-finger pinch zoom anchored at the pointer, plus drag-empty-canvas panning and on-canvas `−` / zoom % / `+` / **Reset** controls (`data-testid` zoom buttons). Works in both Flat and Perspective views and shows the current zoom percentage.
  - Pure view helpers (`applyCanvasView`, `zoomCanvasViewAt`, `panCanvasView`, `clampCanvasZoom`, 0.5×–8× relative to fit) with unit tests. Scale bar and screen-space labels update with zoom; export and fit calculations keep using fitted world geometry.
  - View resets on plot-shape or Flat/Perspective change, and stays put while renaming the plot or changing unrelated draft text.
- **Side-by-side layout comparison**
  - **Compare** action on saved layouts (workspace always; entry screen when the current draft has a closed boundary).
  - Lazy-loaded comparison dialog with flat previews for current draft and selected saved layout, drawn at the **same pixels-per-metre scale** and each centred in its card, with scale bars, north arrow, item labels and boundary hatching.
  - Per-layout cards for plot area, coverage, covered/free ground, item count and fit flags; delta table (`Saved − current`) for plot area, coverage in percentage points, covered/free ground, all five land-use categories and item count. Saved layout selector switches the comparison in place.
  - Clear unavailable message for a saved layout without a valid closed boundary; mandatory boundary notice stays visible in the dialog.
- **Local sharing**
  - Workspace **Share** button opens a lazy-loaded local share dialog. It renders the PNG sheet locally (2400 × 1650, mandatory notice included), shows a preview image, and offers:
    - system share sheet with the PNG file when the browser/OS supports file sharing (`navigator.share`/`canShare`), falling back to download on failure;
    - always-available **Download PNG**;
    - copyable privacy-safe plain-text summary (plot area, coverage, covered/free ground, land-use categories, item/fit counts, active view label, boundary notice and "Made locally" line). Clipboard copy has a clear status/fallback; summary stays selectable in the textarea.
  - Sharing makes no upload or external request; the OS share sheet is only invoked from the owner's click.

### Changed

- **Lazy loading and bundle split:** `ImportSheet` is lazy/Suspense-loaded from the entry screen, `WorkspaceScreen` from `App`, and `CompareDialog`/`ShareDialog`/PNG export only when opened. OCR code (`tesseract.js` chunk) and `/ocr/*` assets/checks load only when a read starts; initial entry load requests neither the OCR chunk nor any `/ocr/*` file. Main JS fell from 571.99 kB (v0.2.0) to **315.97 kB (99.75 kB gzip)**; workspace 16.24 kB, import 41.79 kB, Tesseract 17.22 kB, export-image 205.48 kB, compare 6.84 kB, share 5.25 kB. No chunk exceeds the 500 kB warning limit. The shared preview scene, fit checks and polygon clipping stay in the main chunk because the entry preview needs `PlotCanvas`; OCR and workspace dialogs do not.
- PNG rendering split into reusable `renderPlotPng`, `downloadBlob` and `downloadPlotImage` exports; download action moved from `App` into the lazy workspace so fit/clipping are not pulled back into the entry via a dynamic import.
- Compact saved-layout rows in the workspace now stack their info and Open/Compare/Delete actions for readability; full-width entry rows keep inline actions.
- App version bumped to `0.3.0` (`package.json`, `package-lock.json`, corrections-log metadata `APP_VERSION`).
- Visual changelog capture script extended with saved Option A/B layouts, zoom/pan, comparison, share dialog and the new 11-shot scenario list, while keeping v0.1.0/v0.2.0 captures untouched.

### Fixed

- Resolved the Vite production warning about chunks larger than 500 kB by lazy-loading photo import, workspace and dialogs; initial JS chunk is under the limit with no build warning.
- Fresh-clone photo import path is verified after `npm ci` without copied local state; missing OCR assets now produce actionable setup guidance.
- OCR accuracy is no longer implied to be dependable: README and import docs now link the measured limitations and keep owner confirmation mandatory.

### Tests and docs

- Added unit tests for canvas view zoom/pan math (anchor invariance, clamping, pan), comparison snapshots/deltas/formatting/shared-scale transforms, and share summary content/disclaimer/privacy. Suite is now **14 files / 140 tests** (up from 11 / 127).
- Added [`docs/OCR-EVALUATION.md`](OCR-EVALUATION.md); updated README, `docs/About.md`, visual-changelog index, scripts docs and this changelog.
- New timestamped v0.3.0 visual capture set (1440 × 960 viewport; exports are 2400 × 1650 PNGs).

### Visual record

Third timestamped capture set — **v0.3.0**, 2026-12-21 09:53:53 UTC (details in [`visual-changelog/README.md`](visual-changelog/README.md)):

- `docs/visual-changelog/v0.3.0_20261221T095353Z_01-entry.png`
- `docs/visual-changelog/v0.3.0_20261221T095353Z_02-entry-preview.png`
- `docs/visual-changelog/v0.3.0_20261221T095353Z_03-import-photo.png`
- `docs/visual-changelog/v0.3.0_20261221T095353Z_04-workspace.png`
- `docs/visual-changelog/v0.3.0_20261221T095353Z_05-flat-resize.png`
- `docs/visual-changelog/v0.3.0_20261221T095353Z_06-zoom-pan.png`
- `docs/visual-changelog/v0.3.0_20261221T095353Z_07-compare.png`
- `docs/visual-changelog/v0.3.0_20261221T095353Z_08-share.png`
- `docs/visual-changelog/v0.3.0_20261221T095353Z_09-perspective.png`
- `docs/visual-changelog/v0.3.0_20261221T095353Z_10-export-sheet.png`
- `docs/visual-changelog/v0.3.0_20261221T095353Z_11-export-perspective.png`

### Known limitations

- **OCR accuracy is low on real plans** (8 distinct evaluated plans): 7/47 distances, 0/47 full bearings, 2/13 areas. Most plans produced few candidates; Tesseract often drops minutes/seconds from bearings, and unsupported area units or misread leading digits cause area misses. The reader remains a local candidate helper requiring owner assignment and editing.
- Comparison is flat-only and compares the current draft with one saved layout at a time; it is not an overlay or a multi-layout matrix, and deltas are shown in the current draft's display unit.
- Native file sharing depends on browser/OS support for PNG files; when unavailable the PNG is downloaded instead. Clipboard copy depends on browser permission, with the summary textarea kept selectable as fallback.
- Perspective remains an illustration, not to scale. No curved boundaries, PWA/offline install or print-friendly PDF yet.
- OCR engine assets add roughly 14 MB of locally served files in `public/ocr/` (generated at install, not committed); reads took roughly 10–68 s per file on the evaluation machine.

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
