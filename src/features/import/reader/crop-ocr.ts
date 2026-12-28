import {
  anchoringForCropCandidate,
  candidatesForCropPass,
  chooseCropCandidate,
  clampNormalizedBox,
  CROP_WHITELIST,
  cropRotationAngles,
  DEFAULT_CROP_READ_STRATEGY,
  type CropPassReading,
  type CropReadStrategy,
} from '../../../domain/survey/import/crop';
import type { NormalizedBox, ReadingCandidate } from '../../../domain/survey/import/candidates';
import {
  DEFAULT_PREP_PIPELINE,
  detectPageCorners,
  hasNonPerspectivePrepSteps,
  mapBoxThroughPerspective,
  normalizePrepOptions,
  planPagePerspective,
  runPrepPipeline,
  warpPerspective,
  type PageCorners,
  type PerspectiveGeometry,
  type PrepPipelineInput,
  type PrepPipelineOptions,
} from '../../../domain/survey/import/prep';
import {
  canvasToPixelImage,
  createCanvas,
  context2d,
  drawTransformed,
  pixelImageToCanvas,
} from './canvas';
import {
  abortError,
  loadOcrEngine,
  spawnOcrWorker,
  throwIfAborted,
  withAbort,
  type OcrLoggerMessage,
  type ReadProgress,
  type WorkerLike,
} from './ocr-engine';

/**
 * On-device reader for a single owner-selected box.
 *
 * The owner draws or taps around one value; only that crop is sent to the
 * local Tesseract worker. The worker stays warm across boxes in one import so
 * reading the next value is fast. Nothing leaves the browser.
 */
export const CROP_UPSCALE_FACTOR = 5;
const CROP_SOURCE_MARGIN_PX = 2;
const CROP_WHITE_MARGIN_PX = 8;
const CROP_MIN_SIDE_PX = 4;
const CROP_EARLY_STOP_CONFIDENCE = 88;
// With a character whitelist Tesseract can report 0 confidence even when it
// returned clean in-whitelist text. Keep that text as a conservative
// low-confidence candidate instead of silently discarding it.
const CROP_UNSCORED_CONFIDENCE = 45;

export interface CropReadOptions {
  signal?: AbortSignal;
  onProgress?: (progress: ReadProgress) => void;
}

export interface CropReadResult {
  candidate: ReadingCandidate | null;
  rotationDeg: number;
  passes: number;
  rawText: string;
  confidence: number;
}

export interface CropReader {
  read(bitmap: ImageBitmap, box: NormalizedBox, options?: CropReadOptions): Promise<CropReadResult>;
  close(): Promise<void>;
  strategy: CropReadStrategy;
  prep: PrepPipelineOptions;
}

export interface CropReaderOptions {
  strategy?: Partial<CropReadStrategy>;
  prep?: PrepPipelineInput;
}

interface PreparedPage {
  source: CanvasImageSource;
  width: number;
  height: number;
  geometry: PerspectiveGeometry | null;
}

const PAGE_EDGE_TOLERANCE_PX = 2;

export function normalizeCropStrategy(strategy?: Partial<CropReadStrategy>): CropReadStrategy {
  return { ...DEFAULT_CROP_READ_STRATEGY, ...strategy };
}

function cornersFillFrame(corners: PageCorners, width: number, height: number): boolean {
  const near = (value: number, target: number) => Math.abs(value - target) <= PAGE_EDGE_TOLERANCE_PX;
  return (
    near(corners.topLeft.x, 0) &&
    near(corners.topLeft.y, 0) &&
    near(corners.topRight.x, width - 1) &&
    near(corners.topRight.y, 0) &&
    near(corners.bottomRight.x, width - 1) &&
    near(corners.bottomRight.y, height - 1) &&
    near(corners.bottomLeft.x, 0) &&
    near(corners.bottomLeft.y, height - 1)
  );
}

