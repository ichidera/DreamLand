#!/usr/bin/env node
/**
 * Visual changelog capture.
 *
 * Builds nothing itself — run `npm run build` first — then serves the production
 * bundle, drives the real UI in a headless browser and writes timestamped
 * screenshots to docs/visual-changelog/.
 *
 * The capture covers the static home page, then the planner at /app/: entry,
 * owner-selected crop reading on the synthetic sample plan beside the
 * assignment table, the flat workspace, resize handles, workspace zoom/pan,
 * side-by-side saved-layout comparison, local sharing, the 3D illustration
 * view with a styled gable house and both export styles, then the static
 * Privacy Policy and Terms of Use pages and the optional, off-by-default
 * Data contribution consent screen.
 *
 * Usage:
 *   npm run visual:changelog -- v0.6.0
 *   PW_CHANNEL=chrome npm run visual:changelog -- v0.6.0   (optional browser override)
 */
import { mkdir } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { preview } from 'vite';
import { chromium } from 'playwright';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const OUT_DIR = path.join(ROOT, 'docs', 'visual-changelog');
const VIEWPORT = { width: 1440, height: 960 };
const OCR_TIMEOUT_MS = 180_000;

const version = (process.argv[2] ?? 'dev').replace(/[^a-zA-Z0-9._-]/g, '') || 'dev';
const stamp = new Date().toISOString().replace(/[-:]/g, '').replace(/\.\d+Z$/, 'Z');

function fileName(index, label) {
  return `${version}_${stamp}_${String(index).padStart(2, '0')}-${label}.png`;
}

async function launchBrowser() {
  const candidates = [];
  if (process.env.PW_CHANNEL) candidates.push({ channel: process.env.PW_CHANNEL });
  candidates.push({ channel: 'msedge' }, { channel: 'chrome' }, {});
  const errors = [];
  for (const options of candidates) {
    try {
      return await chromium.launch(options);
    } catch (error) {
      errors.push(`${JSON.stringify(options)}: ${String(error.message).split('\n')[0]}`);
    }
  }
  throw new Error(`Could not launch a browser:\n${errors.join('\n')}`);
}

async function setField(page, testId, value) {
  const input = page.getByTestId(testId);
  await input.click();
  await input.fill(String(value));
  await input.blur();
}

async function deselect(page) {
  const box = await page.getByTestId('plot-canvas').boundingBox();
  if (!box) throw new Error('The workspace canvas was not found.');
  await page.mouse.click(box.x + box.width - 36, box.y + box.height - 36);
}

async function saveLayout(page, name) {
  await page.getByTestId('layout-name').fill(name);
  await page.getByTestId('save-layout').click();
  await page.getByText(`Saved “${name}” on this device.`).waitFor();
}

// Owner-drawn boxes around three values in the synthetic sample plan, in image
// fractions. Each box contains only one label so the crop reader reads it alone.
const SAMPLE_CROPS = [
  { label: 'bearing', text: "80°32'16\"", targetId: 'target-bearing-0', box: [0.143, 0.412, 0.27, 0.462] },
  { label: 'distance', text: '36.50', targetId: 'target-distance-0', box: [0.283, 0.412, 0.39, 0.462] },
  { label: 'area', text: '1779.04', targetId: 'target-area', box: [0.048, 0.25, 0.225, 0.3] },
];

async function drawImportCrop(page, [x0, y0, x1, y1]) {
  const photo = await page.getByTestId('import-photo').boundingBox();
  if (!photo) throw new Error('The sample plan image was not laid out for crop drawing.');
  const startX = photo.x + photo.width * x0;
  const startY = photo.y + photo.height * y0;
  await page.mouse.move(startX, startY);
  await page.mouse.down();
  await page.mouse.move(photo.x + photo.width * x1, photo.y + photo.height * y1, { steps: 8 });
  await page.mouse.up();
}

