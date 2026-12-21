import {
  findCandidates,
  inferUnit,
  scoreCandidates,
  type OcrLine,
  type ReadingCandidate,
} from '../../../domain/survey/import/candidates';

/**
 * Local, on-device OCR for survey plan photos.
 *
 * Tesseract.js runs in a Web Worker; the engine files are served from this app
 * (public/ocr, generated at install time), so neither the photo nor a request
 * carrying it ever leaves the device. The worker is created lazily and torn
 * down after each read.
 */
export type ReadPhase = 'preparing' | 'engine' | 'reading';

export interface ReadProgress {
  phase: ReadPhase;
  message: string;
  /** 0..1 within the current phase when known. */
  progress: number | null;
}

export interface PlanReadResult {
  candidates: ReadingCandidate[];
  rotationDeg: 0 | 90 | 180 | 270;
  width: number;
  height: number;
  unitGuess: 'm' | 'ft' | null;
  /** True when no orientation produced any candidate — the UI should say so plainly. */
  empty: boolean;
}

export interface ReadPlanOptions {
  signal?: AbortSignal;
  onProgress?: (progress: ReadProgress) => void;
}

const OCR_MAX_DIMENSION = 2600;
const OCR_UPSCALE_TARGET = 1500;
const OCR_MAX_UPSCALE = 2;
const LOW_DYNAMIC_RANGE = 120;
/** Stop after the upright pass when the plan clearly read well. */
const GOOD_SCORE = 4.2;
const GOOD_STRONG_MATCHES = 3;

const ORIENTATION_ORDER = [0, 90, 270, 180] as const;
type Orientation = (typeof ORIENTATION_ORDER)[number];

function abortError(): Error {
  const error = new Error('Reading was cancelled.');
  error.name = 'AbortError';
  return error;
}

function throwIfAborted(signal?: AbortSignal): void {
  if (signal?.aborted) throw abortError();
}

function assetUrl(path: string): string {
  const base = import.meta.env.BASE_URL || '/';
  const normalizedBase = base.endsWith('/') ? base : `${base}/`;
  return `${normalizedBase}${path.replace(/^\//, '')}`;
}

const REQUIRED_OCR_ASSETS = [
  'ocr/worker.min.js',
  'ocr/lang/eng.traineddata.gz',
  'ocr/core/tesseract-core-relaxedsimd-lstm.wasm.js',
  'ocr/core/tesseract-core-simd-lstm.wasm.js',
  'ocr/core/tesseract-core-lstm.wasm.js',
] as const;

/**
 * Fail with setup instructions instead of a vague OCR error when the gitignored
 * public/ocr files were not generated. Only local same-origin HEAD checks run.
 */
async function assertOcrAssetsAvailable(): Promise<void> {
  const checks = await Promise.all(
    REQUIRED_OCR_ASSETS.map(async (path) => {
      try {
        const response = await fetch(assetUrl(path), { method: 'HEAD', cache: 'no-store' });
        return response.ok;
      } catch {
        return false;
      }
    }),
  );
  if (checks.every(Boolean)) return;
  throw new Error(
    'Local photo-reader files are missing. Run `npm run postinstall` (or `node scripts/vendor-ocr-assets.mjs`), then reload this page. Nothing was uploaded.',
  );
}

function createCanvas(width: number, height: number): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(width));
  canvas.height = Math.max(1, Math.round(height));
  return canvas;
}

function context2d(canvas: HTMLCanvasElement): CanvasRenderingContext2D {
  const context = canvas.getContext('2d', { willReadFrequently: true });
  if (!context) throw new Error('This browser cannot prepare images for reading.');
  return context;
}

