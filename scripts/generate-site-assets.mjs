#!/usr/bin/env node
/**
 * Generates the static site assets that are committed to public/:
 *   public/apple-touch-icon.png
 *   public/icons/icon-192.png
 *   public/icons/icon-512.png
 *   public/screenshots/workspace-preview.jpg
 *   public/og-image.png
 *
 * Run `npm run build` first so the workspace screenshot can be captured from
 * the production build. Uses the locally installed Playwright browser.
 */
import { mkdir, readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';
import { preview } from 'vite';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const PUBLIC_DIR = path.join(ROOT, 'public');
const ICON_DIR = path.join(PUBLIC_DIR, 'icons');
const SCREENSHOT_DIR = path.join(PUBLIC_DIR, 'screenshots');
const SCREENSHOT_PATH = path.join(SCREENSHOT_DIR, 'workspace-preview.jpg');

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

function iconMarkup(size) {
  return `<!doctype html>
<html>
  <head>
    <style>
      html, body { margin: 0; width: ${size}px; height: ${size}px; overflow: hidden; background: #1f5b45; }
      svg { display: block; width: 100%; height: 100%; }
    </style>
  </head>
  <body>
    <svg viewBox="0 0 64 64" aria-hidden="true">
      <rect width="64" height="64" fill="#1f5b45" />
      <path d="M14 44 L24 20 L40 16 L50 34 L36 48 Z" fill="none" stroke="#f4f1e8" stroke-width="3.5" stroke-linejoin="round" />
      <circle cx="24" cy="20" r="3.4" fill="#e8b86d" />
      <circle cx="40" cy="16" r="3.4" fill="#e8b86d" />
      <circle cx="50" cy="34" r="3.4" fill="#e8b86d" />
      <circle cx="36" cy="48" r="3.4" fill="#e8b86d" />
      <circle cx="14" cy="44" r="3.4" fill="#e8b86d" />
    </svg>
  </body>
</html>`;
}

async function generateIcons(browser) {
  await mkdir(ICON_DIR, { recursive: true });
  const targets = [
    { size: 180, file: path.join(PUBLIC_DIR, 'apple-touch-icon.png') },
    { size: 192, file: path.join(ICON_DIR, 'icon-192.png') },
    { size: 512, file: path.join(ICON_DIR, 'icon-512.png') },
  ];
  for (const target of targets) {
    const page = await browser.newPage({
      viewport: { width: target.size, height: target.size },
      deviceScaleFactor: 1,
    });
    await page.setContent(iconMarkup(target.size));
    await page.screenshot({ path: target.file, type: 'png' });
    await page.close();
    console.log(`wrote ${path.relative(ROOT, target.file)}`);
  }
}

async function captureWorkspacePreview(browser) {
  await mkdir(SCREENSHOT_DIR, { recursive: true });
  const server = await preview({
    root: ROOT,
    logLevel: 'error',
    preview: { host: '127.0.0.1', port: 4174, strictPort: false },
  });
  try {
    const baseUrl = server.resolvedUrls?.local?.[0] ?? 'http://127.0.0.1:4174/';
    const page = await browser.newPage({
      viewport: { width: 1440, height: 960 },
      deviceScaleFactor: 1,
      reducedMotion: 'reduce',
    });
    page.setDefaultTimeout(20_000);
    await page.goto(new URL('app/', baseUrl).href, { waitUntil: 'networkidle' });
    await page.evaluate(() => localStorage.clear());
    await page.reload({ waitUntil: 'networkidle' });
    await page.getByTestId('demo-rect-m').click();
    await page.getByTestId('open-workspace').click();
    await page.getByTestId('palette-building').waitFor();
    await page.getByRole('button', { name: 'Hide tips' }).click();
    await page.getByTestId('starter-family-home').click();
    await page.getByRole('button', { name: '3D', exact: true }).click();
    await page.waitForTimeout(700);
    await page.screenshot({
      path: SCREENSHOT_PATH,
      type: 'jpeg',
      quality: 88,
      clip: { x: 315, y: 155, width: 1080, height: 684 },
    });
    await page.close();
    console.log(`wrote ${path.relative(ROOT, SCREENSHOT_PATH)}`);
  } finally {
    await new Promise((resolve) => server.httpServer.close(resolve));
  }
}

async function generateOgImage(browser) {
  const screenshot = await readFile(SCREENSHOT_PATH);
  const screenshotDataUrl = `data:image/jpeg;base64,${screenshot.toString('base64')}`;
  const html = `<!doctype html>
<html>
  <head>
    <style>
      * { box-sizing: border-box; }
      html, body { margin: 0; width: 1200px; height: 630px; overflow: hidden; }
      body {
        background:
          radial-gradient(700px 420px at 96% -8%, rgba(31, 91, 69, 0.16), transparent 68%),
          radial-gradient(560px 380px at -6% 108%, rgba(168, 80, 43, 0.1), transparent 64%),
          #f2eee3;
        color: #1c2a23;
        font-family: 'Segoe UI', system-ui, -apple-system, 'Helvetica Neue', Arial, sans-serif;
      }
      .card {
        display: grid;
        grid-template-columns: 590px 1fr;
        gap: 42px;
        align-items: center;
        width: 100%;
        height: 100%;
        padding: 52px 58px 50px 64px;
      }
      .brand { display: flex; align-items: center; gap: 13px; margin-bottom: 30px; }
      .brand svg { display: block; width: 46px; height: 46px; border-radius: 12px; }
      .brand-name { font-family: Georgia, 'Times New Roman', serif; font-size: 31px; font-weight: 700; color: #174434; letter-spacing: -0.02em; line-height: 1; }
      .brand-tag { margin-top: 4px; font-size: 13px; color: #525f57; line-height: 1; }
      .eyebrow { margin: 0 0 13px; color: #1f5b45; font-size: 14px; font-weight: 800; letter-spacing: 0.16em; text-transform: uppercase; }
      h1 { margin: 0; font-family: Georgia, 'Times New Roman', serif; font-size: 69px; font-weight: 700; letter-spacing: -0.035em; line-height: 1.02; }
      h1 span { display: block; color: #1f5b45; font-style: italic; font-weight: 600; }
      .lede { max-width: 540px; margin: 22px 0 0; color: #3c4a42; font-size: 21px; line-height: 1.45; }
      .pills { display: flex; flex-wrap: wrap; gap: 9px; margin-top: 25px; }
      .pill { display: inline-flex; align-items: center; min-height: 34px; padding: 0 13px; border: 1px solid #c3bca9; border-radius: 999px; background: rgba(251, 249, 244, 0.78); color: #3c4a42; font-size: 13.5px; font-weight: 700; }
      .legal { margin: 26px 0 0; color: #525f57; font-size: 12px; }
      .visual { position: relative; }
      .visual::before { position: absolute; top: 34px; right: -18px; width: 390px; height: 390px; border: 1px solid rgba(31, 91, 69, 0.18); border-radius: 46% 54% 54% 46% / 48% 43% 57% 52%; content: ''; transform: rotate(12deg); }
      .frame { position: relative; overflow: hidden; border: 1px solid #c3bca9; border-radius: 18px; background: #fbf9f4; box-shadow: 0 28px 54px -24px rgba(23, 68, 52, 0.55); transform: rotate(-1.4deg); }
      .bar { display: flex; align-items: center; gap: 8px; height: 32px; padding: 0 13px; border-bottom: 1px solid #ddd7c8; background: #ebe5d6; }
      .bar i { display: block; width: 8px; height: 8px; border-radius: 50%; background: #c3b8a4; }
      .bar span { margin-left: 7px; flex: 1; padding: 3px 10px; border-radius: 999px; background: rgba(255, 255, 255, 0.65); color: #525f57; font-family: Consolas, monospace; font-size: 9px; text-align: center; }
      .frame img { display: block; width: 100%; height: auto; }
      .caption { position: relative; margin: 14px 0 0; color: #525f57; font-size: 12.5px; text-align: center; }
    </style>
  </head>
  <body>
    <main class="card">
      <div>
        <div class="brand">
          <svg viewBox="0 0 64 64" aria-hidden="true">
            <rect width="64" height="64" rx="15" fill="#1f5b45" />
            <path d="M14 44 L24 20 L40 16 L50 34 L36 48 Z" fill="none" stroke="#f4f1e8" stroke-width="3.5" stroke-linejoin="round" />
            <circle cx="24" cy="20" r="3.4" fill="#e8b86d" />
            <circle cx="40" cy="16" r="3.4" fill="#e8b86d" />
            <circle cx="50" cy="34" r="3.4" fill="#e8b86d" />
            <circle cx="36" cy="48" r="3.4" fill="#e8b86d" />
            <circle cx="14" cy="44" r="3.4" fill="#e8b86d" />
          </svg>
          <div>
            <div class="brand-name">DreamLand</div>
            <div class="brand-tag">See your vision for your land</div>
          </div>
        </div>
        <p class="eyebrow">Land planning, made visual</p>
        <h1>See your vision <span>for your land.</span></h1>
        <p class="lede">Place a house, driveway, lawn, trees or fence on a scaled plot — and check how everything fits. Privately in your browser.</p>
        <div class="pills">
          <span class="pill">No account</span>
          <span class="pill">Nothing uploaded</span>
          <span class="pill">Flat + 3D views</span>
        </div>
        <p class="legal">For visualization only. Confirm boundaries with a licensed surveyor.</p>
      </div>
      <div class="visual">
        <div class="frame">
          <div class="bar"><i></i><i></i><i></i><span>dreamland · synthetic demo plot</span></div>
          <img src="${screenshotDataUrl}" alt="" />
        </div>
        <p class="caption">Synthetic demo plot, drawn in DreamLand. Not a real survey.</p>
      </div>
    </main>
  </body>
</html>`;
  const page = await browser.newPage({
    viewport: { width: 1200, height: 630 },
    deviceScaleFactor: 1,
  });
  await page.setContent(html, { waitUntil: 'load' });
  await page.screenshot({ path: path.join(PUBLIC_DIR, 'og-image.png'), type: 'png' });
  await page.close();
  console.log('wrote public/og-image.png');
}

async function main() {
  const browser = await launchBrowser();
  try {
    await captureWorkspacePreview(browser);
    await generateIcons(browser);
    await generateOgImage(browser);
  } finally {
    await browser.close();
  }
}

await main();