function cropSourceToCanvas(
  source: CanvasImageSource,
  sourceWidth: number,
  sourceHeight: number,
  box: NormalizedBox,
): HTMLCanvasElement {
  const clamped = clampNormalizedBox(box);
  const bw = (clamped.x1 - clamped.x0) * sourceWidth;
  const bh = (clamped.y1 - clamped.y0) * sourceHeight;
  if (bw < 2 || bh < 2) {
    throw new Error('That box is too small to read. Draw a slightly larger box around one number.');
  }
  // Keep only a hair of the source outside the owner's box to preserve glyph
  // edges. Any wider source padding would pull neighbouring labels into the
  // crop, so the reading margin is synthetic white space instead.
  const sx = Math.max(0, Math.floor(clamped.x0 * sourceWidth) - CROP_SOURCE_MARGIN_PX);
  const sy = Math.max(0, Math.floor(clamped.y0 * sourceHeight) - CROP_SOURCE_MARGIN_PX);
  const ex = Math.min(sourceWidth, Math.ceil(clamped.x1 * sourceWidth) + CROP_SOURCE_MARGIN_PX);
  const ey = Math.min(sourceHeight, Math.ceil(clamped.y1 * sourceHeight) + CROP_SOURCE_MARGIN_PX);
  const sw = Math.max(CROP_MIN_SIDE_PX, ex - sx);
  const sh = Math.max(CROP_MIN_SIDE_PX, ey - sy);

  const canvas = createCanvas(sw + CROP_WHITE_MARGIN_PX * 2, sh + CROP_WHITE_MARGIN_PX * 2);
  const context = context2d(canvas);
  context.fillStyle = '#ffffff';
  context.fillRect(0, 0, canvas.width, canvas.height);
  context.imageSmoothingEnabled = true;
  context.imageSmoothingQuality = 'high';
  context.drawImage(
    source,
    sx,
    sy,
    sw,
    sh,
    CROP_WHITE_MARGIN_PX,
    CROP_WHITE_MARGIN_PX,
    sw,
    sh,
  );
  return canvas;
}

