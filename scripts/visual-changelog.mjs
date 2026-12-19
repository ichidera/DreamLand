#!/usr/bin/env node
/**
 * Visual changelog capture.
 *
 * Builds nothing itself — run `npm run build` first — then serves the production
 * bundle, drives the real UI in a headless browser and writes timestamped
 * screenshots to docs/visual-changelog/.
 *
 * Usage:
 *   npm run visual:changelog -- v0.1.0
 *   PW_CHANNEL=chrome npm run visual:changelog -- v0.1.0   (optional browser override)
 */
import { mkdir } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { preview } from 'vite';
import { chromium } from 'playwright';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const OUT_DIR = path.join(ROOT, 'docs', 'visual-changelog');
const VIEWPORT = { width: 1440, height: 960 };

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
    const pageErrors = [];
    page.on('pageerror', (error) => pageErrors.push(error.message));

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

    const hasDemos = (await page.locator('[data-testid^="demo-"]').count()) > 0;
    if (hasDemos) {
      // 02 — A demo plot typed in, previewed to scale.
      await page.getByTestId('demo-five-sided-m').click();
      await page.getByTestId('preview-area').waitFor();
      await shot(2, 'entry-preview', { fullPage: true });

      // 03 — Workspace: compose a small vision.
      await page.getByTestId('open-workspace').click();
      await page.getByTestId('palette-building').waitFor();

      const placeRect = async ({ kind, testId, label, width, depth, east, north, rotation }) => {
        await page.getByTestId(`palette-${kind}`).click();
        await page.getByTestId('inspector').waitFor();
        await setField(page, 'inspector-label', label);
        await setField(page, 'inspector-width', width);
        await setField(page, 'inspector-depth', depth);
        await setField(page, 'inspector-x', east);
        await setField(page, 'inspector-y', north);
        if (rotation !== undefined) await setField(page, 'inspector-rotation', rotation);
        await page.getByTestId(testId).waitFor();
      };

      // Positions are chosen so every item sits comfortably inside the five-sided
      // demo plot with clear gaps between them.
      await placeRect({ kind: 'building', testId: 'inspector-width', label: 'Home', width: 14, depth: 10, east: 14, north: -16 });
      await placeRect({ kind: 'road', testId: 'inspector-width', label: 'Drive', width: 24, depth: 3.5, east: 20, north: -32.5, rotation: 0 });
      await placeRect({ kind: 'crop', testId: 'inspector-width', label: 'Crop plot', width: 9, depth: 9, east: 30, north: -23, rotation: 8 });

      // Two trees: click palette, then edit via the inspector (circle fields).
      await page.getByTestId('palette-tree').click();
      await page.getByTestId('inspector-diameter').waitFor();
      await setField(page, 'inspector-label', 'Tree');
      await setField(page, 'inspector-x', 4);
      await setField(page, 'inspector-y', -22);
      await page.getByTestId('palette-tree').click();
      await setField(page, 'inspector-label', 'Tree 2');
      await setField(page, 'inspector-x', 31);
      await setField(page, 'inspector-y', -12);

      // Deselect so the plot reads cleanly.
      await page.locator('.canvas-stage svg').click({ position: { x: 14, y: 14 } });
      await page.waitForTimeout(150);
      await shot(3, 'workspace');

      // 04 — Honest fit check: drag Home so it crosses the boundary and clips a tree.
      await page.locator('.fit-row', { hasText: 'Home' }).click();
      await setField(page, 'inspector-x', 35);
      await setField(page, 'inspector-y', -6);
      await page.waitForTimeout(150);
      await shot(4, 'boundary-check', { fullPage: true });

      // Restore, then 05 — export the shareable image sheet.
      await setField(page, 'inspector-x', 14);
      await setField(page, 'inspector-y', -16);
      const downloadPromise = page.waitForEvent('download', { timeout: 15000 });
      await page.getByTestId('download-image').click();
      const download = await downloadPromise;
      const exportName = fileName(5, 'export-sheet');
      await download.saveAs(path.join(OUT_DIR, exportName));
      written.push(exportName);
      console.log(`exported  ${exportName}  (suggested: ${download.suggestedFilename()})`);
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