/** Grayscale + percentile contrast stretch so pencil lines and faint print separate. */
function enhanceContrast(canvas: HTMLCanvasElement): void {
  const context = context2d(canvas);
  const image = context.getImageData(0, 0, canvas.width, canvas.height);
  const data = image.data;
  const histogram = new Uint32Array(256);
  let samples = 0;
  for (let i = 0; i < data.length; i += 16) {
    const r = data[i]!;
    const g = data[i + 1]!;
    const b = data[i + 2]!;
    const gray = Math.round(0.299 * r + 0.587 * g + 0.114 * b);
    data[i] = gray;
    data[i + 1] = gray;
    data[i + 2] = gray;
    histogram[gray]! += 1;
    samples += 1;
  }
  if (samples === 0) return;

  const lowTarget = samples * 0.02;
  const highTarget = samples * 0.98;
  let cumulative = 0;
  let low = 0;
  let high = 255;
  for (let value = 0; value < 256; value += 1) {
    cumulative += histogram[value]!;
    if (cumulative >= lowTarget) {
      low = value;
      break;
    }
  }
  cumulative = 0;
  for (let value = 0; value < 256; value += 1) {
    cumulative += histogram[value]!;
    if (cumulative >= highTarget) {
      high = value;
      break;
    }
  }
  if (high - low < LOW_DYNAMIC_RANGE) {
    const lowStretch = Math.max(0, low - 12);
    const highStretch = Math.min(255, high + 12);
    const span = Math.max(1, highStretch - lowStretch);
    for (let i = 0; i < data.length; i += 4) {
      const stretched = Math.round(((data[i]! - lowStretch) / span) * 255);
      const clamped = Math.max(0, Math.min(255, stretched));
      data[i] = clamped;
      data[i + 1] = clamped;
      data[i + 2] = clamped;
    }
  } else if (low > 20 || high < 235) {
    // Gentle stretch even for normal range photos.
    const lowStretch = Math.max(0, low - 8);
    const highStretch = Math.min(255, high + 8);
    const span = Math.max(1, highStretch - lowStretch);
    for (let i = 0; i < data.length; i += 4) {
      const stretched = Math.round(((data[i]! - lowStretch) / span) * 255);
      const clamped = Math.max(0, Math.min(255, stretched));
      data[i] = clamped;
      data[i + 1] = clamped;
      data[i + 2] = clamped;
    }
  }
  context.putImageData(image, 0, 0);
}

function orientCanvas(source: HTMLCanvasElement, orientation: Orientation): HTMLCanvasElement {
  if (orientation === 0) return source;
  const radians = (orientation * Math.PI) / 180;
  const swapped = orientation === 90 || orientation === 270;
  const target = createCanvas(
    swapped ? source.height : source.width,
    swapped ? source.width : source.height,
  );
  const context = context2d(target);
  // Positive canvas rotation is clockwise, matching our orientation labels.
  context.translate(target.width / 2, target.height / 2);
  context.rotate(radians);
  context.drawImage(source, -source.width / 2, -source.height / 2);
  return target;
}

/** Map a normalised box on the rotated OCR canvas back to the original upright image. */
export function unrotateNormalizedBox(
  box: { x0: number; y0: number; x1: number; y1: number },
  orientation: Orientation,
): { x0: number; y0: number; x1: number; y1: number } {
  const clamp = (value: number) => Math.max(0, Math.min(1, value));
  switch (orientation) {
    case 90:
      // Original (u,v) appeared at (1-v, u) on the clockwise-rotated canvas.
      return {
        x0: clamp(box.y0),
        y0: clamp(1 - box.x1),
        x1: clamp(box.y1),
        y1: clamp(1 - box.x0),
      };
    case 270:
      // Original (u,v) appeared at (v, 1-u) on the counter-clockwise-rotated canvas.
      return {
        x0: clamp(1 - box.y1),
        y0: clamp(box.x0),
        x1: clamp(1 - box.y0),
        y1: clamp(box.x1),
      };
    case 180:
      return {
        x0: clamp(1 - box.x1),
        y0: clamp(1 - box.y1),
        x1: clamp(1 - box.x0),
        y1: clamp(1 - box.y0),
      };
    default:
      return { x0: clamp(box.x0), y0: clamp(box.y0), x1: clamp(box.x1), y1: clamp(box.y1) };
  }
}

interface TesseractBbox {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
}

interface TesseractLine {
  text: string;
  confidence: number;
  bbox: TesseractBbox;
}

interface TesseractBlock {
  paragraphs?: Array<{ lines?: TesseractLine[] }>;
}

function extractLines(
  blocks: TesseractBlock[] | null | undefined,
  canvasWidth: number,
  canvasHeight: number,
  orientation: Orientation,
): OcrLine[] {
  const lines: OcrLine[] = [];
  for (const block of blocks ?? []) {
    for (const paragraph of block.paragraphs ?? []) {
      for (const line of paragraph.lines ?? []) {
        const text = (line.text ?? '').replace(/\s+/g, ' ').trim();
        if (!text) continue;
        const rawBox = {
          x0: line.bbox.x0 / canvasWidth,
          y0: line.bbox.y0 / canvasHeight,
          x1: line.bbox.x1 / canvasWidth,
          y1: line.bbox.y1 / canvasHeight,
        };
        const bbox = unrotateNormalizedBox(rawBox, orientation);
        lines.push({
          text,
          confidence: Number.isFinite(line.confidence) ? line.confidence : 0,
          bbox,
        });
      }
    }
  }
  return lines;
}

