# Scripts

Helper scripts for maintaining, packaging and documenting the DreamLand repository. Run PowerShell scripts from any working directory; each script resolves the repository root from its own location.

## `visual-changelog.mjs`

Captures the timestamped screenshots in [`../docs/visual-changelog/`](../docs/visual-changelog/README.md) by serving the production build and driving the real UI with Playwright.

```bash
npm run build
npm run visual:changelog -- v0.1.0
```

The argument is the version prefix used in every filename for that run. The script starts Vite preview on `127.0.0.1`, opens the app in a headless browser, clears `localStorage`, loads the synthetic five-sided demo, places items, demonstrates the boundary fit check and saves the exported PNG. It exits non-zero if the page reported errors.

Browsers: the script tries `PW_CHANNEL` when set, then Microsoft Edge, then Chrome, then Playwright's bundled Chromium. Set `PW_CHANNEL=msedge` or `PW_CHANNEL=chrome` to force one.

Requirements: Node.js 22+, dependencies installed (`npm install`), and an installed Edge or Chrome (or a Playwright browser).

## `archive-repository.ps1`

Creates a ZIP archive of repository files while honoring the current Git ignore rules. It asks Git to evaluate the repository's `.gitignore` files each time it runs, so later ignore-rule changes are reflected automatically. Git metadata (`.git/`) is never included.

By default, the archive is written next to the repository with a timestamped name, such as `DreamLand-20261219-143000.zip`. You can choose a different output path with `-OutputPath`.

### Examples

Run with the default archive location:

```powershell
.\scripts\archive-repository.ps1
```

Choose an archive path (relative paths are rooted at the repository):

```powershell
.\scripts\archive-repository.ps1 -OutputPath "dist\dreamland.zip"
```

Force specific repository-relative files or directories into the archive, even if Git ignores them:

```powershell
.\scripts\archive-repository.ps1 -AdditionalIncludePaths @("private/example.dat", "assets/local-demo")
```

Use `-AdditionalIncludePaths` to maintain an explicit list of exceptions when needed. Absolute paths and paths outside the repository are rejected. The output archive itself is excluded if it is created inside the repository.

### Requirements

- Windows PowerShell 5.1 or PowerShell 7+
- Git installed and available on `PATH`
