# Contributing to DreamLand

Thanks for helping landowners see their vision for their land. Contributions of all sizes are welcome — bug reports, UX fixes, new item kinds, docs and tests.

## Ground rules

1. **Be honest about precision.** Never hide a closure error, area mismatch or out-of-bound footprint. If a calculation is approximate (for example circles approximated as 64-gons, or a quadrilateral estimated from sides and area), show or document the approximation. The 3D view is a perspective illustration only; it must never imply scale or feed fit calculations.
2. **Keep the mandatory notice.** Every screen that shows a plot, every import/workspace dialog that previews one, and every exported image must carry: *"For visualization only. Confirm boundaries with a licensed surveyor."* It lives in `src/domain/survey/disclaimer.ts`.
3. **Protect privacy.** Real survey plans carry names, seals, registration numbers and addresses. Never commit real plans, screenshots of real plans, extracted coordinates from real plans, or personal data. Demo plots and the sample import plan must be original and synthetic (see `src/domain/survey/demo-surveys.ts` and `public/sample-plans/`). Keep local reference material in a gitignored folder such as `survey-samples/`.
4. **Keep the photo reader local and honest.** OCR assets are copied from installed npm packages into gitignored `public/ocr/` at `postinstall`; never add a CDN or runtime download, never upload a photo, and never auto-place an OCR reading. Candidates are suggestions the owner explicitly assigns and can edit. Unreadable values stay blank and are flagged. The optional corrections log must remain off by default and local-only.
5. **Stay simple and visual-first.** A first-time landowner should not need a manual. Prefer clear visuals and sensible defaults over dense forms.
6. **No backend by default.** v0.2 is local-only: no accounts, analytics or network calls with user data. Discuss significant data-flow changes in an issue first.

## Development setup

Requirements: Node.js 22 or newer and npm.

```bash
npm install
npm run dev
```

`npm install` runs `scripts/vendor-ocr-assets.mjs`, which copies the OCR worker, LSTM WebAssembly files and English model into `public/ocr/` (gitignored). Re-run `npm run postinstall` if that folder is missing.

Useful checks while working:

```bash
npm run typecheck   # strict TypeScript, no emit
npm test            # Vitest run
npm run build       # typecheck + production build
```

## Project map

- `index.html` — static, crawlable home page at `/` (no JavaScript, no external requests). Its Open Graph, canonical and JSON-LD URLs use the `__SITE_URL__` token replaced at build time from `VITE_SITE_URL` (default `https://ichidera.github.io/DreamLand/`).
- `app/index.html` — Vite entry for the planner at `/app/`, with matching metadata; `404.html` is the helpful not-found page served with a real `404` status.
- `src/home/` — home-page and not-found styles, using the shared design tokens.
- `src/domain/` — pure TypeScript, **no React or DOM imports**. Unit conversion, geometry, bearing parsing, traverse solving, draft evaluation, photo-reading candidates/import contracts, fit checks and resize geometry live here, with tests next to the code (`*.test.ts`).
- `src/features/` — UI features grouped by concern: `survey-entry`, `import` (experimental owner-selected crop reader with whole-page fallback, zoomable photo stage, tap-to-assign, optional corrections log), `plot-view` (including `projection/` for the 3D perspective illustration), `workspace`, `export`, `layouts`.
- `src/ui/` — small shared UI primitives.
- `src/app/` — app shell, state and autosave wiring.
- `src/styles/` — design tokens and base styles.
- `public/` — static assets. `sample-plans/` holds the synthetic sample; `screenshots/workspace-preview.jpg`, `og-image.png`, `apple-touch-icon.png` and `icons/` are generated from a synthetic demo with `npm run site:assets`; `site.webmanifest`, `robots.txt` and `sitemap.xml` are committed; `ocr/` is generated at install and ignored.
- `docs/` — background, changelog, visual changelog.
- `scripts/` — helper scripts. New scripts belong here and should be described in `scripts/README.md`.

When adding maths or rules, put them in `src/domain/` with tests and keep components thin. When adding a UI string, follow the plain, calm voice already used across the screens (short sentences, no hype, no false certainty).

## Tests

- Domain logic is tested with Vitest (node environment, no browser needed).
- Run `npm test` before opening a pull request.
- Add a test when you add or change a calculation, parser, conversion, fit rule, reading candidate rule or resize rule.
- Local OCR/import changes should be checked in a real browser against the synthetic sample plan, including owner-drawn/tapped crops, the explicit whole-page fallback, tap-to-assign, corrections export/delete and apply-to-entry flags. Do not use a real plan for manual checks.

## Changelog and visual changelog discipline

Every milestone or user-visible change is recorded twice. Both updates belong in the same commit as the change.

### 1. Text changelog — `docs/CHANGELOG.md`

- Follow [Keep a Changelog](https://keepachangelog.com/en/1.1.0/) and [Semantic Versioning](https://semver.org/).
- While working, add entries under `## [Unreleased]` using the right heading: `Added`, `Changed`, `Fixed`, `Removed` (and `Visual record` for captures).
- When releasing, rename `[Unreleased]` to `[x.y.z] - YYYY-MM-DD`, bump `version` in `package.json` and `package-lock.json`, and list the new capture filenames under `Visual record`.

### 2. Visual changelog — `docs/visual-changelog/`

- Every release or UI-changing commit gets a new **timestamped** capture set. Existing sets are history: never overwrite or delete them.
- Capture:

  ```bash
  npm run build
  npm run visual:changelog -- vX.Y.Z
  ```

  The script (`scripts/visual-changelog.mjs`) serves the production build, drives the real UI in a headless browser and writes images named `<version>_<UTC timestamp>_<NN-label>.png` into `docs/visual-changelog/`. It draws three owner crop boxes on the synthetic sample plan and waits for the local crop reads (the first box starts the engine; the worker stays warm for the next boxes). Use `PW_CHANNEL=msedge` or `PW_CHANNEL=chrome` if auto-detection picks the wrong browser. Make sure `public/ocr/` exists (`npm install` creates it).
- Use the version as the argument; `dev_*` or `test_*` captures are local experiments only and must not be committed.
- Add the new files to the index table in `docs/visual-changelog/README.md` and to `docs/CHANGELOG.md`.
- If the UI changed, update the capture script so the screenshots show the new reality, and describe each image in the index.

### Commit checklist

- [ ] `npm run typecheck`, `npm test` and `npm run build` pass.
- [ ] `docs/CHANGELOG.md` updated (with the new capture filenames when UI changed).
- [ ] New timestamped captures added and indexed under `docs/visual-changelog/README.md` when the UI changed.
- [ ] No real survey plans, names, seals, addresses, secrets, local paths or machine-specific config in the diff; `public/ocr/` stays ignored.
- [ ] No new external/CDN runtime requests; photos never leave the browser.
- [ ] `git status` shows only intended files — `survey-samples/`, `node_modules/`, `dist/`, `public/ocr/`, caches and any agent/editor-local files stay ignored.

## Pull requests

- Keep pull requests focused on one concern. Small, clear changes review faster.
- Use the pull request template; describe **what changed and why**, and list how you verified it.
- For visual changes, include the new timestamped capture filenames.
- By contributing, you agree your contributions are licensed under the project's [Apache License 2.0](LICENSE).

## Reporting security or privacy issues

If you find a way private data could leak (for example a capture that surfaces real plan details, a stray committed sample, or a runtime request that carries image data), please report it privately to the maintainers rather than opening a public issue with the sensitive material attached.
