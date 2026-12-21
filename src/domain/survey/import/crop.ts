import {
  candidatesFromLine,
  scoreCandidates,
  type NormalizedBox,
  type ReadingCandidate,
} from './candidates';

/**
 * Pure helpers for the one-value crop reader.
 *
 * The owner chooses the reading, so the reader only has to recognise one short
 * line of digits or bearing characters. Nothing here assigns a value to a
 * field; the owner still confirms and taps where it goes.
 */
export interface CropReadStrategy {
  /** Try a full-circle set of crop rotations and keep the best reading. */
  rotations: boolean;
  /** Scale the crop up before OCR. */
  upscale: boolean;
  /** Restrict Tesseract to digits, decimal point, degree marks and compass letters. */
  whitelist: boolean;
  /** Tesseract single-line page segmentation (PSM 7) instead of sparse text (PSM 11). */
  singleLine: boolean;
}

export const DEFAULT_CROP_READ_STRATEGY: CropReadStrategy = {
  // Ablation on the eight-plan crop set favored upscaling and rotation passes.
  // The character whitelist and single-line mode reduced punctuation and area
  // context enough to lose exact readings, so they stay opt-in for experiments.
  rotations: true,
  upscale: true,
  whitelist: false,
  singleLine: false,
};

/** Characters allowed in a crop. Commas are left out so grouped digits read as plain numbers. */
export const CROP_WHITELIST = `0123456789.°'"NSEW `;

/** Crop rotations in degrees, clockwise. 30° steps leave at most 15° residual skew. */
export const CROP_ROTATION_STEP_DEG = 30;
export const CROP_ROTATION_ANGLES: readonly number[] = Array.from(
  { length: 360 / CROP_ROTATION_STEP_DEG },
  (_, index) => index * CROP_ROTATION_STEP_DEG,
);

export function cropRotationAngles(rotationsEnabled: boolean): readonly number[] {
  return rotationsEnabled ? CROP_ROTATION_ANGLES : [0];
}

export interface CropPassReading {
  text: string;
  confidence: number;
  rotationDeg: number;
}

export interface CropCandidateChoice {
  candidate: ReadingCandidate;
  rotationDeg: number;
  score: number;
}

function compactText(text: string): string {
  return text.replace(/\s+/g, '').toLowerCase();
}

/**
 * A single-value crop should not have a candidate buried inside unexplained
 * garbage. Reward matches that start or end the recognised line.
 */
export function anchoringForCropCandidate(
  pass: CropPassReading,
  candidate: ReadingCandidate,
): { anchored: boolean; coverage: number } {
  const line = compactText(pass.text);
  const raw = compactText(candidate.rawText);
  if (!raw || !line) return { anchored: false, coverage: 0 };
  const anchored = line === raw || line.startsWith(raw) || line.endsWith(raw);
  return { anchored, coverage: Math.min(1, raw.length / line.length) };
}

function clamp01(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.max(0, Math.min(1, value));
}

export function clampNormalizedBox(box: NormalizedBox): NormalizedBox {
  const x0 = clamp01(Math.min(box.x0, box.x1));
  const y0 = clamp01(Math.min(box.y0, box.y1));
  const x1 = clamp01(Math.max(box.x0, box.x1));
  const y1 = clamp01(Math.max(box.y0, box.y1));
  return { x0, y0, x1, y1 };
}

export function normalizedBoxArea(box: NormalizedBox): number {
  const clamped = clampNormalizedBox(box);
  return (clamped.x1 - clamped.x0) * (clamped.y1 - clamped.y0);
}