function shouldStopAfterPass(pass: CropPassReading): boolean {
  const candidates = candidatesForCropPass(pass);
  if (candidates.length === 0) return false;
  const anchored = candidates.some((candidate) => {
    if (!anchoringForCropCandidate(pass, candidate).anchored) return false;
    if (candidate.kind === 'bearing') {
      const hasQuadrant = /[NS]/i.test(candidate.text) && /[EW]/i.test(candidate.text);
      const hasMinutes = /['′’`]/.test(candidate.text);
      const hasSeconds = /["″”]/.test(candidate.text);
      const hasDegrees = /°/.test(candidate.text);
      if (pass.confidence >= CROP_EARLY_STOP_CONFIDENCE) return hasQuadrant || hasMinutes;
      return hasDegrees && hasMinutes && (hasSeconds || hasQuadrant);
    }
    const digits = candidate.text.replace(/[^\d]/g, '');
    const looksNumeric = digits.length >= 2 && (candidate.text.includes('.') || candidate.text.length >= 3);
    if (!looksNumeric) return false;
    if (pass.confidence >= CROP_EARLY_STOP_CONFIDENCE) return true;
    // A conservative-confidence pass (for example whitelist confidence 0) can
    // still stop at the upright angle when a full decimal read is anchored.
    return pass.confidence >= CROP_UNSCORED_CONFIDENCE && candidate.text.includes('.');
  });
  return anchored;
}

function normalizeReadError(error: unknown, aborted: boolean, signal?: AbortSignal): Error {
  if (aborted || signal?.aborted || (error instanceof Error && error.name === 'AbortError')) {
    return error instanceof Error && error.name === 'AbortError' ? error : abortError();
  }
  if (error instanceof Error && /Local photo-reader files are missing/.test(error.message)) return error;
  return new Error(
    'The on-device reader could not read that box. Try a slightly larger box, zoom in for a sharper crop — or type the value instead.',
  );
}

export function createCropReader(options: CropReaderOptions = {}): CropReader {
  const strategy = normalizeCropStrategy(options.strategy);
  const prep =
    options.prep === undefined ? { ...DEFAULT_PREP_PIPELINE } : normalizePrepOptions(options.prep);
  let worker: WorkerLike | null = null;
  let workerPromise: Promise<WorkerLike> | null = null;
  let disposed = false;
  let abortRequested = false;
  let candidateSequence = 0;
  let progressSink: ((progress: ReadProgress) => void) | null = null;
  let passState = { index: 0, total: 1 };
  let pageCache: { bitmap: ImageBitmap; page: PreparedPage } | null = null;

  const preparePage = (bitmap: ImageBitmap): PreparedPage => {
    if (!prep.perspective) {
      return { source: bitmap, width: bitmap.width, height: bitmap.height, geometry: null };
    }
    if (pageCache?.bitmap === bitmap) return pageCache.page;
    let page: PreparedPage = {
      source: bitmap,
      width: bitmap.width,
      height: bitmap.height,
      geometry: null,
    };
    try {
      const pageCanvas = createCanvas(bitmap.width, bitmap.height);
      context2d(pageCanvas).drawImage(bitmap, 0, 0);
      const pixels = canvasToPixelImage(pageCanvas);
      const corners = prep.corners ?? detectPageCorners(pixels);
      if (corners && !cornersFillFrame(corners, bitmap.width, bitmap.height)) {
        const geometry = planPagePerspective(corners);
        if (geometry) {
          const warped = warpPerspective(pixels, geometry);
          page = {
            source: pixelImageToCanvas(warped),
            width: geometry.width,
            height: geometry.height,
            geometry,
          };
        }
      }
    } catch {
      // If deskew cannot read the page, fall back to the untouched photo.
      page = { source: bitmap, width: bitmap.width, height: bitmap.height, geometry: null };
    }
    pageCache = { bitmap, page };
    return page;
  };

  const terminateWorker = (): void => {
    const current = worker;
    worker = null;
    workerPromise = null;
    if (current) void current.terminate().catch(() => undefined);
  };

  const logger = (message: OcrLoggerMessage): void => {
    if (!progressSink || abortRequested) return;
    if (message.status === 'recognizing text') {
      const fraction = typeof message.progress === 'number' ? message.progress : null;
      progressSink({
        phase: 'reading',
        message:
          passState.total > 1
            ? `Reading the selected box (pass ${passState.index + 1} of ${passState.total})…`
            : 'Reading the selected box…',
        progress:
          fraction === null ? null : Math.max(0, Math.min(1, (passState.index + fraction) / passState.total)),
      });
    } else if (typeof message.status === 'string' && message.status !== 'loading tesseract core') {
      progressSink({
        phase: 'engine',
        message: 'Starting the on-device reader…',
        progress: typeof message.progress === 'number' ? message.progress : null,
      });
    }
  };

  const ensureWorker = async (signal?: AbortSignal): Promise<WorkerLike> => {
    if (worker) return worker;
    if (!workerPromise) {
      workerPromise = (async () => {
        const TesseractModule = await loadOcrEngine(signal);
        const created = await spawnOcrWorker(TesseractModule, signal, logger);
        try {
          await created.setParameters({
            tessedit_pageseg_mode: strategy.singleLine
              ? TesseractModule.PSM.SINGLE_LINE
              : TesseractModule.PSM.SPARSE_TEXT,
            tessedit_char_whitelist: strategy.whitelist ? CROP_WHITELIST : '',
            user_defined_dpi: '300',
          });
        } catch (error) {
          await created.terminate().catch(() => undefined);
          throw error;
        }
        if (abortRequested || disposed) {
          await created.terminate().catch(() => undefined);
          throw abortError();
        }
        worker = created;
        return created;
      })();
    }
    try {
      return await withAbort(workerPromise, signal);
    } catch (error) {
      // A rejected/aborted startup must not leave a half-open worker behind.
      if (!worker) {
        const pending = workerPromise;
        workerPromise = null;
        void pending?.then((created) => created.terminate()).catch(() => undefined);
      }
      throw error;
    }
  };

  const read = async (
    bitmap: ImageBitmap,
    box: NormalizedBox,
    readOptions: CropReadOptions = {},
  ): Promise<CropReadResult> => {
    if (disposed) throw abortError();
    const { signal, onProgress } = readOptions;
    throwIfAborted(signal);
    abortRequested = false;
    progressSink = onProgress ?? null;
    onProgress?.({ phase: 'preparing', message: 'Preparing the selected box on this device…', progress: null });

    let base: HTMLCanvasElement;
    try {
      const preparedPage = preparePage(bitmap);
      const mappedBox = preparedPage.geometry
        ? mapBoxThroughPerspective(box, preparedPage.geometry, bitmap.width, bitmap.height)
        : box;
      base = cropSourceToCanvas(
        preparedPage.source,
        preparedPage.width,
        preparedPage.height,
        mappedBox,
      );
      if (hasNonPerspectivePrepSteps(prep)) {
        const prepared = runPrepPipeline(canvasToPixelImage(base), {
          backgroundFlatten: prep.backgroundFlatten,
          tone: prep.tone,
          upscale: prep.upscale,
          upscaleFactor: prep.upscaleFactor,
        });
        base = pixelImageToCanvas(prepared.image);
      }
    } catch (error) {
      progressSink = null;
      throw error instanceof Error ? error : new Error('That box could not be prepared for reading.');
    }

    const onAbort = () => {
      abortRequested = true;
      terminateWorker();
    };
    signal?.addEventListener('abort', onAbort, { once: true });

    const angles = cropRotationAngles(strategy.rotations);
    const scale = strategy.upscale ? CROP_UPSCALE_FACTOR : 1;
    passState = { index: 0, total: angles.length };
    const passes: CropPassReading[] = [];
    try {
      if (!worker) {
        onProgress?.({ phase: 'engine', message: 'Starting the on-device reader…', progress: 0 });
      }
      const activeWorker = await ensureWorker(signal);
      throwIfAborted(signal);

      for (let index = 0; index < angles.length; index += 1) {
        throwIfAborted(signal);
        passState = { index, total: angles.length };
        const angle = angles[index]!;
        if (angles.length > 1) {
          onProgress?.({
            phase: 'reading',
            message: `Reading the selected box (pass ${index + 1} of ${angles.length})…`,
            progress: index / angles.length,
          });
        } else {
          onProgress?.({ phase: 'reading', message: 'Reading the selected box…', progress: null });
        }
        const transformed = drawTransformed(base, { scale, angleDeg: angle });
        const result = await withAbort(
          activeWorker.recognize(transformed, { rotateAuto: false }, { blocks: false, text: true }),
          signal,
        );
        throwIfAborted(signal);
        const rawText = typeof result.data.text === 'string' ? result.data.text : '';
        const rawConfidence = Number.isFinite(result.data.confidence) ? Number(result.data.confidence) : 0;
        const pass: CropPassReading = {
          text: rawText,
          confidence: rawConfidence <= 0 && rawText.trim() !== '' ? CROP_UNSCORED_CONFIDENCE : rawConfidence,
          rotationDeg: angle,
        };
        passes.push(pass);
        if (shouldStopAfterPass(pass)) break;
      }
    } catch (error) {
      if (abortRequested || signal?.aborted || (error instanceof Error && error.name === 'AbortError')) {
        terminateWorker();
        progressSink = null;
        throw error instanceof Error && error.name === 'AbortError' ? error : abortError();
      }
      terminateWorker();
      progressSink = null;
      throw normalizeReadError(error, false, signal);
    } finally {
      signal?.removeEventListener('abort', onAbort);
    }
    progressSink = null;

    candidateSequence += 1;
    const choice = chooseCropCandidate(passes, box, String(candidateSequence), 'crop');
    const bestPass = choice
      ? passes.find((pass) => pass.rotationDeg === choice.rotationDeg) ?? passes[passes.length - 1]
      : [...passes].sort((a, b) => b.confidence - a.confidence)[0];
    return {
      candidate: choice?.candidate ?? null,
      rotationDeg: choice?.rotationDeg ?? bestPass?.rotationDeg ?? 0,
      passes: passes.length,
      rawText: bestPass?.text ?? '',
      confidence: bestPass?.confidence ?? 0,
    };
  };

  const close = async (): Promise<void> => {
    disposed = true;
    progressSink = null;
    pageCache = null;
    const pending = workerPromise;
    const current = worker;
    worker = null;
    workerPromise = null;
    if (current) {
      await current.terminate().catch(() => undefined);
    } else if (pending) {
      await pending.then((created) => created.terminate()).catch(() => undefined);
    }
  };

  return { read, close, strategy, prep };
}
