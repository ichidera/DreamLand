/**
 * Local-only OCR evaluation bench for DreamLand photo import.
 *
 * Runs the real on-device crop reader in a local headless browser on every
 * evaluable plan in the local ground truth, scores per field type with
 * high-confidence totals/correctness, and adds a synthetic lighting set
 * (bright, dim, shadowed, angled, far) reported separately. Every prep step is
 * ablated on every condition; a step becomes conditional only for a condition
 * where it raises exact matches without increasing wrong readings at high
 * confidence, and DEFAULT_PREP_PIPELINE stays all-off. The script also runs
 * the app's capture-conditioned prep, evaluates the capture gate (failing-image
 * recall and flagged-correct false-alarm share), and scores a separately
 * reported local camera-simulated photo set when its manifest exists.
 *
 * Privacy: plans, ground truth, boxes, photo sets and detailed readings stay
 * in gitignored `.scratch/ocr-eval/`. This script only prints aggregate counts.
 * No plan image or ground truth is ever sent over the network.
 *
 * Usage:
 *   npm run eval:ocr
 *   npm run eval:ocr -- --skip-lighting
 *   npm run eval:ocr -- --skip-real-photos
 *   npm run eval:ocr -- --workers=4 --resume --matrix-only
 *   npm run eval:ocr -- --ids=1,8 --conditions=original,bright
 *   npm run eval:ocr -- --photo-set=real-photos
 */
import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { availableParallelism } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createServer } from 'vite';
import { chromium } from 'playwright';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const SCRATCH_ROOT = path.join(ROOT, '.scratch', 'ocr-eval');
const DEFAULT_TRUTH = path.join(SCRATCH_ROOT, 'ground-truth.json');
const DEFAULT_POSITIONS = path.join(SCRATCH_ROOT, 'ground-truth-positions.json');
const DEFAULT_RESULTS_DIR = path.join(SCRATCH_ROOT, 'results');
const LEGACY_PLAN_DIR = path.join(ROOT, 'survey-samples');
const HIGH_CONFIDENCE_THRESHOLD = 80;
const KINDS = ['distance', 'bearing', 'area'];
const ORIGINAL_CONDITION = 'original';
const LIGHTING_CONDITIONS = ['bright', 'dim', 'shadowed', 'angled', 'far'];
const ALL_CONDITIONS = [ORIGINAL_CONDITION, ...LIGHTING_CONDITIONS];
const NEAR_NUMERIC_RATIO = 0.01;
const NEAR_BEARING_DEGREES = 1;
const EXACT_EPSILON = 1e-6;

function parseArgs(argv) {
  const options = {
    ids: null,
    conditions: null,
    skipAblation: false,
    skipLighting: false,
    out: null,
    plansDir: null,
    truth: DEFAULT_TRUTH,
    positions: DEFAULT_POSITIONS,
    highConfidence: HIGH_CONFIDENCE_THRESHOLD,
    workers: Math.max(1, Math.min(4, availableParallelism?.() ?? 1)),
    matrixOnly: false,
    resume: false,
    photoSet: null,
    skipRealPhotos: false,
  };
  for (const arg of argv) {
    if (arg === '--skip-ablation') options.skipAblation = true;
    else if (arg === '--skip-lighting') options.skipLighting = true;
    else if (arg === '--matrix-only') options.matrixOnly = true;
    else if (arg === '--resume') options.resume = true;
    else if (arg === '--skip-real-photos') options.skipRealPhotos = true;
    else if (arg.startsWith('--photo-set=')) options.photoSet = arg.slice('--photo-set='.length);
    else if (arg === '--help' || arg === '-h') options.help = true;
    else if (arg.startsWith('--workers=')) {
      const value = Number(arg.slice('--workers='.length));
      if (!Number.isInteger(value) || value < 1 || value > 8) {
        throw new Error('--workers must be an integer from 1 to 8.');
      }
      options.workers = value;
    }
    else if (arg.startsWith('--ids=')) {
      options.ids = arg
        .slice('--ids='.length)
        .split(',')
        .map((value) => value.trim())
        .filter(Boolean);
    } else if (arg.startsWith('--conditions=')) {
      options.conditions = arg
        .slice('--conditions='.length)
        .split(',')
        .map((value) => value.trim())
        .filter(Boolean);
    } else if (arg.startsWith('--out=')) options.out = arg.slice('--out='.length);
    else if (arg.startsWith('--plans-dir=')) options.plansDir = arg.slice('--plans-dir='.length);
    else if (arg.startsWith('--truth=')) options.truth = resolveFromRoot(arg.slice('--truth='.length));
    else if (arg.startsWith('--positions=')) {
      options.positions = resolveFromRoot(arg.slice('--positions='.length));
    } else if (arg.startsWith('--high-confidence=')) {
      const value = Number(arg.slice('--high-confidence='.length));
      if (!Number.isFinite(value) || value < 0 || value > 100) {
        throw new Error('--high-confidence must be a number from 0 to 100.');
      }
      options.highConfidence = value;
    } else if (arg.trim() !== '') {
      throw new Error(`Unknown argument: ${arg}`);
    }
  }
  return options;
}

function resolveFromRoot(value) {
  return path.isAbsolute(value) ? value : path.resolve(ROOT, value);
}

function isInside(parent, child) {
  const relative = path.relative(parent, child);
  return relative !== '' && !relative.startsWith('..') && !path.isAbsolute(relative);
}

function requireScratchFile(value, label) {
  const resolved = resolveFromRoot(value);
  if (!isInside(SCRATCH_ROOT, resolved)) {
    throw new Error(`${label} must stay inside the gitignored .scratch/ocr-eval folder.`);
  }
  return resolved;
}

function findPlanFile(plansDir, planId) {
  const entries = readdirSync(plansDir).sort();
  const escaped = String(planId).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const exactNames = [
    new RegExp(`^image[ _-]?${escaped}\\.(png|jpe?g|webp|bmp)$`, 'i'),
    new RegExp(`^plan[ _-]?${escaped}\\.(png|jpe?g|webp|bmp)$`, 'i'),
    new RegExp(`^${escaped}\\.(png|jpe?g|webp|bmp)$`, 'i'),
  ];
  for (const pattern of exactNames) {
    const match = entries.find((entry) => pattern.test(entry));
    if (match) return path.join(plansDir, match);
  }
  return null;
}