/** Normalise single-value crop OCR: tolerate common bearing delimiter swaps and recover split decimals. */
export function normalizeCropOcrText(text: string): string {
  return text
    // Crop-only OCR tolerances for single-value labels. A letter o/O where a
    // degree sign belongs, minutes misread as a double quote before seconds,
    // and a minutes prime misread as a degree sign.
    .replace(/(\d)\s*[oO](?=\s*(?:\d|[NSEW]\b|$))/gi, '$1°')
    .replace(
      /(\d{1,3})\s*°\s*(\d{1,2})\s*["″”]\s*(\d{1,2}(?:\.\d+)?)\s*["″”]/g,
      `$1°$2'$3"`,
    )
    .replace(/(\d{1,3})\s*°\s*(\d{1,2})\s*°(?=\s*(?:[NSEW]\b|$))/gi, `$1°$2'`)
    .replace(
      /(\d)\s+(\d{1,2})(?=\s*(?:m|met(?:re|er)s?|ft|feet|foot|['′’]|$))/gi,
      '$1.$2',
    );
}

/** Parse one OCR pass as a single line and return the strongest value it contains. */
export function candidatesForCropPass(pass: CropPassReading): ReadingCandidate[] {
  const text = normalizeCropOcrText(pass.text.replace(/\s+/g, ' ').trim());
  if (!text) return [];
  const candidates = candidatesFromLine(
    {
      text,
      confidence: Number.isFinite(pass.confidence) ? pass.confidence : 0,
      bbox: { x0: 0, y0: 0, x1: 1, y1: 1 },
    },
    0,
  );
  return candidates.filter((candidate) => candidate.kind !== 'unit');
}

function bestCandidateForPass(pass: CropPassReading): ReadingCandidate | null {
  const candidates = candidatesForCropPass(pass);
  let best: ReadingCandidate | null = null;
  let bestScore = -Infinity;
  for (const candidate of candidates) {
    const score = scoreCandidates([candidate]);
    if (score > bestScore) {
      best = candidate;
      bestScore = score;
    }
  }
  return best;
}

/**
 * Choose at most one reading from all tried rotations. Tesseract confidence is
 * weighted by value kind (a parsed bearing is more specific than a bare number)
 * so a structured bearing wins over a stray numeric fragment.
 */
export function chooseCropCandidate(
  passes: CropPassReading[],
  bbox: NormalizedBox,
  id: string,
  prefix: string,
): CropCandidateChoice | null {
  const clamped = clampNormalizedBox(bbox);
  const anchoredWeight = 0.5;
  const coverageBonus = 10;
  let best: CropCandidateChoice | null = null;
  for (const pass of passes) {
    const candidate = bestCandidateForPass(pass);
    if (!candidate) continue;
    const { anchored, coverage } = anchoringForCropCandidate(pass, candidate);
    const score =
      scoreCandidates([candidate]) * (anchored ? 1 : anchoredWeight) + coverage * coverageBonus;
    if (!best || score > best.score) {
      best = {
        rotationDeg: pass.rotationDeg,
        score,
        candidate: {
          ...candidate,
          id: `${prefix}-${id}`,
          bbox: clamped,
          lineIndex: 0,
        },
      };
    }
  }
  return best;
}

export function isUsableCropBox(box: NormalizedBox): boolean {
  const clamped = clampNormalizedBox(box);
  return clamped.x1 - clamped.x0 >= 0.004 && clamped.y1 - clamped.y0 >= 0.004;
}

/**
 * On the eight-plan evaluation, 41 of 48 empty crops were either tiny in the
 * source image or came from a low-resolution photo. These thresholds turn that
 * into owner guidance after a miss; they must not block a crop that does read.
 */
export const MIN_CROP_SIDE_FOR_READING_PX = 16;
export const LOW_RESOLUTION_PHOTO_LONG_EDGE_PX = 1024;

export function isLowResolutionPhoto(imageWidth: number, imageHeight: number): boolean {
  if (!(imageWidth > 0) || !(imageHeight > 0)) return false;
  return Math.max(imageWidth, imageHeight) <= LOW_RESOLUTION_PHOTO_LONG_EDGE_PX;
}

export function cropSourceSizePx(
  box: NormalizedBox,
  imageWidth: number,
  imageHeight: number,
): { width: number; height: number } {
  const clamped = clampNormalizedBox(box);
  return {
    width: Math.round((clamped.x1 - clamped.x0) * imageWidth),
    height: Math.round((clamped.y1 - clamped.y0) * imageHeight),
  };
}

/** Explain an empty crop when its source pixels are likely the limiting factor. */
export function cropLikelyTooSmall(
  box: NormalizedBox,
  imageWidth: number,
  imageHeight: number,
): boolean {
  if (!(imageWidth > 0) || !(imageHeight > 0)) return false;
  const { width, height } = cropSourceSizePx(box, imageWidth, imageHeight);
  const shortSide = Math.min(width, height);
  return (
    shortSide <= MIN_CROP_SIDE_FOR_READING_PX ||
    isLowResolutionPhoto(imageWidth, imageHeight)
  );
}
