import {
  findCandidates,
  inferUnit,
  scoreCandidates,
  type OcrLine,
  type ReadingCandidate,
} from '../../../domain/survey/import/candidates';
import { createCanvas, context2d, enhanceContrast } from './canvas';
import {
  abortError,
  loadOcrEngine,
  spawnOcrWorker,
  throwIfAborted,
  withAbort,
  type OcrLoggerMessage,
  type ReadProgress,
  type TesseractBlock,
  type WorkerLike,
} from './ocr-engine';

export type { ReadProgress } from './ocr-engine';

/**
 * Local, on-device whole-page OCR for survey plan photos.
 *
 * The crop reader is the primary route (`crop-ocr.ts`); this whole-page pass is
 * kept as an explicitly experimental fallback. Both run in a Web Worker using
 * engine files served from this app (public/ocr, generated at install time), so
 * the photo never leaves the device.
 */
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
/** Stop after the upright pass when the plan clearly read well. */
const GOOD_SCORE = 4.2;
const GOOD_STRONG_MATCHES = 3;

const ORIENTATION_ORDER = [0, 90, 270, 180] as const;
type Orientation = (typeof ORIENTATION_ORDER)[number];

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

  const TesseractModule = await loadOcrEngine(signal);
  const { PSM } = TesseractModule;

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
    worker = await spawnOcrWorker(TesseractModule, signal, (message: OcrLoggerMessage) => {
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
    });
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