function selectPlans(options, truth, positions) {
  const evaluated = Object.keys(truth.plans).filter((id) => truth.plans[id]?.status === 'evaluated');
  const selected = options.ids ? evaluated.filter((id) => options.ids.includes(id)) : evaluated;
  if (selected.length === 0) throw new Error('No evaluated plans selected.');
  const plansDir = options.plansDir
    ? resolveFromRoot(options.plansDir)
    : existsSync(path.join(SCRATCH_ROOT, 'plans'))
      ? path.join(SCRATCH_ROOT, 'plans')
      : LEGACY_PLAN_DIR;
  if (!existsSync(plansDir)) {
    throw new Error(
      `No plan directory found. Put real plans in .scratch/ocr-eval/plans (or pass --plans-dir=...).`,
    );
  }
  const payloads = [];
  for (const planId of selected) {
    const entries = positions.plans?.[planId];
    if (!Array.isArray(entries) || entries.length === 0) {
      throw new Error(`Ground-truth boxes are missing for evaluated plan ${planId}.`);
    }
    const filePath = findPlanFile(plansDir, planId);
    if (!filePath) throw new Error(`No local plan image found for evaluated plan ${planId}.`);
    const extension = path.extname(filePath).toLowerCase();
    const mime =
      extension === '.jpg' || extension === '.jpeg'
        ? 'image/jpeg'
        : extension === '.webp'
          ? 'image/webp'
          : extension === '.bmp'
            ? 'image/bmp'
            : 'image/png';
    payloads.push({
      planId,
      fileName: path.basename(filePath),
      mime,
      base64: readFileSync(filePath).toString('base64'),
      entries: entries.map((entry) => ({
        kind: entry.kind,
        value: entry.value,
        box: entry.box,
      })),
    });
  }
  return payloads;
}

function loadRealPhotoSet(optionPath) {
  const dir = optionPath
    ? resolveFromRoot(optionPath)
    : path.join(SCRATCH_ROOT, 'real-photos');
  if (!isInside(SCRATCH_ROOT, dir)) {
    throw new Error('Real-photo test set must stay inside the gitignored .scratch/ocr-eval folder.');
  }
  const manifestPath = path.join(dir, 'manifest.json');
  if (!existsSync(manifestPath)) {
    if (optionPath) throw new Error(`No real-photo manifest found at ${manifestPath}.`);
    return null;
  }
  const manifest = JSON.parse(readFileSync(manifestPath, 'utf8'));
  if (!Array.isArray(manifest.photos) || manifest.photos.length === 0) {
    throw new Error('Real-photo manifest has no photos.');
  }
  const photos = [];
  for (const photo of manifest.photos) {
    const id = String(photo.id ?? `${photo.sheetId ?? 'photo'}-${photo.condition ?? 'unknown'}`);
    if (!Array.isArray(photo.entries) || photo.entries.length === 0) {
      throw new Error(`Real-photo entry ${id} has no ground-truth boxes.`);
    }
    const filePath = path.resolve(dir, String(photo.file ?? ''));
    if (!isInside(dir, filePath)) {
      throw new Error(`Real-photo image "${photo.file}" must stay inside its local photo folder.`);
    }
    if (!existsSync(filePath)) throw new Error(`Missing real-photo image: ${photo.file}`);
    const extension = path.extname(filePath).toLowerCase();
    const mime =
      extension === '.jpg' || extension === '.jpeg'
        ? 'image/jpeg'
        : extension === '.webp'
          ? 'image/webp'
          : 'image/png';
    photos.push({
      id,
      planId: id,
      sheetId: photo.sheetId ?? id,
      condition: photo.condition ?? 'unknown',
      mime,
      base64: readFileSync(filePath).toString('base64'),
      entries: photo.entries.map((entry) => ({
        kind: entry.kind,
        value: entry.value,
        box: entry.box,
      })),
    });
  }
  return { dir, manifest, photos };
}

function resolveOutputPath(options) {
  if (!options.out) {
    const stamp = new Date().toISOString().replace(/[-:]/g, '').replace(/\.\d+Z$/, 'Z');
    return path.join(DEFAULT_RESULTS_DIR, `ocr-eval-${stamp}.json`);
  }
  if (path.isAbsolute(options.out)) {
    const absolute = options.out;
    if (!isInside(SCRATCH_ROOT, absolute)) {
      throw new Error('--out must stay inside the gitignored .scratch/ocr-eval folder.');
    }
    return absolute;
  }
  const hasDirectory = options.out.includes('/') || options.out.includes('\\');
  const resolved = hasDirectory
    ? path.resolve(SCRATCH_ROOT, options.out)
    : path.resolve(DEFAULT_RESULTS_DIR, options.out);
  if (!isInside(SCRATCH_ROOT, resolved)) {
    throw new Error('--out must stay inside the gitignored .scratch/ocr-eval folder.');
  }
  return resolved;
}

function buildOffPrep() {
  return {
    perspective: false,
    backgroundFlatten: false,
    tone: 'none',
    upscale: false,
    upscaleFactor: 2,
  };
}

function buildAblationConfigs() {
  const off = buildOffPrep();
  return [
    { id: 'baseline', label: 'Baseline (no prep step)', prep: off },
    { id: 'perspective', label: '+ perspective / deskew', prep: { ...off, perspective: true } },
    {
      id: 'background-flatten',
      label: '+ background flattening',
      prep: { ...off, backgroundFlatten: true },
    },
    {
      id: 'adaptive-threshold',
      label: '+ adaptive threshold',
      prep: { ...off, tone: 'adaptive-threshold' },
    },
    { id: 'clahe', label: '+ CLAHE', prep: { ...off, tone: 'clahe' } },
    { id: 'upscale', label: '+ plain upscale (2x)', prep: { ...off, upscale: true } },
  ];
}

function buildConditionalConfig() {
  return {
    id: 'conditional',
    label: 'Capture-conditioned prep',
    conditional: true,
    includeCapture: true,
  };
}

function prepFromConditionDecision(conditionDecision) {
  const helpful = new Set(conditionDecision?.helpfulSteps ?? []);
  const toneDecision = (conditionDecision?.decisions ?? [])
    .filter((decision) => decision.helpsWithoutRaisingWrongHC)
    .filter((decision) => decision.id === 'adaptive-threshold' || decision.id === 'clahe')
    .sort((a, b) => b.exact - a.exact)[0];
  const prep = buildOffPrep();
  prep.perspective = helpful.has('perspective');
  prep.backgroundFlatten = helpful.has('background-flatten');
  prep.tone = toneDecision?.id ?? 'none';
  prep.upscale = helpful.has('upscale');
  return prep;
}

function buildConditionalRules(conditionDecisions) {
  return Object.fromEntries(
    LIGHTING_CONDITIONS.map((condition) => {
      const decision = conditionDecisions?.[condition];
      return [
        condition,
        {
          helpfulSteps: decision?.helpfulSteps ?? [],
          prep: prepFromConditionDecision(decision),
        },
      ];
    }),
  );
}

function emptyKindStats() {
  return {
    total: 0,
    exact: 0,
    near: 0,
    wrong: 0,
    blank: 0,
    wrongHighConfidence: 0,
    highConfidence: 0,
    highConfidenceCorrect: 0,
  };
}

function emptyStats() {
  return Object.fromEntries(KINDS.map((kind) => [kind, emptyKindStats()]));
}