function withAbort<T>(promise: Promise<T>, signal?: AbortSignal): Promise<T> {
  if (!signal) return promise;
  return new Promise<T>((resolve, reject) => {
    if (signal.aborted) {
      reject(abortError());
      return;
    }
    const onAbort = () => reject(abortError());
    signal.addEventListener('abort', onAbort, { once: true });
    promise.then(
      (value) => {
        signal.removeEventListener('abort', onAbort);
        resolve(value);
      },
      (error: unknown) => {
        signal.removeEventListener('abort', onAbort);
        reject(error instanceof Error ? error : new Error(String(error)));
      },
    );
  });
}

interface PassResult {
  orientation: Orientation;
  lines: OcrLine[];
  candidates: ReadingCandidate[];
  score: number;
  strongMatches: number;
  bearingCount: number;
}

function judgePass(orientation: Orientation, lines: OcrLine[]): PassResult {
  const candidates = findCandidates(lines);
  const strong = candidates.filter((c) => c.kind !== 'unit' && c.confidence >= 45);
  return {
    orientation,
    lines,
    candidates,
    score: scoreCandidates(candidates),
    strongMatches: strong.length,
    bearingCount: candidates.filter((c) => c.kind === 'bearing').length,
  };
}

function passLooksGood(pass: PassResult): boolean {
  return (
    pass.score >= GOOD_SCORE &&
    pass.strongMatches >= GOOD_STRONG_MATCHES &&
    (pass.bearingCount > 0 || pass.strongMatches >= 4)
  );
}

function betterPass(a: PassResult, b: PassResult): PassResult {
  if (b.score !== a.score) return b.score > a.score ? b : a;
  if (b.strongMatches !== a.strongMatches) return b.strongMatches > a.strongMatches ? b : a;
  return a;
}

interface WorkerLike {
  setParameters: (params: Record<string, string>) => Promise<unknown>;
  recognize: (
    image: HTMLCanvasElement,
    options: Record<string, unknown>,
    output: Record<string, boolean>,
  ) => Promise<{ data: { blocks?: TesseractBlock[] | null } }>;
  terminate: () => Promise<unknown>;
}

/**
 * Read a plan photo on this device.
 *
 * Tries upright first and falls back to the other quarter turns only when the
 * upright pass looks weak, so a normal plan does not pay for four OCR passes.
 */