async function captureImport(page) {
  await page.getByTestId('open-import').click();
  await page.getByTestId('import-sample').waitFor();
  console.log('photo import: loading the synthetic sample and drawing three crop boxes…');
  await page.getByTestId('import-sample').click();
  await page.getByTestId('import-photo').waitFor();
  await page.waitForFunction(() => {
    const image = document.querySelector('[data-testid="import-photo"]');
    return image instanceof HTMLImageElement && image.complete && image.naturalWidth > 0;
  });

  for (let index = 0; index < SAMPLE_CROPS.length; index += 1) {
    const crop = SAMPLE_CROPS[index];
    await drawImportCrop(page, crop.box);
    try {
      await page.waitForFunction(
        (expected) => document.querySelectorAll('[data-testid^="candidate-chip-"]').length >= expected,
        index + 1,
        { timeout: OCR_TIMEOUT_MS },
      );
      await page.locator('.import-scan').waitFor({ state: 'detached', timeout: OCR_TIMEOUT_MS });
    } catch (error) {
      const errorText = await page
        .locator('[data-testid="import-read-error"], [data-testid="import-info"], [data-testid="import-footer-hint"]')
        .allTextContents()
        .catch(() => []);
      throw new Error(
        `The sample ${crop.label} crop did not produce a reading. ${errorText.join(' ')}`.trim(),
        { cause: error },
      );
    }
  }

  const chips = await page.locator('[data-testid^="candidate-chip-"]').evaluateAll((elements) =>
    elements.map((element) => ({
      testId: element.getAttribute('data-testid'),
      text: element.querySelector('span')?.textContent?.trim() ?? '',
    })),
  );
  for (const crop of SAMPLE_CROPS) {
    const found = chips.find((chip) => chip.text === crop.text);
    if (!found) {
      const seen = chips.map((chip) => chip.text).join(', ');
      throw new Error(`Sample ${crop.label} crop did not read "${crop.text}"; got: ${seen}`);
    }
    const chip = page.getByTestId(found.testId);
    await chip.click();
    await page.getByTestId(crop.targetId).click();
  }
  await page.getByTestId('import-plot-name').fill('Synthetic sample plot');

  // Sit the zoom over the table so all three drawn crop boxes stay in view.
  const photoBox = await page.getByTestId('import-photo').boundingBox();
  if (!photoBox) throw new Error('The sample plan image was not laid out for the zoom capture.');
  await page.mouse.move(photoBox.x + photoBox.width * 0.16, photoBox.y + photoBox.height * 0.44);
  await page.mouse.wheel(0, -220);
  await page.waitForFunction(
    () => document.querySelector('[data-testid="import-zoom-level"]')?.textContent?.trim() !== '100%',
  );
  await page.waitForTimeout(300);
}

async function styleHome(page) {
  await page.getByTestId('inspector-roof-gable').click();
  await page.getByTestId('inspector-wall-sage').click();
  await page.getByTestId('inspector-roof-color-slate').click();
  await page.getByTestId('inspector-windows').check();
}

