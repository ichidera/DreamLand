# Contributing to DreamLand

Thanks for helping landowners see their vision for their land. Contributions of all sizes are welcome — bug reports, UX fixes, new item kinds, docs and tests.

## Ground rules

1. **Be honest about precision.** Never hide a closure error, area mismatch or out-of-bound footprint. If a calculation is approximate (for example circles approximated as 64-gons), show or document the approximation.
2. **Keep the mandatory notice.** Every screen that shows a plot, and every exported image, must carry: *"For visualization only. Confirm boundaries with a licensed surveyor."* It lives in `src/domain/survey/disclaimer.ts`.
3. **Protect privacy.** Real survey plans carry names, seals, registration numbers and addresses. Never commit real plans, screenshots of real plans, extracted coordinates from real plans, or personal data. Demo plots must be original and synthetic (see `src/domain/survey/demo-surveys.ts`). Keep local reference material in a gitignored folder such as `survey-samples/`.
4. **Stay simple and visual-first.** A first-time landowner should not need a manual. Prefer clear visuals and sensible defaults over dense forms.
5. **No backend by default.** v0.1 is local-only: no accounts, analytics or network calls with user data. Discuss significant data-flow changes in an issue first.

## Development setup

Requirements: Node.js 22 or newer and npm.

```bash
npm install
npm run dev
```

Useful checks while working:

```bash
npm run typecheck   # strict TypeScript, no emit
npm test            # Vitest run
npm run build       # typecheck + production build
```

## Project map

- `src/domain/` — pure TypeScript, **no React or DOM imports**. Unit conversion, geometry, bearing parsing, traverse solving, draft evaluation and fit checks live here, with tests next to the code (`*.test.ts`).
- `src/features/` — UI features grouped by concern: `survey-entry`, `plot-view`, `workspace`, `export`, `layouts`.
- `src/ui/` — small shared UI primitives.
- `src/app/` — app shell, state and autosave wiring.
- `src/styles/` — design tokens and base styles.
- `docs/` — background, changelog, visual changelog.
- `scripts/` — helper scripts. New scripts belong here and should be described in `scripts/README.md`.

When adding maths or rules, put them in `src/domain/` with tests and keep components thin. When adding a UI string, follow the plain, calm voice already used across the screens (short sentences, no hype, no false certainty).

## Tests

- Domain logic is tested with Vitest (node environment, no browser needed).
- Run `npm test` before opening a pull request.
- Add a test when you add or change a calculation, parser, conversion or fit rule.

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

  The script (`scripts/visual-changelog.mjs`) serves the production build, drives the real UI in a headless browser and writes images named `<version>_<UTC timestamp>_<NN-label>.png` into `docs/visual-changelog/`. Use `PW_CHANNEL=msedge` or `PW_CHANNEL=chrome` if auto-detection picks the wrong browser.
- Use the version as the argument; `dev_*` or `test_*` captures are local experiments only and must not be committed.
- Add the new files to the index table in `docs/visual-changelog/README.md` and to `docs/CHANGELOG.md`.
- If the UI changed, update the capture script so the screenshots show the new reality, and describe each image in the index.

### Commit checklist

- [ ] `npm run typecheck`, `npm test` and `npm run build` pass.
- [ ] `docs/CHANGELOG.md` updated (with the new capture filenames when UI changed).
- [ ] New timestamped captures added and indexed under `docs/visual-changelog/README.md` when the UI changed.
- [ ] No real survey plans, names, seals, addresses, secrets, local paths or machine-specific config in the diff.
- [ ] `git status` shows only intended files — `survey-samples/`, `node_modules/`, `dist/`, caches and any agent/editor-local files stay ignored.

## Pull requests

- Keep pull requests focused on one concern. Small, clear changes review faster.
- Use the pull request template; describe **what changed and why**, and list how you verified it.
- For visual changes, include the new timestamped capture filenames.
- By contributing, you agree your contributions are licensed under the repository's [Apache License 2.0](LICENSE).

## Reporting security or privacy issues

If you find a way private data could leak (for example a capture that surfaces real plan details, or a stray committed sample), please report it privately to the maintainers rather than opening a public issue with the sensitive material attached.
