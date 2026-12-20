#!/usr/bin/env node
/**
 * Copies the OCR engine files DreamLand needs into public/ocr/.
 *
 * The files come from the installed npm packages, so nothing is downloaded at
 * runtime: the plan photo and the OCR engine both stay on the owner's device.
 * public/ocr/ is generated and gitignored; this runs automatically after
 * `npm install` (and therefore in CI before `npm run build`).
 */
import { copyFileSync, existsSync, mkdirSync, statSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const outDir = join(root, 'public', 'ocr');
const coreDir = join(outDir, 'core');
const langDir = join(outDir, 'lang');

const files = [
  ['node_modules/tesseract.js/dist/worker.min.js', 'worker.min.js'],
  // LSTM-only builds (the reader creates the worker with OEM.LSTM_ONLY = 1).
  // The engine picks relaxed SIMD, SIMD or plain WASM at runtime.
  [
    'node_modules/tesseract.js-core/tesseract-core-relaxedsimd-lstm.wasm.js',
    'core/tesseract-core-relaxedsimd-lstm.wasm.js',
  ],
  [
    'node_modules/tesseract.js-core/tesseract-core-simd-lstm.wasm.js',
    'core/tesseract-core-simd-lstm.wasm.js',
  ],
  [
    'node_modules/tesseract.js-core/tesseract-core-lstm.wasm.js',
    'core/tesseract-core-lstm.wasm.js',
  ],
  // "best_int" is the smallest English model (~2.8 MB).
  [
    'node_modules/@tesseract.js-data/eng/4.0.0_best_int/eng.traineddata.gz',
    'lang/eng.traineddata.gz',
  ],
];

const missing = files.filter(([source]) => !existsSync(join(root, source)));
if (missing.length > 0) {
  console.error('[vendor-ocr-assets] Missing packages. Run `npm install` first. Missing:');
  for (const [source] of missing) console.error(`  - ${source}`);
  process.exit(1);
}

mkdirSync(coreDir, { recursive: true });
mkdirSync(langDir, { recursive: true });

for (const [source, target] of files) {
  copyFileSync(join(root, source), join(outDir, target));
}

const totalBytes = files.reduce((sum, [, target]) => sum + statSync(join(outDir, target)).size, 0);
const totalMb = (totalBytes / (1024 * 1024)).toFixed(1);
console.log(`[vendor-ocr-assets] Copied ${files.length} OCR files to public/ocr (${totalMb} MB).`);