function normalizeBearingText(text) {
  return String(text ?? '')
    .toUpperCase()
    .replace(/[º˚]/g, '°')
    .replace(/[′’`]/g, "'")
    .replace(/[″”]/g, '"')
    .replace(/[^0-9NSEW°.'"]/g, '')
    .trim();
}

function parseBearing(text) {
  const cleaned = normalizeBearingText(text);
  if (!cleaned) return null;
  const quadrant = cleaned.match(
    /^([NS])(\d{1,3}(?:\.\d+)?)°(?:(\d{1,2})')?(?:(\d{1,2}(?:\.\d+)?)")?([EW])$/,
  );
  const whole = cleaned.match(/^(\d{1,3}(?:\.\d+)?)°(?:(\d{1,2})')?(?:(\d{1,2}(?:\.\d+)?)")?$/);
  const match = quadrant ?? whole;
  if (!match) return null;
  const degrees = Number(match[2] ?? match[1]);
  const minutes = Number(match[3] ?? 0);
  const seconds = Number(match[4] ?? 0);
  if (!Number.isFinite(degrees) || !Number.isFinite(minutes) || !Number.isFinite(seconds)) {
    return null;
  }
  if (degrees > 360 || minutes >= 60 || seconds >= 60) return null;
  let angle = degrees + minutes / 60 + seconds / 3600;
  if (quadrant) {
    const ns = match[1];
    const ew = match[5];
    if (ns === 'S' && ew === 'E') angle = 180 - angle;
    else if (ns === 'S' && ew === 'W') angle = 180 + angle;
    else if (ns === 'N' && ew === 'W') angle = 360 - angle;
    if (angle >= 360) angle -= 360;
  }
  return angle;
}

function angularDifference(a, b) {
  const difference = Math.abs(a - b) % 360;
  return Math.min(difference, 360 - difference);
}

function parseNumericText(text) {
  const cleaned = String(text ?? '').replace(/[,\s]/g, '').trim();
  if (!cleaned) return null;
  const value = Number(cleaned);
  return Number.isFinite(value) ? value : null;
}

function classifyEntry(entry, highConfidenceThreshold) {
  const candidate = entry.candidate;
  if (!candidate || String(candidate.text ?? '').trim() === '') {
    return { classification: 'blank', wrongHighConfidence: false, highConfidence: false };
  }
  const confidence = Number.isFinite(Number(candidate.confidence)) ? Number(candidate.confidence) : 0;
  const highConfidence = confidence >= highConfidenceThreshold;
  let exact = false;
  let near = false;
  if (entry.kind === 'bearing') {
    const expected = parseBearing(entry.value);
    const actual = parseBearing(candidate.text);
    if (expected !== null && actual !== null) {
      const difference = angularDifference(expected, actual);
      exact = difference <= EXACT_EPSILON;
      near = !exact && difference <= NEAR_BEARING_DEGREES + EXACT_EPSILON;
    }
  } else {
    const expected = Number(entry.value);
    const actual = parseNumericText(candidate.text);
    if (Number.isFinite(expected) && actual !== null) {
      const absolute = Math.abs(expected - actual);
      exact = absolute <= EXACT_EPSILON;
      near =
        !exact &&
        expected !== 0 &&
        absolute / Math.abs(expected) <= NEAR_NUMERIC_RATIO + EXACT_EPSILON;
    }
  }
  const classification = exact ? 'exact' : near ? 'near' : 'wrong';
  return {
    classification,
    wrongHighConfidence:
      classification !== 'exact' && classification !== 'blank' && highConfidence,
    highConfidence,
  };
}

function scoreEntries(entries, highConfidenceThreshold) {
  const stats = emptyStats();
  for (const entry of entries) {
    if (!KINDS.includes(entry.kind)) continue;
    const bucket = stats[entry.kind];
    bucket.total += 1;
    const { classification, wrongHighConfidence, highConfidence } = classifyEntry(
      entry,
      highConfidenceThreshold,
    );
    bucket[classification] += 1;
    if (wrongHighConfidence) bucket.wrongHighConfidence += 1;
    if (highConfidence) {
      bucket.highConfidence += 1;
      if (classification === 'exact') bucket.highConfidenceCorrect += 1;
    }
  }
  return stats;
}

function summarizeStats(stats) {
  const totals = emptyKindStats();
  for (const kind of KINDS) {
    for (const key of Object.keys(totals)) totals[key] += stats[kind][key] ?? 0;
  }
  return totals;
}

function exactTotal(stats) {
  return summarizeStats(stats).exact;
}

function wrongHighConfidenceTotal(stats) {
  return summarizeStats(stats).wrongHighConfidence;
}

function chooseAdoptedConfig(ablationConfigs, ablationStatsByConfig, baselineId = 'baseline') {
  const baseline = ablationStatsByConfig[baselineId];
  const baselineExact = exactTotal(baseline);
  const baselineWrongHighConfidence = wrongHighConfidenceTotal(baseline);
  const decisions = [];
  for (const config of ablationConfigs) {
    if (config.id === baselineId) continue;
    const stats = ablationStatsByConfig[config.id];
    const exact = exactTotal(stats);
    const wrongHighConfidence = wrongHighConfidenceTotal(stats);
    const improvesExact = exact > baselineExact;
    const raisesWrongHighConfidence = wrongHighConfidence > baselineWrongHighConfidence;
    decisions.push({
      id: config.id,
      exact,
      exactDelta: exact - baselineExact,
      wrongHighConfidence,
      wrongHighConfidenceDelta: wrongHighConfidence - baselineWrongHighConfidence,
      kept: improvesExact && !raisesWrongHighConfidence,
    });
  }
  const keptIds = decisions.filter((decision) => decision.kept).map((decision) => decision.id);
  const thresholdKept = keptIds.includes('adaptive-threshold');
  const claheKept = keptIds.includes('clahe');
  let tone = 'none';
  if (thresholdKept && claheKept) {
    const threshold = ablationStatsByConfig['adaptive-threshold'];
    const clahe = ablationStatsByConfig.clahe;
    const thresholdExact = exactTotal(threshold);
    const claheExact = exactTotal(clahe);
    const thresholdWrong = wrongHighConfidenceTotal(threshold);
    const claheWrong = wrongHighConfidenceTotal(clahe);
    const thresholdWins =
      thresholdExact > claheExact ||
      (thresholdExact === claheExact && thresholdWrong <= claheWrong);
    tone = thresholdWins ? 'adaptive-threshold' : 'clahe';
  } else if (thresholdKept) {
    tone = 'adaptive-threshold';
  } else if (claheKept) {
    tone = 'clahe';
  }
  const prep = {
    ...buildOffPrep(),
    perspective: keptIds.includes('perspective'),
    backgroundFlatten: keptIds.includes('background-flatten'),
    tone,
    upscale: keptIds.includes('upscale'),
  };
  return {
    decisions,
    keptIds,
    prep,
    id: 'adopted',
    label: 'Adopted steps combined',
    toneChoice:
      thresholdKept && claheKept
        ? `both threshold and CLAHE improved individually; chose ${tone}`
        : null,
  };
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
  throw new Error(`Could not launch a local browser:\n${errors.join('\n')}`);
}

async function startLocalServer() {
  const server = await createServer({
    root: ROOT,
    logLevel: 'silent',
    server: { host: '127.0.0.1', port: 0, strictPort: false },
  });
  await server.listen();
  const address = server.httpServer?.address();
  const port = address && typeof address === 'object' ? address.port : 5173;
  return { server, baseUrl: `http://127.0.0.1:${port}/` };
}

async function runBatch(page, { planPayloads, configs, conditions }) {
  return page.evaluate(
    async ({ planPayloads, configs, conditions }) => {
      const { createCropReader } = await import('/src/features/import/reader/crop-ocr.ts');
      const { measureCaptureQuality, assessCapture } = await import(
        '/src/domain/survey/import/capture-quality.ts'
      );
      const { prepForCaptureCondition } = await import('/src/domain/survey/import/prep.ts');
      const originalCondition = 'original';
      const farScale = 0.55;
      const angledScale = 0.86;
      const angledDegrees = 8;
      const brightFilter = 'brightness(1.35) contrast(0.95)';
      const dimFilter = 'brightness(0.55)';
      const shadowDarkness = 0.62;
      const analysisMaxEdge = 1024;

      const decodeBitmap = async (base64, mime) => {
        const binary = atob(base64);
        const bytes = new Uint8Array(binary.length);
        for (let index = 0; index < binary.length; index += 1) {
          bytes[index] = binary.charCodeAt(index);
        }
        return createImageBitmap(new Blob([bytes], { type: mime || 'image/png' }));
      };

      const makeCanvas = (width, height) => {
        const canvas = document.createElement('canvas');
        canvas.width = Math.max(1, Math.round(width));
        canvas.height = Math.max(1, Math.round(height));
        return canvas;
      };

      const assessVariant = (source, width, height) => {
        const scale = Math.min(1, analysisMaxEdge / Math.max(width, height));
        const analysisWidth = Math.max(1, Math.round(width * scale));
        const analysisHeight = Math.max(1, Math.round(height * scale));
        const canvas = makeCanvas(analysisWidth, analysisHeight);
        const context = canvas.getContext('2d', { willReadFrequently: true });
        context.imageSmoothingEnabled = true;
        context.imageSmoothingQuality = 'high';
        context.drawImage(source, 0, 0, analysisWidth, analysisHeight);
        const pixels = context.getImageData(0, 0, analysisWidth, analysisHeight).data;
        const measured = measureCaptureQuality({
          width: analysisWidth,
          height: analysisHeight,
          data: pixels,
        });
        const assessment = assessCapture({
          ...measured,
          width,
          height,
          longEdge: Math.max(width, height),
          megapixels: (width * height) / 1_000_000,
        });
        canvas.width = 1;
        canvas.height = 1;
        return {
          detectedCondition: assessment.detectedCondition,
          warnings: assessment.warnings.map((warning) => ({
            code: warning.code,
            severity: warning.severity,
          })),
          retakeRecommended: assessment.retakeRecommended,
          illuminationRange: Number(measured.illuminationRange.toFixed(1)),
          textSkewDegrees: measured.textSkewDegrees,
          meanLuma: Number(measured.meanLuma.toFixed(1)),
          lumaStdDev: Number(measured.lumaStdDev.toFixed(1)),
          clippedHighlightRatio: Number(measured.clippedHighlightRatio.toFixed(3)),
        };
      };

      const identityBox = (box) => ({ ...box });

      const makeVariant = (sourceBitmap, condition) => {
        const width = sourceBitmap.width;
        const height = sourceBitmap.height;
        if (condition === originalCondition) {
          return { source: sourceBitmap, width, height, mapBox: identityBox };
        }
        if (condition === 'bright' || condition === 'dim') {
          const canvas = makeCanvas(width, height);
          const context = canvas.getContext('2d');
          context.imageSmoothingEnabled = true;
          context.imageSmoothingQuality = 'high';
          context.filter = condition === 'bright' ? brightFilter : dimFilter;
          context.drawImage(sourceBitmap, 0, 0, width, height);
          return { source: canvas, width, height, mapBox: identityBox };
        }
        if (condition === 'shadowed') {
          const canvas = makeCanvas(width, height);
          const context = canvas.getContext('2d');
          context.drawImage(sourceBitmap, 0, 0, width, height);
          const gradient = context.createLinearGradient(0, 0, width, height);
          gradient.addColorStop(0, `rgba(0, 0, 0, ${shadowDarkness})`);
          gradient.addColorStop(0.48, 'rgba(0, 0, 0, 0.2)');
          gradient.addColorStop(1, 'rgba(0, 0, 0, 0)');
          context.fillStyle = gradient;
          context.fillRect(0, 0, width, height);
          return { source: canvas, width, height, mapBox: identityBox };
        }
        if (condition === 'angled') {
          const canvas = makeCanvas(width, height);
          const context = canvas.getContext('2d');
          context.fillStyle = '#d8d2c6';
          context.fillRect(0, 0, width, height);
          const radians = (angledDegrees * Math.PI) / 180;
          const cosine = Math.cos(radians);
          const sine = Math.sin(radians);
          context.translate(width / 2, height / 2);
          context.rotate(radians);
          context.scale(angledScale, angledScale);
          context.imageSmoothingEnabled = true;
          context.imageSmoothingQuality = 'high';
          context.drawImage(sourceBitmap, -width / 2, -height / 2);
          const mapPoint = (x, y) => {
            const dx = x - width / 2;
            const dy = y - height / 2;
            return {
              x: width / 2 + angledScale * (dx * cosine - dy * sine),
              y: height / 2 + angledScale * (dx * sine + dy * cosine),
            };
          };
          const mapBox = (box) => {
            const points = [
              mapPoint(box.x0 * width, box.y0 * height),
              mapPoint(box.x1 * width, box.y0 * height),
              mapPoint(box.x1 * width, box.y1 * height),
              mapPoint(box.x0 * width, box.y1 * height),
            ];
            const xs = points.map((point) => point.x / width);
            const ys = points.map((point) => point.y / height);
            const clamp = (value) => Math.max(0, Math.min(1, value));
            return {
              x0: clamp(Math.min(...xs)),
              y0: clamp(Math.min(...ys)),
              x1: clamp(Math.max(...xs)),
              y1: clamp(Math.max(...ys)),
            };
          };
          return { source: canvas, width, height, mapBox };
        }
        if (condition === 'far') {
          const variantWidth = Math.max(1, Math.round(width * farScale));
          const variantHeight = Math.max(1, Math.round(height * farScale));
          const canvas = makeCanvas(variantWidth, variantHeight);
          const context = canvas.getContext('2d');
          context.imageSmoothingEnabled = true;
          context.imageSmoothingQuality = 'high';
          context.drawImage(sourceBitmap, 0, 0, variantWidth, variantHeight);
          return { source: canvas, width: variantWidth, height: variantHeight, mapBox: identityBox };
        }
        throw new Error(`Unknown lighting condition: ${condition}`);
      };

      const results = [];
      for (const config of configs) {
        const readerCache = new Map();
        const getReader = (prep) => {
          const key = JSON.stringify(prep ?? null);
          let reader = readerCache.get(key);
          if (!reader) {
            reader = createCropReader(prep ? { prep } : {});
            readerCache.set(key, reader);
          }
          return reader;
        };
        try {
          for (const payload of planPayloads) {
            const baseBitmap = await decodeBitmap(payload.base64, payload.mime);
            const normalizeSourceBox = (box) => ({
              x0: box[0] / baseBitmap.width,
              y0: box[1] / baseBitmap.height,
              x1: box[2] / baseBitmap.width,
              y1: box[3] / baseBitmap.height,
            });
            try {
              for (const condition of conditions) {
                const variant = makeVariant(baseBitmap, condition);
                const capture =
                  config.conditional || config.includeCapture
                    ? assessVariant(variant.source, variant.width, variant.height)
                    : null;
                const appliedPrep = config.conditional
                  ? prepForCaptureCondition(capture?.detectedCondition ?? null)
                  : config.prep;
                const reader = getReader(appliedPrep);
                const entries = [];
                const planStartedAt = performance.now();
                for (const entry of payload.entries) {
                  const box = variant.mapBox(normalizeSourceBox(entry.box));
                  const startedAt = performance.now();
                  try {
                    const result = await reader.read(variant.source, box);
                    entries.push({
                      kind: entry.kind,
                      value: entry.value,
                      sourceBox: entry.box,
                      mappedBox: box,
                      candidate: result.candidate
                        ? {
                            kind: result.candidate.kind,
                            text: result.candidate.text,
                            originalText: result.candidate.originalText,
                            rawText: result.candidate.rawText,
                            confidence: result.candidate.confidence,
                            unitHint: result.candidate.unitHint ?? null,
                          }
                        : null,
                      rawText: result.rawText,
                      confidence: result.confidence,
                      rotationDeg: result.rotationDeg,
                      passes: result.passes,
                      elapsedMs: Math.round(performance.now() - startedAt),
                    });
                  } catch (error) {
                    entries.push({
                      kind: entry.kind,
                      value: entry.value,
                      sourceBox: entry.box,
                      mappedBox: box,
                      candidate: null,
                      error: String(error?.message ?? error),
                      elapsedMs: Math.round(performance.now() - startedAt),
                    });
                  }
                }
                results.push({
                  configId: config.id,
                  condition,
                  planId: payload.planId,
                  width: variant.width,
                  height: variant.height,
                  elapsedMs: Math.round(performance.now() - planStartedAt),
                  ...(capture ? { capture } : {}),
                  ...(config.conditional ? { appliedPrep } : {}),
                  entries,
                });
                if (variant.source !== baseBitmap && variant.source instanceof HTMLCanvasElement) {
                  variant.source.width = 1;
                  variant.source.height = 1;
                }
              }
            } finally {
              baseBitmap.close();
            }
          }
        } finally {
          for (const reader of readerCache.values()) await reader.close();
        }
      }
      return results;
    },
    { planPayloads, configs, conditions },
  );
}

function aggregateResults(runs, highConfidenceThreshold) {
  const grouped = new Map();
  for (const run of runs) {
    const key = `${run.configId}::${run.condition}`;
    if (!grouped.has(key)) grouped.set(key, { configId: run.configId, condition: run.condition, entries: [] });
    grouped.get(key).entries.push(...run.entries);
  }
  const summary = {};
  for (const group of grouped.values()) {
    if (!summary[group.configId]) summary[group.configId] = {};
    summary[group.configId][group.condition] = scoreEntries(group.entries, highConfidenceThreshold);
  }
  return summary;
}

function formatCounts(stats) {
  const total = summarizeStats(stats);
  const percent = (value) => (total.total > 0 ? `${((value / total.total) * 100).toFixed(1)}%` : '0.0%');
  return {
    total: total.total,
    exact: total.exact,
    exactRate: percent(total.exact),
    near: total.near,
    wrong: total.wrong,
    blank: total.blank,
    wrongHighConfidence: total.wrongHighConfidence,
    wrongHighConfidenceRate: percent(total.wrongHighConfidence),
    highConfidence: total.highConfidence,
    highConfidenceCorrect: total.highConfidenceCorrect,
  };
}

function printStatsTable(title, rows) {
  console.log(`\n${title}`);
  console.log(
    'label                  field      total exact near wrong blank wrongHC hiConf hiCorrect',
  );
  for (const row of rows) {
    const stats = row.stats;
    for (const kind of KINDS) {
      const bucket = stats[kind];
      console.log(
        `${row.label.padEnd(22)} ${kind.padEnd(9)} ${String(bucket.total).padStart(5)} ${String(bucket.exact).padStart(5)} ${String(bucket.near).padStart(4)} ${String(bucket.wrong).padStart(5)} ${String(bucket.blank).padStart(5)} ${String(bucket.wrongHighConfidence).padStart(7)} ${String(bucket.highConfidence).padStart(6)} ${String(bucket.highConfidenceCorrect).padStart(9)}`,
      );
    }
    const total = formatCounts(stats);
    console.log(
      `${row.label.padEnd(22)} ${'TOTAL'.padEnd(9)} ${String(total.total).padStart(5)} ${String(total.exact).padStart(5)} (${total.exactRate}) near=${total.near} wrong=${total.wrong} blank=${total.blank} wrongHC=${total.wrongHighConfidence} (${total.wrongHighConfidenceRate}) hiConf=${total.highConfidence} hiCorrect=${total.highConfidenceCorrect}`,
    );
  }
}

function chooseConditionDecisions(ablationConfigs, aggregate) {
  const result = {};
  for (const condition of ALL_CONDITIONS) {
    const baselineStats = aggregate.baseline?.[condition];
    if (!baselineStats) continue;
    const baselineExact = exactTotal(baselineStats);
    const baselineWrong = wrongHighConfidenceTotal(baselineStats);
    const decisions = [];
    for (const config of ablationConfigs) {
      if (config.id === 'baseline') continue;
      const stats = aggregate[config.id]?.[condition];
      if (!stats) continue;
      const exact = exactTotal(stats);
      const wrongHighConfidence = wrongHighConfidenceTotal(stats);
      decisions.push({
        id: config.id,
        exact,
        exactDelta: exact - baselineExact,
        wrongHighConfidence,
        wrongHighConfidenceDelta: wrongHighConfidence - baselineWrong,
        helpsWithoutRaisingWrongHC:
          exact > baselineExact && wrongHighConfidence <= baselineWrong,
      });
    }
    result[condition] = {
      baselineExact,
      baselineWrongHighConfidence: baselineWrong,
      decisions,
      helpfulSteps: decisions
        .filter((decision) => decision.helpsWithoutRaisingWrongHC)
        .map((decision) => decision.id),
    };
  }
  return result;
}

function runReadsCorrectly(run, highConfidenceThreshold) {
  const total = summarizeStats(scoreEntries(run.entries, highConfidenceThreshold));
  return total.total > 0 && total.exact === total.total;
}

function evaluateCaptureGate(runs, highConfidenceThreshold) {
  const lightingRuns = runs.filter((run) => run.condition !== ORIGINAL_CONDITION);
  const images = lightingRuns.map((run) => ({
    planId: run.planId,
    condition: run.condition,
    readsCorrectly: runReadsCorrectly(run, highConfidenceThreshold),
    capture: run.capture ?? null,
  }));
  const gateFlags = {
    retakeRecommended: (image) => image.capture?.retakeRecommended === true,
    anyQualityWarning: (image) => (image.capture?.warnings?.length ?? 0) > 0,
    detectedCondition: (image) => Boolean(image.capture?.detectedCondition),
    warningOrCondition: (image) =>
      (image.capture?.warnings?.length ?? 0) > 0 || Boolean(image.capture?.detectedCondition),
  };
  const failing = images.filter((image) => !image.readsCorrectly);
  const passing = images.filter((image) => image.readsCorrectly);
  const gates = {};
  for (const [name, flag] of Object.entries(gateFlags)) {
    const flagged = images.filter(flag);
    const flaggedFailing = flagged.filter((image) => !image.readsCorrectly);
    const flaggedPassing = flagged.filter((image) => image.readsCorrectly);
    const recall = failing.length > 0 ? flaggedFailing.length / failing.length : 0;
    const falseAlarmShare = flagged.length > 0 ? flaggedPassing.length / flagged.length : 0;
    gates[name] = {
      flaggedImages: flagged.length,
      flaggedFailingImages: flaggedFailing.length,
      flaggedPassingImages: flaggedPassing.length,
      recall,
      recallPercent: `${(recall * 100).toFixed(1)}%`,
      falseAlarmShare,
      falseAlarmSharePercent: `${(falseAlarmShare * 100).toFixed(1)}%`,
    };
  }
  return {
    outcomeConfig: 'conditional',
    passingImageDefinition: 'every evaluated ground-truth box for the image is an exact match',
    lightingImageCount: images.length,
    failingImages: failing.length,
    passingImages: passing.length,
    gates,
  };
}

function taskCachePath(configId, condition) {
  const safe = (value) => value.replace(/[^a-zA-Z0-9_-]/g, '_');
  return path.join(DEFAULT_RESULTS_DIR, 'matrix-cache', `${safe(configId)}__${safe(condition)}.json`);
}

async function runMatrixParallel({
  pages,
  planPayloads,
  configs,
  conditions,
  resume,
  planIds,
  entryCount,
}) {
  const cacheDir = path.join(DEFAULT_RESULTS_DIR, 'matrix-cache');
  mkdirSync(cacheDir, { recursive: true });
  const tasks = [];
  for (const condition of conditions) {
    for (const config of configs) tasks.push({ config, condition });
  }
  const taskResults = new Map();
  let nextTask = 0;
  const runWorker = async (page) => {
    for (;;) {
      const index = nextTask;
      nextTask += 1;
      if (index >= tasks.length) return;
      const { config, condition } = tasks[index];
      const cachePath = taskCachePath(config.id, condition);
      if (resume && existsSync(cachePath)) {
        try {
          const cached = JSON.parse(readFileSync(cachePath, 'utf8'));
          const ids = cached.planIds ?? [];
          const samePlanIds =
            Array.isArray(ids) &&
            ids.length === planIds.length &&
            ids.every((id, idIndex) => id === planIds[idIndex]);
          if (cached.entryCount === entryCount && samePlanIds && Array.isArray(cached.runs)) {
            taskResults.set(`${config.id}::${condition}`, cached.runs);
            console.log(`  [${index + 1}/${tasks.length}] ${config.id} / ${condition} (cached)`);
            continue;
          }
        } catch {
          // Ignore a damaged local cache entry and re-run the task.
        }
      }
      const startedAt = Date.now();
      const runs = await runBatch(page, {
        planPayloads,
        configs: [config],
        conditions: [condition],
      });
      const payload = { configId: config.id, condition, planIds, entryCount, runs };
      writeFileSync(cachePath, JSON.stringify(payload));
      taskResults.set(`${config.id}::${condition}`, runs);
      console.log(
        `  [${index + 1}/${tasks.length}] ${config.id} / ${condition} done in ${((Date.now() - startedAt) / 1000).toFixed(1)}s`,
      );
    }
  };
  await Promise.all(pages.map((page) => runWorker(page)));
  const ordered = [];
  for (const condition of conditions) {
    for (const config of configs) ordered.push(...(taskResults.get(`${config.id}::${condition}`) ?? []));
  }
  return ordered;
}

function printBearingNotice() {
  console.log('\nPer-field counts are counts of evaluated label boxes.');
  console.log('near = within 1% for distance/area or within 1° for bearings.');
  console.log(`wrongHC = non-exact, non-blank reading with confidence >= ${HIGH_CONFIDENCE_THRESHOLD}%.`);
  console.log('hiConf = non-blank readings at or above the confidence threshold; hiCorrect = exact ones.');
}

async function main() {
  const options = parseArgs(process.argv.slice(2));
  if (options.help) {
    console.log(
      'Usage: node scripts/ocr-eval.mjs [--ids=1,8] [--conditions=original,bright] [--skip-ablation] [--skip-lighting] [--skip-real-photos] [--photo-set=dir] [--matrix-only] [--resume] [--workers=4] [--out=filename.json] [--plans-dir=dir]',
    );
    return;
  }
  const truthPath = requireScratchFile(options.truth, 'Ground truth');
  const positionsPath = requireScratchFile(options.positions, 'Ground-truth positions');
  const truth = JSON.parse(readFileSync(truthPath, 'utf8'));
  const positions = JSON.parse(readFileSync(positionsPath, 'utf8'));
  const planPayloads = selectPlans(options, truth, positions);
  const photoSet =
    options.matrixOnly || options.skipRealPhotos ? null : loadRealPhotoSet(options.photoSet);
  const outputPath = resolveOutputPath(options);
  mkdirSync(path.dirname(outputPath), { recursive: true });

  const allowedConditions = ALL_CONDITIONS;
  const conditions = options.conditions ?? (options.skipLighting ? [ORIGINAL_CONDITION] : allowedConditions);
  for (const condition of conditions) {
    if (!allowedConditions.includes(condition)) {
      throw new Error(`Unknown condition "${condition}". Use: ${allowedConditions.join(', ')}`);
    }
  }
  if (planPayloads.some((payload) => payload.entries.length === 0)) {
    throw new Error('At least one selected plan has no ground-truth boxes.');
  }

  const startedAt = Date.now();
  const { server, baseUrl } = await startLocalServer();
  const browser = await launchBrowser();
  const pages = [];
  for (let index = 0; index < options.workers; index += 1) {
    const workerPage = await browser.newPage({ viewport: { width: 1200, height: 800 } });
    workerPage.setDefaultTimeout(900000);
    workerPage.on('pageerror', (error) => console.log('PAGEERROR', error.message));
    workerPage.on('console', (message) => {
      if (message.type() !== 'error') return;
      const text = message.text();
      // Tesseract's WASM core reports non-fatal model diagnostics through
      // console.error even when the local read succeeds.
      if (/^Detected \d+ diacritics$/.test(text.trim())) return;
      console.log('CONSOLE', text.slice(0, 300));
    });
    pages.push(workerPage);
  }
  const page = pages[0];

  const result = {
    generatedAt: new Date().toISOString(),
    highConfidenceThreshold: options.highConfidence,
    planCount: planPayloads.length,
    planIds: planPayloads.map((payload) => payload.planId),
    entryCount: planPayloads.reduce((sum, payload) => sum + payload.entries.length, 0),
    conditions,
    ablation: [],
    adopted: null,
    conditional: null,
    lighting: null,
    captureGate: null,
    realPhotos: null,
    aggregate: {},
    details: {},
  };

  try {
    await Promise.all(pages.map((workerPage) => workerPage.goto(baseUrl, { waitUntil: 'networkidle' })));

    const ablationConfigs = buildAblationConfigs();
    let runs = [];
    if (!options.skipAblation) {
      const matrixConditions = options.skipLighting ? [ORIGINAL_CONDITION] : conditions;
      console.log(
        `Running ablation matrix: ${ablationConfigs.length} configs x ${matrixConditions.join(', ')} x ${planPayloads.length} plans (${result.entryCount} boxes per condition), workers=${options.workers}...`,
      );
      runs = await runMatrixParallel({
        pages,
        planPayloads,
        configs: ablationConfigs,
        conditions: matrixConditions,
        resume: options.resume,
        planIds: result.planIds,
        entryCount: result.entryCount,
      });
      const aggregate = aggregateResults(runs, options.highConfidence);
      result.aggregate.ablation = aggregate;
      result.details.ablation = runs;
      result.aggregate.conditionDecisions = chooseConditionDecisions(ablationConfigs, aggregate);
      const originalCondition = aggregate.baseline?.[ORIGINAL_CONDITION] ? ORIGINAL_CONDITION : matrixConditions[0];
      const ablationStatsByConfig = Object.fromEntries(
        ablationConfigs.map((config) => [config.id, aggregate[config.id][originalCondition]]),
      );
      const chosen = chooseAdoptedConfig(ablationConfigs, ablationStatsByConfig);
      result.ablation = chosen.decisions;
      result.adopted = chosen;
      result.aggregate.ablationDecisions = chosen.decisions;
      console.log(`\nAblation decisions (vs baseline, condition=${originalCondition}):`);
      for (const decision of chosen.decisions) {
        console.log(
          `  ${decision.id}: exact ${decision.exactDelta >= 0 ? '+' : ''}${decision.exactDelta}, wrongHC ${decision.wrongHighConfidenceDelta >= 0 ? '+' : ''}${decision.wrongHighConfidenceDelta} -> ${decision.kept ? 'KEEP' : 'DROP'}`,
        );
      }
      console.log(`Retained prep steps: ${chosen.keptIds.length > 0 ? chosen.keptIds.join(', ') : '(none)'}`);
      if (chosen.toneChoice) console.log(`Tone choice: ${chosen.toneChoice}`);
      for (const condition of matrixConditions) {
        const conditionDecision = result.aggregate.conditionDecisions[condition];
        console.log(
          `  condition ${condition}: ${conditionDecision.helpfulSteps.length > 0 ? conditionDecision.helpfulSteps.join(', ') : '(no step helps without raising wrongHC)'}`,
        );
      }
    } else {
      result.adopted = { id: 'default', label: 'App default prep pipeline', prep: null, keptIds: [] };
    }

    const adoptedPrep = result.adopted?.prep ?? buildOffPrep();
    const adoptedConfig = {
      id: result.adopted?.keptIds?.length > 0 ? 'adopted' : 'default',
      prep: adoptedPrep,
    };

    if (options.matrixOnly) {
      // Matrix-only run for examining per-condition ablations before running
      // any conditional or adopted pipeline choices.
    } else {
      if (!options.skipLighting) {
        const lightingConditions = conditions.filter(
          (condition) => condition !== ORIGINAL_CONDITION,
        );
        const conditionList = [ORIGINAL_CONDITION, ...lightingConditions];
        if (
          !options.skipAblation &&
          result.adopted?.keptIds?.length === 0 &&
          result.aggregate.ablation?.baseline
        ) {
          // The default all-off reader equals the baseline ablation, so reuse
          // its cached stats instead of running the same matrix again.
          const baselineAggregate = {};
          for (const condition of conditionList) {
            if (result.aggregate.ablation.baseline[condition]) {
              baselineAggregate[condition] = result.aggregate.ablation.baseline[condition];
            }
          }
          result.aggregate.lighting = { baseline: baselineAggregate };
          result.details.lighting = (result.details.ablation ?? []).filter(
            (run) => run.configId === 'baseline' && conditionList.includes(run.condition),
          );
          result.lighting = { configId: 'baseline', conditions: conditionList };
        } else {
          console.log(
            `Running lighting set with adopted prep (${JSON.stringify(adoptedPrep)}): ${conditionList.join(', ')}...`,
          );
          const lightingRuns = await runBatch(page, {
            planPayloads,
            configs: [adoptedConfig],
            conditions: conditionList,
          });
          const aggregate = aggregateResults(lightingRuns, options.highConfidence);
          result.aggregate.lighting = aggregate;
          result.details.lighting = lightingRuns;
          result.lighting = { configId: adoptedConfig.id, conditions: conditionList };
        }
      } else if (result.aggregate.ablation && result.adopted?.keptIds?.length > 0) {
        console.log('Running adopted combined prep on the original condition...');
        const runsAdopted = await runBatch(page, {
          planPayloads,
          configs: [adoptedConfig],
          conditions: [ORIGINAL_CONDITION],
        });
        const aggregate = aggregateResults(runsAdopted, options.highConfidence);
        result.aggregate.adoptedOriginal = aggregate;
        result.details.adoptedOriginal = runsAdopted;
      }

      const conditionalConfig = buildConditionalConfig();
      console.log(
        `Running capture-conditioned prep on conditions: ${conditions.join(', ')} (workers=${options.workers})...`,
      );
      const conditionalRuns = await runMatrixParallel({
        pages,
        planPayloads,
        configs: [conditionalConfig],
        conditions,
        resume: options.resume,
        planIds: result.planIds,
        entryCount: result.entryCount,
      });
      const conditionalAggregate = aggregateResults(conditionalRuns, options.highConfidence);
      result.aggregate.conditional = conditionalAggregate;
      result.details.conditional = conditionalRuns;
      result.conditional = {
        id: 'conditional',
        label: conditionalConfig.label,
        conditions,
        rules: result.aggregate.conditionDecisions
          ? buildConditionalRules(result.aggregate.conditionDecisions)
          : null,
      };
      const lightingConditionSet = new Set(
        conditions.filter((condition) => condition !== ORIGINAL_CONDITION),
      );
      if (lightingConditionSet.size > 0) {
        result.captureGate = evaluateCaptureGate(
          conditionalRuns.filter((run) => lightingConditionSet.has(run.condition)),
          options.highConfidence,
        );
      }
    }

    if (photoSet) {
      console.log(
        `Running real-photo test set: ${photoSet.photos.length} local camera-simulated printed sheets (baseline and conditional)...`,
      );
      const photoConfigs = [
        { id: 'baseline', prep: buildOffPrep() },
        buildConditionalConfig(),
      ];
      const photoRuns = await runBatch(page, {
        planPayloads: photoSet.photos,
        configs: photoConfigs,
        conditions: [ORIGINAL_CONDITION],
      });
      const photoAggregate = aggregateResults(photoRuns, options.highConfidence);
      const conditionById = new Map(
        photoSet.photos.map((photo) => [photo.planId, photo.condition]),
      );
      const summarizePhotoConfig = (configId) => {
        const entriesByCondition = new Map();
        for (const run of photoRuns) {
          if (run.configId !== configId) continue;
          const condition = conditionById.get(run.planId) ?? 'unknown';
          if (!entriesByCondition.has(condition)) entriesByCondition.set(condition, []);
          entriesByCondition.get(condition).push(...run.entries);
        }
        return {
          overall: photoAggregate[configId]?.[ORIGINAL_CONDITION] ?? emptyStats(),
          byCondition: Object.fromEntries(
            [...entriesByCondition.entries()].map(([condition, entries]) => [
              condition,
              scoreEntries(entries, options.highConfidence),
            ]),
          ),
        };
      };
      const detectedConditions = {};
      for (const run of photoRuns) {
        if (run.configId !== 'conditional') continue;
        const condition = run.capture?.detectedCondition ?? 'none';
        detectedConditions[condition] = (detectedConditions[condition] ?? 0) + 1;
      }
      result.realPhotos = {
        photoCount: photoSet.photos.length,
        entryCount: photoSet.photos.reduce((sum, photo) => sum + photo.entries.length, 0),
        configs: ['baseline', 'conditional'],
        conditions: [...new Set(photoSet.photos.map((photo) => photo.condition))],
        detectedConditions,
      };
      result.aggregate.realPhotos = {
        baseline: summarizePhotoConfig('baseline'),
        conditional: summarizePhotoConfig('conditional'),
      };
      result.details.realPhotos = photoRuns;
    }
  } finally {
    await Promise.all(pages.map((workerPage) => workerPage.close().catch(() => undefined)));
    await browser.close().catch(() => undefined);
    await server.close().catch(() => undefined);
  }

  result.elapsedMs = Date.now() - startedAt;
  writeFileSync(outputPath, JSON.stringify(result, null, 2));
  console.log(`\nSaved local detailed results to ${path.relative(ROOT, outputPath)}`);
  console.log(
    `Plans: ${result.planCount}; boxes: ${result.entryCount}; elapsed: ${(result.elapsedMs / 1000).toFixed(1)}s`,
  );

  if (result.aggregate.ablation) {
    const configs = buildAblationConfigs();
    const matrixConditions = result.conditions.filter((condition) =>
      result.aggregate.ablation.baseline?.[condition],
    );
    const firstCondition = matrixConditions[0] ?? ORIGINAL_CONDITION;
    printStatsTable(
      `Ablation - ${firstCondition} condition`,
      configs.map((config) => ({
        label: config.label,
        stats: result.aggregate.ablation[config.id]?.[firstCondition] ?? emptyStats(),
      })),
    );
    for (const condition of matrixConditions.slice(1)) {
      printStatsTable(
        `Ablation - ${condition} condition`,
        configs.map((config) => ({
          label: config.label,
          stats: result.aggregate.ablation[config.id]?.[condition] ?? emptyStats(),
        })),
      );
    }
  }
  if (result.aggregate.adoptedOriginal?.adopted) {
    printStatsTable('Adopted combined steps — original condition', [
      { label: 'Adopted combined', stats: result.aggregate.adoptedOriginal.adopted[ORIGINAL_CONDITION] },
    ]);
  }
  if (result.aggregate.lighting) {
    const lighting = result.aggregate.lighting;
    const configId = Object.keys(lighting)[0];
    if (configId) {
      printStatsTable('Lighting set - default reader', [
        ...(lighting[configId]?.[ORIGINAL_CONDITION]
          ? [{ label: 'original', stats: lighting[configId][ORIGINAL_CONDITION] }]
          : []),
        ...LIGHTING_CONDITIONS.filter((condition) => lighting[configId]?.[condition]).map(
          (condition) => ({ label: condition, stats: lighting[configId][condition] }),
        ),
      ]);
    }
  }
  if (result.aggregate.conditional) {
    const conditional = result.aggregate.conditional.conditional ?? {};
    printStatsTable(
      'Capture-conditioned prep - by condition',
      result.conditions
        .filter((condition) => conditional[condition])
        .map((condition) => ({ label: condition, stats: conditional[condition] })),
    );
  }
  if (result.captureGate) {
    console.log('\nCapture gate - lighting set');
    console.log(
      `  images=${result.captureGate.lightingImageCount}, failing=${result.captureGate.failingImages}, passing=${result.captureGate.passingImages} (${result.captureGate.passingImageDefinition})`,
    );
    console.log('  gate                   flagged failing flagged-correct recall false-alarm');
    for (const [name, gate] of Object.entries(result.captureGate.gates)) {
      console.log(
        `  ${name.padEnd(22)} ${String(gate.flaggedImages).padStart(7)} ${String(gate.flaggedFailingImages).padStart(7)} ${String(gate.flaggedPassingImages).padStart(14)} ${gate.recallPercent.padStart(6)} ${gate.falseAlarmSharePercent.padStart(11)}`,
      );
    }
  }
  if (result.aggregate.realPhotos) {
    for (const configId of ['baseline', 'conditional']) {
      const config = result.aggregate.realPhotos[configId];
      if (!config) continue;
      printStatsTable(`Real-photo test set - ${configId} (separate)`, [
        { label: 'overall', stats: config.overall },
        ...Object.entries(config.byCondition).map(([condition, stats]) => ({
          label: `photo:${condition}`,
          stats,
        })),
      ]);
    }
    if (result.realPhotos?.detectedConditions) {
      console.log(
        `Real-photo detected conditions: ${Object.entries(result.realPhotos.detectedConditions)
          .map(([condition, count]) => `${condition}=${count}`)
          .join(', ')}`,
      );
    }
  }
  printBearingNotice();
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
});