export async function readPlanFromBitmap(
  bitmap: ImageBitmap,
  options: ReadPlanOptions = {},
): Promise<PlanReadResult> {
  const { signal, onProgress } = options;
  throwIfAborted(signal);
  onProgress?.({ phase: 'preparing', message: 'Preparing your photo on this device…', progress: null });

  const originalWidth = bitmap.width;
  const originalHeight = bitmap.height;
  if (originalWidth < 8 || originalHeight < 8) {
    throw new Error('That image is too small to read. Try a sharper photo of the plan.');
  }

  const longest = Math.max(originalWidth, originalHeight);
  const scale =
    longest < OCR_UPSCALE_TARGET
      ? Math.min(OCR_MAX_UPSCALE, OCR_UPSCALE_TARGET / longest)
      : Math.min(1, OCR_MAX_DIMENSION / longest);
  const workWidth = Math.max(1, Math.round(originalWidth * scale));
  const workHeight = Math.max(1, Math.round(originalHeight * scale));

  // Draw with `imageOrientation` already applied by createImageBitmap; the
  // upright base canvas is grayscale + contrast-stretched once.
  const base = createCanvas(workWidth, workHeight);
  const baseContext = context2d(base);
  baseContext.fillStyle = '#ffffff';
  baseContext.fillRect(0, 0, workWidth, workHeight);
  baseContext.imageSmoothingEnabled = true;
  baseContext.imageSmoothingQuality = 'high';
  baseContext.drawImage(bitmap, 0, 0, workWidth, workHeight);
  enhanceContrast(base);

  onProgress?.({ phase: 'engine', message: 'Starting the on-device reader…', progress: 0 });
  throwIfAborted(signal);

  await assertOcrAssetsAvailable();
  throwIfAborted(signal);

  let TesseractModule: typeof import('tesseract.js');
  try {
    const imported = await import('tesseract.js');
    TesseractModule = imported.default ?? (imported as unknown as typeof import('tesseract.js'));
  } catch {
    throw new Error('The on-device reader failed to load. Check your connection to this app and try again.');
  }
  const { createWorker, OEM, PSM } = TesseractModule;

  let worker: WorkerLike | null = null;
  let aborted = false;
  const onAbort = () => {
    aborted = true;
    if (worker) void worker.terminate().catch(() => undefined);
  };
  signal?.addEventListener('abort', onAbort, { once: true });

  let passNumber = 0;
  const totalPassesHint = ORIENTATION_ORDER.length;
  try {
    worker = (await withAbort(
      createWorker('eng', OEM.LSTM_ONLY, {
        workerPath: assetUrl('ocr/worker.min.js'),
        corePath: assetUrl('ocr/core'),
        langPath: assetUrl('ocr/lang'),
        cacheMethod: 'none',
        gzip: true,
        logger: (message: { status?: string; progress?: number }) => {
          if (aborted) return;
          if (message.status === 'recognizing text') {
            onProgress?.({
              phase: 'reading',
              message:
                passNumber <= 1
                  ? 'Finding numbers and bearings on the photo…'
                  : 'Trying another orientation…',
              progress: typeof message.progress === 'number' ? message.progress : null,
            });
          } else if (typeof message.status === 'string' && message.status !== 'loading tesseract core') {
            onProgress?.({
              phase: 'engine',
              message: 'Starting the on-device reader…',
              progress: typeof message.progress === 'number' ? message.progress : null,
            });
          }
        },
      }),
      signal,
    )) as unknown as WorkerLike;
    throwIfAborted(signal);

    await withAbort(
      worker.setParameters({ tessedit_pageseg_mode: PSM.SPARSE_TEXT, user_defined_dpi: '300' }),
      signal,
    );

    let best: PassResult | null = null;
    for (let index = 0; index < ORIENTATION_ORDER.length; index += 1) {
      const orientation = ORIENTATION_ORDER[index]!;
      if (index > 0 && best && passLooksGood(best)) break;
      passNumber = index + 1;
      if (index > 0) {
        onProgress?.({
          phase: 'reading',
          message: `Trying another orientation (pass ${index + 1} of up to ${totalPassesHint})…`,
          progress: 0,
        });
      }
      const oriented = orientCanvas(base, orientation);
      const result = await withAbort(
        worker.recognize(oriented, { rotateAuto: false }, { blocks: true }),
        signal,
      );
      throwIfAborted(signal);
      const lines = extractLines(result.data.blocks, oriented.width, oriented.height, orientation);
      const pass = judgePass(orientation, lines);
      best = best ? betterPass(best, pass) : pass;
    }

    if (!best) {
      return {
        candidates: [],
        rotationDeg: 0,
        width: originalWidth,
        height: originalHeight,
        unitGuess: null,
        empty: true,
      };
    }

    return {
      candidates: best.candidates,
      rotationDeg: best.orientation,
      width: originalWidth,
      height: originalHeight,
      unitGuess: inferUnit(best.candidates),
      empty: best.candidates.length === 0,
    };
  } catch (error) {
    if (aborted || signal?.aborted) throw abortError();
    if (error instanceof Error && error.name === 'AbortError') throw error;
    throw new Error(
      'The on-device reader could not finish with this photo. Try a sharper, well-lit image — or type the measurements below.',
    );
  } finally {
    signal?.removeEventListener('abort', onAbort);
    if (worker) {
      try {
        await worker.terminate();
      } catch {
        // Already terminated by abort.
      }
    }
  }
}

/** Image types the reader accepts from the file picker. */
export const ACCEPTED_IMAGE_TYPES = ['image/jpeg', 'image/png', 'image/webp', 'image/bmp'] as const;

export function isAcceptedImage(file: File): boolean {
  if ((ACCEPTED_IMAGE_TYPES as readonly string[]).includes(file.type)) return true;
  return /\.(jpe?g|png|webp|bmp)$/i.test(file.name);
}
