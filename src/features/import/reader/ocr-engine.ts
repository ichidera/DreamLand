/**
 * Shared Tesseract.js startup for the local readers.
 *
 * Engine files come from this app's own `public/ocr` folder (generated at
 * postinstall), so imports never fall back to a CDN or remote worker.
 */
export type ReadPhase = 'preparing' | 'engine' | 'reading';

export interface ReadProgress {
  phase: ReadPhase;
  message: string;
  /** 0..1 within the current phase when known. */
  progress: number | null;
}

export interface TesseractBbox {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
}

export interface TesseractLine {
  text: string;
  confidence: number;
  bbox: TesseractBbox;
}

export interface TesseractBlock {
  paragraphs?: Array<{ lines?: TesseractLine[] }>;
}

export interface OcrWorkerResult {
  data: {
    blocks?: TesseractBlock[] | null;
    text?: string;
    confidence?: number;
  };
}

export interface WorkerLike {
  setParameters: (params: Record<string, string>) => Promise<unknown>;
  recognize: (
    image: HTMLCanvasElement,
    options?: Record<string, unknown>,
    output?: Record<string, boolean>,
  ) => Promise<OcrWorkerResult>;
  terminate: () => Promise<unknown>;
}

export interface OcrLoggerMessage {
  status?: string;
  progress?: number;
}

export type OcrLogger = (message: OcrLoggerMessage) => void;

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
export async function assertOcrAssetsAvailable(): Promise<void> {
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

export function abortError(): Error {
  const error = new Error('Reading was cancelled.');
  error.name = 'AbortError';
  return error;
}

export function throwIfAborted(signal?: AbortSignal): void {
  if (signal?.aborted) throw abortError();
}

export function withAbort<T>(promise: Promise<T>, signal?: AbortSignal): Promise<T> {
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

export async function loadOcrEngine(signal?: AbortSignal): Promise<typeof import('tesseract.js')> {
  throwIfAborted(signal);
  await assertOcrAssetsAvailable();
  throwIfAborted(signal);
  try {
    const imported = await import('tesseract.js');
    return imported.default ?? (imported as unknown as typeof import('tesseract.js'));
  } catch {
    throw new Error('The on-device reader failed to load. Check your connection to this app and try again.');
  }
}

export async function spawnOcrWorker(
  module: typeof import('tesseract.js'),
  signal: AbortSignal | undefined,
  logger: OcrLogger,
): Promise<WorkerLike> {
  const { createWorker, OEM } = module;
  return (await withAbort(
    createWorker('eng', OEM.LSTM_ONLY, {
      workerPath: assetUrl('ocr/worker.min.js'),
      corePath: assetUrl('ocr/core'),
      langPath: assetUrl('ocr/lang'),
      cacheMethod: 'none',
      gzip: true,
      logger,
    }),
    signal,
  )) as unknown as WorkerLike;
}