async function main() {
  await mkdir(OUT_DIR, { recursive: true });
  const server = await preview({
    root: ROOT,
    logLevel: 'error',
    preview: { host: '127.0.0.1', port: 4173, strictPort: false },
  });
  const url = server.resolvedUrls?.local?.[0] ?? 'http://127.0.0.1:4173/';
  const appUrl = new URL('app/', url).href;
  const browser = await launchBrowser();
  const written = [];

  try {
    const context = await browser.newContext({
      viewport: VIEWPORT,
      deviceScaleFactor: 1,
      acceptDownloads: true,
      reducedMotion: 'reduce',
    });
    const page = await context.newPage();
    page.setDefaultTimeout(15_000);
    const pageErrors = [];
    page.on('pageerror', (error) => pageErrors.push(error.message));
    page.on('console', (message) => {
      if (message.type() !== 'error') return;
      const text = message.text();
      // Tesseract's WASM core reports non-fatal model diagnostics through
      // console.error even when the local read succeeds.
      if (/^Detected \d+ diacritics$/.test(text.trim())) return;
      pageErrors.push(`console: ${text}`);
    });

    const shot = async (index, label, options = {}) => {
      const name = fileName(index, label);
      const target = path.join(OUT_DIR, name);
      // Full-page captures should not stitch fixed elements at an old scroll position.
      if (options.fullPage) await page.evaluate(() => window.scrollTo(0, 0));
      await page.screenshot({ path: target, ...options });
      written.push(name);
      console.log(`captured  ${name}`);
    };

    // 00 — Static home page before the planner.
    await page.goto(url, { waitUntil: 'networkidle' });
    await page.locator('h1').waitFor();
    await shot(0, 'home', { fullPage: true });

    // Start the planner from a clean device.
    await page.goto(appUrl, { waitUntil: 'networkidle' });
    await page.evaluate(() => localStorage.clear());
    await page.reload({ waitUntil: 'networkidle' });

    // 01 — Planner entry screen.
    await page.getByTestId('open-workspace').waitFor();
    await shot(1, 'entry', { fullPage: true });

    // 02 — A demo plot typed in, previewed to scale.
    await page.getByTestId('demo-five-sided-m').click();
    await page.getByTestId('preview-area').waitFor();
    await shot(2, 'entry-preview', { fullPage: true });

    // 03 — Local photo import: owner-drawn crop reading on the synthetic sample, assigned beside the plan.
    await captureImport(page);
    await shot(3, 'import-photo');
    await page.getByTestId('import-close').click();
    await page.getByTestId('preview-area').waitFor();

    // 04 — Workspace: compose a vision using every catalog kind.
    await page.getByTestId('open-workspace').click();
    await page.getByTestId('palette-building').waitFor();

    const placeRect = async ({ kind, label, width, depth, east, north, rotation, height }) => {
      await page.getByTestId(`palette-${kind}`).click();
      await page.getByTestId('inspector-width').waitFor();
      await setField(page, 'inspector-label', label);
      await setField(page, 'inspector-width', width);
      await setField(page, 'inspector-depth', depth);
      await setField(page, 'inspector-x', east);
      await setField(page, 'inspector-y', north);
      if (rotation !== undefined) await setField(page, 'inspector-rotation', rotation);
      if (height !== undefined) await setField(page, 'inspector-height', height);
    };

    const placeCircle = async ({ kind, label, diameter, east, north, height }) => {
      await page.getByTestId(`palette-${kind}`).click();
      await page.getByTestId('inspector-diameter').waitFor();
      await setField(page, 'inspector-label', label);
      await setField(page, 'inspector-diameter', diameter);
      await setField(page, 'inspector-x', east);
      await setField(page, 'inspector-y', north);
      if (height !== undefined) await setField(page, 'inspector-height', height);
    };

    const placeFence = async ({ label, length, east, north, rotation }) => {
      await page.getByTestId('palette-fence').click();
      await page.getByTestId('inspector-length').waitFor();
      await setField(page, 'inspector-label', label);
      await setField(page, 'inspector-length', length);
      await setField(page, 'inspector-x', east);
      await setField(page, 'inspector-y', north);
      if (rotation !== undefined) await setField(page, 'inspector-rotation', rotation);
    };

    // Positions are chosen so every item sits comfortably inside the five-sided
    // demo plot with clear gaps between them.
    await placeRect({ kind: 'building', label: 'Home', width: 13, depth: 9, east: 23, north: -14, height: 4.2 });
    await styleHome(page);
    await placeRect({ kind: 'road', label: 'Drive', width: 18, depth: 3.5, east: 23, north: -34, rotation: 0 });
    await placeRect({ kind: 'lawn', label: 'Lawn', width: 15, depth: 12, east: 8, north: -18 });
    // First saved option has only Home, Drive and Lawn so comparing it with the
    // finished layout shows clear coverage and land-use deltas.
    await saveLayout(page, 'Option A');
    await placeRect({ kind: 'path', label: 'Path', width: 10, depth: 1.2, east: 27, north: -23 });
    await placeRect({ kind: 'pool', label: 'Pool', width: 8, depth: 4, east: 34, north: -27 });
    await placeRect({ kind: 'crop', label: 'Crop plot', width: 8, depth: 7, east: 8, north: -29.5 });
    await placeCircle({ kind: 'tree', label: 'Tree', diameter: 4, east: 34, north: -12, height: 6.5 });
    await placeCircle({ kind: 'plant', label: 'Plant', diameter: 0.8, east: 20, north: -22, height: 0.9 });
    await placeFence({ label: 'Garden fence', length: 10, east: 21, north: -27.5, rotation: 0 });
    await saveLayout(page, 'Option B');

    // Deselect so the flat overview reads cleanly.
    await deselect(page);
    await page.waitForTimeout(150);
    await shot(4, 'workspace', { fullPage: true });

    // 05 — Flat precise mode: select Home, turn it slightly and show resize handles.
    await page.locator('.fit-row', { hasText: 'Home' }).click();
    await page.evaluate(() => window.scrollTo(0, 0));
    await setField(page, 'inspector-rotation', 12);
    await page.waitForTimeout(150);
    await shot(5, 'flat-resize', { fullPage: true });

    // 06 — Workspace zoom and pan: zoom in twice, then drag empty canvas to pan.
    await deselect(page);
    await page.getByTestId('zoom-in').click();
    await page.getByTestId('zoom-in').click();
    const canvasBox = await page.getByTestId('plot-canvas').boundingBox();
    if (!canvasBox) throw new Error('The workspace canvas was not found for the zoom/pan capture.');
    const panStartX = canvasBox.x + canvasBox.width - 90;
    const panStartY = canvasBox.y + canvasBox.height - 90;
    await page.mouse.move(panStartX, panStartY);
    await page.mouse.down();
    await page.mouse.move(panStartX - 52, panStartY - 42, { steps: 5 });
    await page.mouse.up();
    await page.waitForTimeout(150);
    await shot(6, 'zoom-pan', { fullPage: true });
    await page.getByTestId('zoom-reset').click();
    await page.waitForTimeout(100);

    // 07 — Side-by-side comparison of the finished current layout and Option A.
    const optionARow = page.locator('.layout-row', { hasText: 'Option A' });
    await optionARow.getByRole('button', { name: /Compare Option A/ }).click();
    await page.getByTestId('compare-dialog').waitFor();
    await page.getByTestId('compare-deltas').waitFor();
    await page.waitForTimeout(200);
    await shot(7, 'compare');
    await page.getByTestId('compare-close').click();
    await page.waitForTimeout(100);

    // 08 — Local share dialog with the PNG preview and privacy-safe summary.
    await page.getByTestId('share-layout').click();
    await page.getByTestId('share-preview-image').waitFor({ timeout: 30_000 });
    await page.waitForFunction(() => {
      const image = document.querySelector('[data-testid="share-preview-image"]');
      return image instanceof HTMLImageElement && image.complete && image.naturalWidth > 0;
    });
    await page.waitForTimeout(150);
    await shot(8, 'share');
    await page.getByTestId('share-close').click();
    await page.waitForTimeout(100);

    // 10 — Flat export (downloaded before the 3D capture, keeping the
    // numbered story in view order).
    const flatDownloadPromise = page.waitForEvent('download', { timeout: 15_000 });
    await page.getByTestId('download-image').click();
    const flatDownload = await flatDownloadPromise;
    const flatExportName = fileName(10, 'export-sheet');
    await flatDownload.saveAs(path.join(OUT_DIR, flatExportName));
    written.push(flatExportName);
    console.log(`exported  ${flatExportName}  (suggested: ${flatDownload.suggestedFilename()})`);

    // 09 — 3D perspective illustration view (not to scale).
    await page.getByRole('button', { name: '3D', exact: true }).click();
    await page.waitForTimeout(300);
    await shot(9, '3d', { fullPage: true });

    // 11 — 3D export, with the illustration note baked in.
    const view3dDownloadPromise = page.waitForEvent('download', { timeout: 15_000 });
    await page.getByTestId('download-image').click();
    const view3dDownload = await view3dDownloadPromise;
    const view3dExportName = fileName(11, 'export-3d');
    await view3dDownload.saveAs(path.join(OUT_DIR, view3dExportName));
    written.push(view3dExportName);
    console.log(
      `exported  ${view3dExportName}  (suggested: ${view3dDownload.suggestedFilename()})`,
    );

    // 12–14 — Static legal pages and the optional contribution consent screen
    // in its default, off-by-default state (fresh localStorage).
    await page.evaluate(() => localStorage.clear());
    const legalPages = [
      [12, 'privacy-policy', 'legal/privacy/'],
      [13, 'terms-of-use', 'legal/terms/'],
      [14, 'contribution-consent', 'legal/contribution/'],
    ];
    for (const [index, label, relativePath] of legalPages) {
      await page.goto(new URL(relativePath, url).href, { waitUntil: 'networkidle' });
      await page.locator('h1').waitFor();
      if (relativePath === 'legal/contribution/') {
        await page.getByTestId('contribution-summary').waitFor();
      }
      await shot(index, label, { fullPage: true });
    }

    if (pageErrors.length > 0) {
      console.error('Page errors during capture:');
      for (const message of pageErrors) console.error(`  - ${message}`);
      process.exitCode = 1;
    }
  } finally {
    await browser.close();
    await new Promise((resolve) => server.httpServer.close(resolve));
  }

  console.log('\nVisual changelog files:');
  for (const name of written) console.log(`  docs/visual-changelog/${name}`);
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
