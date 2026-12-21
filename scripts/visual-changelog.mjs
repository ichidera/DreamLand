#!/usr/bin/env node
/**
 * Visual changelog capture.
 *
 * Builds nothing itself — run `npm run build` first — then serves the production
 * bundle, drives the real UI in a headless browser and writes timestamped
 * screenshots to docs/visual-changelog/.
 *
 * The capture covers entry, the local photo reader (using the synthetic sample
 * plan), the flat workspace, resize handles, workspace zoom/pan, side-by-side
 * saved-layout comparison, local sharing, the 2.5D illustration view and both
 * export styles.
 *
 * Usage:
 *   npm run visual:changelog -- v0.3.0
 *   PW_CHANNEL=chrome npm run visual:changelog -- v0.3.0   (optional browser override)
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

async function captureImport(page) {
  await page.getByTestId('open-import').click();
  await page.getByTestId('import-sample').waitFor();
  console.log('photo import: running the local reader on the synthetic sample…');
  await page.getByTestId('import-sample').click();
  try {
    await page.waitForSelector('[data-testid^="candidate-chip-"]', { timeout: OCR_TIMEOUT_MS });
  } catch (error) {
    const trouble = await page.getByTestId('import-trouble').textContent().catch(() => '');
    throw new Error(`The sample photo did not produce candidate chips in time. ${trouble}`.trim(), {
      cause: error,
    });
  }

  // Tap-to-assign every side plus the stated area, alternating chip-first and target-first.
  const chips = await page.locator('[data-testid^="candidate-chip-"]').evaluateAll((elements) =>
    elements.map((element) => ({
      testId: element.getAttribute('data-testid'),
      text: element.querySelector('span')?.textContent?.trim() ?? '',
    })),
  );
  const chipFor = async (text) => {
    const found = chips.find((chip) => chip.text === text);
    if (!found) throw new Error(`Sample plan reading did not include "${text}"`);
    return page.getByTestId(found.testId);
  };

  await page.getByTestId('add-side').click();
  const readings = [
    ['80°32\'16"', 'target-bearing-0', 'chip'],
    ['36.50', 'target-distance-0', 'target'],
    ['171°28\'09"', 'target-bearing-1', 'chip'],
    ['40.45', 'target-distance-1', 'target'],
    ['248°33\'08"', 'target-bearing-2', 'chip'],
    ['30.08', 'target-distance-2', 'target'],
    ['316°16\'23"', 'target-bearing-3', 'target'],
    ['31.83', 'target-distance-3', 'chip'],
    ['19°58\'59"', 'target-bearing-4', 'target'],
    ['23.41', 'target-distance-4', 'target'],
    ['1779.04', 'target-area', 'chip'],
  ];
  for (const [text, targetId, order] of readings) {
    const chip = await chipFor(text);
    if (order === 'chip') {
      await chip.click();
      await page.getByTestId(targetId).click();
    } else {
      await page.getByTestId(targetId).click();
      await chip.click();
    }
  }
  await page.getByTestId('import-plot-name').fill('Synthetic sample plot');
  await page.waitForTimeout(200);
}

async function main() {
  await mkdir(OUT_DIR, { recursive: true });
  const server = await preview({
    root: ROOT,
    logLevel: 'error',
    preview: { host: '127.0.0.1', port: 4173, strictPort: false },
  });
  const url = server.resolvedUrls?.local?.[0] ?? 'http://127.0.0.1:4173/';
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
      if (message.type() === 'error') pageErrors.push(`console: ${message.text()}`);
    });

    const shot = async (index, label, options = {}) => {
      const name = fileName(index, label);
      const target = path.join(OUT_DIR, name);
      await page.screenshot({ path: target, ...options });
      written.push(name);
      console.log(`captured  ${name}`);
    };

    // Start from a clean device.
    await page.goto(url, { waitUntil: 'networkidle' });
    await page.evaluate(() => localStorage.clear());
    await page.reload({ waitUntil: 'networkidle' });

    // 01 — Landing / entry screen.
    await page.getByTestId('open-workspace').waitFor();
    await shot(1, 'entry', { fullPage: true });

    // 02 — A demo plot typed in, previewed to scale.
    await page.getByTestId('demo-five-sided-m').click();
    await page.getByTestId('preview-area').waitFor();
    await shot(2, 'entry-preview', { fullPage: true });

    // 03 — Local photo reader with the synthetic sample, read and assigned.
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

    // 10 — Flat export (downloaded before the perspective capture, keeping the
    // numbered story in view order).
    const flatDownloadPromise = page.waitForEvent('download', { timeout: 15_000 });
    await page.getByTestId('download-image').click();
    const flatDownload = await flatDownloadPromise;
    const flatExportName = fileName(10, 'export-sheet');
    await flatDownload.saveAs(path.join(OUT_DIR, flatExportName));
    written.push(flatExportName);
    console.log(`exported  ${flatExportName}  (suggested: ${flatDownload.suggestedFilename()})`);

    // 09 — Perspective illustration view (not to scale).
    await page.getByRole('button', { name: 'Perspective' }).click();
    await page.waitForTimeout(300);
    await shot(9, 'perspective', { fullPage: true });

    // 11 — Perspective export, with the illustration note baked in.
    const perspectiveDownloadPromise = page.waitForEvent('download', { timeout: 15_000 });
    await page.getByTestId('download-image').click();
    const perspectiveDownload = await perspectiveDownloadPromise;
    const perspectiveExportName = fileName(11, 'export-perspective');
    await perspectiveDownload.saveAs(path.join(OUT_DIR, perspectiveExportName));
    written.push(perspectiveExportName);
    console.log(
      `exported  ${perspectiveExportName}  (suggested: ${perspectiveDownload.suggestedFilename()})`,
    );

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
