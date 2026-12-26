import { uid } from '../../domain/shared/ids';
import type { NormalizedBox } from '../../domain/survey/import/candidates';

/**
 * Optional, opt-in log of owner corrections.
 *
 * Nothing is uploaded. When the owner turns this on, corrected readings and a
 * small crop around each number are kept in this browser's localStorage so the
 * owner can review, export or delete them. Off by default.
 */
export type CorrectionField = 'distance' | 'bearing' | 'area';

export interface ReadingCorrection {
  id: string;
  createdAt: string;
  appVersion: string;
  field: CorrectionField;
  /** What the OCR read before the owner changed it or moved it to another field. */
  beforeText: string;
  /** What the owner confirmed instead. */
  afterText: string;
  units: 'm' | 'ft';
  confidence: number | null;
  cropDataUrl: string | null;
}

const CORRECTIONS_KEY = 'dreamland.reader-corrections.v1';
const CONSENT_KEY = 'dreamland.reader-corrections-consent.v1';
const MAX_CORRECTIONS = 120;
const CROP_MAX_WIDTH = 320;
const CROP_PADDING_RATIO = 0.35;
const CROP_MIN_PADDING_PX = 8;
const CROP_JPEG_QUALITY = 0.62;
export const APP_VERSION = '0.5.0';

function storage(): Storage | null {
  try {
    return typeof localStorage === 'undefined' ? null : localStorage;
  } catch {
    return null;
  }
}

export function isCorrectionLogEnabled(): boolean {
  try {
    return storage()?.getItem(CONSENT_KEY) === 'on';
  } catch {
    return false;
  }
}

export function setCorrectionLogEnabled(enabled: boolean): boolean {
  try {
    const area = storage();
    if (!area) return false;
    if (enabled) area.setItem(CONSENT_KEY, 'on');
    else area.removeItem(CONSENT_KEY);
    return true;
  } catch {
    return false;
  }
}

function isCorrection(value: unknown): value is ReadingCorrection {
  if (typeof value !== 'object' || value === null) return false;
  const record = value as Record<string, unknown>;
  return (
    typeof record.id === 'string' &&
    typeof record.createdAt === 'string' &&
    typeof record.field === 'string' &&
    typeof record.beforeText === 'string' &&
    typeof record.afterText === 'string' &&
    (record.units === 'm' || record.units === 'ft')
  );
}

export function readCorrections(): ReadingCorrection[] {
  try {
    const raw = storage()?.getItem(CORRECTIONS_KEY);
    if (!raw) return [];
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(isCorrection);
  } catch {
    return [];
  }
}

function writeCorrections(list: ReadingCorrection[]): boolean {
  try {
    const area = storage();
    if (!area) return false;
    area.setItem(CORRECTIONS_KEY, JSON.stringify(list));
    return true;
  } catch {
    return false;
  }
}

export interface CorrectionInput {
  field: CorrectionField;
  beforeText: string;
  afterText: string;
  units: 'm' | 'ft';
  confidence: number | null;
  cropDataUrl: string | null;
}

export type RecordCorrectionResult =
  | { status: 'saved'; entry: ReadingCorrection }
  | { status: 'disabled' }
  | { status: 'storage-error' };

/**
 * Record a correction if the owner opted in. A failed storage write is
 * reported distinctly so the UI can warn instead of silently dropping it.
 */
export function recordCorrection(input: CorrectionInput): RecordCorrectionResult {
  if (!isCorrectionLogEnabled()) return { status: 'disabled' };
  const before = input.beforeText.trim();
  const after = input.afterText.trim();
  const entry: ReadingCorrection = {
    id: uid('corr'),
    createdAt: new Date().toISOString(),
    appVersion: APP_VERSION,
    field: input.field,
    beforeText: before,
    afterText: after,
    units: input.units,
    confidence: input.confidence,
    cropDataUrl: input.cropDataUrl,
  };
  const next = [...readCorrections(), entry].slice(-MAX_CORRECTIONS);
  if (!writeCorrections(next)) {
    // Most likely localStorage is full because of the crops; keep the text.
    const lighter = next.map((item) => ({ ...item, cropDataUrl: null }));
    if (!writeCorrections(lighter)) return { status: 'storage-error' };
    return { status: 'saved', entry: { ...entry, cropDataUrl: null } };
  }
  return { status: 'saved', entry };
}

export function clearCorrections(): boolean {
  try {
    const area = storage();
    if (!area) return false;
    area.removeItem(CORRECTIONS_KEY);
    return true;
  } catch {
    return false;
  }
}

export function correctionsExportJson(): string {
  return JSON.stringify(
    {
      exportedAt: new Date().toISOString(),
      app: 'DreamLand',
      appVersion: APP_VERSION,
      note: 'Owner-confirmed corrections collected on-device for reader evaluation. Review for private details before sharing.',
      corrections: readCorrections(),
    },
    null,
    2,
  );
}

/**
 * Small JPEG crop around an OCR box, from the original photo pixels. Returns
 * null when the box is unusable or the browser cannot encode a crop.
 */
export function makeCandidateCrop(
  image: CanvasImageSource,
  naturalWidth: number,
  naturalHeight: number,
  bbox: NormalizedBox,
): string | null {
  if (!Number.isFinite(naturalWidth) || !Number.isFinite(naturalHeight)) return null;
  if (naturalWidth <= 0 || naturalHeight <= 0) return null;
  try {
    const x0 = Math.max(0, Math.min(1, bbox.x0));
    const y0 = Math.max(0, Math.min(1, bbox.y0));
    const x1 = Math.max(x0, Math.min(1, bbox.x1));
    const y1 = Math.max(y0, Math.min(1, bbox.y1));
    const boxWidth = Math.max(4, (x1 - x0) * naturalWidth);
    const boxHeight = Math.max(4, (y1 - y0) * naturalHeight);
    const pad = Math.max(CROP_MIN_PADDING_PX, Math.max(boxWidth, boxHeight) * CROP_PADDING_RATIO);
    const sx = Math.max(0, x0 * naturalWidth - pad);
    const sy = Math.max(0, y0 * naturalHeight - pad);
    const sw = Math.min(naturalWidth - sx, boxWidth + pad * 2);
    const sh = Math.min(naturalHeight - sy, boxHeight + pad * 2);
    if (sw < 2 || sh < 2) return null;
    const scale = Math.min(1.5, CROP_MAX_WIDTH / sw);
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(sw * scale));
    canvas.height = Math.max(1, Math.round(sh * scale));
    const context = canvas.getContext('2d');
    if (!context) return null;
    context.fillStyle = '#ffffff';
    context.fillRect(0, 0, canvas.width, canvas.height);
    context.drawImage(image, sx, sy, sw, sh, 0, 0, canvas.width, canvas.height);
    return canvas.toDataURL('image/jpeg', CROP_JPEG_QUALITY);
  } catch {
    return null;
  }
}
