import type { NormalizedBox } from './candidates';
import type { CaptureCondition } from './capture-quality';
import {
  clonePixelImage,
  createPixelImage,
  grayscaleData,
  type PixelImage,
} from './pixel-image';

/**
 * Switchable, local-only photo preparation for photo import.
 *
 * Every step is plain classical image processing — never a generative model.
 * The order is fixed: page perspective, background flattening, one tonal step
 * (adaptive threshold or CLAHE), then plain bilinear upscaling. The bench
 * ablates each step against the real-plan local set; defaults are updated from
 * that evidence rather than assumed.
 */
export interface Point {
  x: number;
  y: number;
}

export interface PageCorners {
  topLeft: Point;
  topRight: Point;
  bottomRight: Point;
  bottomLeft: Point;
}

export type TonePrep = 'none' | 'adaptive-threshold' | 'clahe';
export type PrepStepId =
  | 'perspective'
  | 'background-flatten'
  | 'adaptive-threshold'
  | 'clahe'
  | 'upscale';

export interface PrepPipelineInput {
  perspective?: boolean;
  backgroundFlatten?: boolean;
  tone?: TonePrep;
  upscale?: boolean;
  upscaleFactor?: number;
  /** Explicit page corners in source pixels; otherwise detected from the image. */
  corners?: PageCorners | null;
}

export interface PrepPipelineOptions {
  perspective: boolean;
  backgroundFlatten: boolean;
  tone: TonePrep;
  upscale: boolean;
  upscaleFactor: number;
  corners: PageCorners | null;
}

export interface PerspectiveGeometry {
  corners: PageCorners;
  width: number;
  height: number;
  /** Map a source-image pixel point into rectified page pixel coordinates. */
  mapSourceToRectified(point: Point): Point;
  /** Map a rectified page pixel point back into source-image coordinates. */
  mapRectifiedToSource(point: Point): Point;
}

export interface PrepPipelineResult {
  image: PixelImage;
  steps: PrepStepId[];
  perspective: PerspectiveGeometry | null;
}

export const PREP_UPSCALE_FACTOR = 2;
export const MAX_PREP_UPSCALE_FACTOR = 4;

const PAGE_ALMOST_ALL_FOREGROUND = 0.98;
const PAGE_MIN_FOREGROUND = 0.02;
const PAGE_MIN_AREA_FRACTION = 0.05;
const HOMOGRAPHY_PIVOT_EPSILON = 1e-12;

const BACKGROUND_GRID_DIMENSION = 8;
const BACKGROUND_PAPER_PERCENTILE = 0.9;
const BACKGROUND_MIN_LEVEL = 1;

const ADAPTIVE_MIN_WINDOW_HALF = 7;
const ADAPTIVE_MAX_WINDOW_HALF = 40;
const ADAPTIVE_WINDOW_DIVISOR = 24;
const SAUVOLA_K = 0.2;
const SAUVOLA_R = 128;

const CLAHE_TILE_SIZE_PX = 32;
const CLAHE_MAX_TILE_DIMENSION = 8;
const CLAHE_CLIP_FACTOR = 2;
const HISTOGRAM_BINS = 256;

type Matrix3 = [number, number, number, number, number, number, number, number, number];

export const PREP_PIPELINE_OFF: PrepPipelineOptions = {
  perspective: false,
  backgroundFlatten: false,
  tone: 'none',
  upscale: false,
  upscaleFactor: PREP_UPSCALE_FACTOR,
  corners: null,
};

/**
 * Retained steps from the local bench. Keep only steps that improve exact
 * matches without increasing wrong-with-high-confidence readings.
 *
 * On the eight-plan local bench baseline was 33/107 exact with 0 wrong at high
 * confidence. Perspective and background flattening gave no exact gain,
 * adaptive threshold fell to 20 exact, plain upscale fell to 29 with 5 wrong
 * at high confidence, and CLAHE reached 35 exact but added 1 wrong at high
 * confidence, so every step stays off by default.
 */
export const DEFAULT_PREP_PIPELINE: PrepPipelineOptions = { ...PREP_PIPELINE_OFF };

export function normalizePrepOptions(input: PrepPipelineInput = {}): PrepPipelineOptions {
  const tone: TonePrep =
    input.tone === 'adaptive-threshold' || input.tone === 'clahe' || input.tone === 'none'
      ? input.tone
      : 'none';
  const requestedFactor = input.upscaleFactor ?? PREP_UPSCALE_FACTOR;
  const upscaleFactor = Number.isFinite(requestedFactor)
    ? Math.max(1, Math.min(MAX_PREP_UPSCALE_FACTOR, requestedFactor))
    : PREP_UPSCALE_FACTOR;
  return {
    perspective: Boolean(input.perspective),
    backgroundFlatten: Boolean(input.backgroundFlatten),
    tone,
    upscale: Boolean(input.upscale),
    upscaleFactor,
    corners: input.corners ?? null,
  };
}

/**
 * Condition-specific steps kept from the lighting ablation matrix. A condition
 * with no step that improves exact matches without raising wrong-high-confidence
 * readings stays all-off; DEFAULT_PREP_PIPELINE remains the all-off default.
 */
export const CONDITIONAL_PREP_STEPS: Record<CaptureCondition, readonly PrepStepId[]> = {
  bright: [],
  dim: [],
  shadowed: ['background-flatten', 'clahe'],
  angled: [],
  far: ['background-flatten'],
};

export function prepForCaptureCondition(
  condition: CaptureCondition | null | undefined,
): PrepPipelineOptions {
  const steps = condition ? CONDITIONAL_PREP_STEPS[condition] : [];
  return normalizePrepOptions({
    backgroundFlatten: steps.includes('background-flatten'),
    tone: steps.includes('adaptive-threshold')
      ? 'adaptive-threshold'
      : steps.includes('clahe')
        ? 'clahe'
        : 'none',
    perspective: steps.includes('perspective'),
    upscale: steps.includes('upscale'),
    upscaleFactor: PREP_UPSCALE_FACTOR,
  });
}

export function hasNonPerspectivePrepSteps(options: PrepPipelineOptions): boolean {
  return options.backgroundFlatten || options.tone !== 'none' || options.upscale;
}

function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}

function distance(a: Point, b: Point): number {
  return Math.hypot(a.x - b.x, a.y - b.y);
}

function polygonArea(points: Point[]): number {
  let area = 0;
  for (let index = 0; index < points.length; index += 1) {
    const current = points[index]!;
    const next = points[(index + 1) % points.length]!;
    area += current.x * next.y - next.x * current.y;
  }
  return Math.abs(area) / 2;
}

function otsuThreshold(gray: Uint8Array): number | null {
  const histogram = new Uint32Array(HISTOGRAM_BINS);
  for (const value of gray) histogram[value] = (histogram[value] ?? 0) + 1;
  const total = gray.length;
  if (total === 0) return null;
  let sumAll = 0;
  for (let value = 0; value < HISTOGRAM_BINS; value += 1) sumAll += value * (histogram[value] ?? 0);
  let backgroundWeight = 0;
  let backgroundSum = 0;
  let bestVariance = 0;
  let threshold: number | null = null;
  for (let value = 0; value < HISTOGRAM_BINS; value += 1) {
    backgroundWeight += histogram[value] ?? 0;
    if (backgroundWeight === 0) continue;
    const foregroundWeight = total - backgroundWeight;
    if (foregroundWeight === 0) break;
    backgroundSum += value * (histogram[value] ?? 0);
    const backgroundMean = backgroundSum / backgroundWeight;
    const foregroundMean = (sumAll - backgroundSum) / foregroundWeight;
    const delta = backgroundMean - foregroundMean;
    const between = backgroundWeight * foregroundWeight * delta * delta;
    if (between > bestVariance) {
      bestVariance = between;
      threshold = value;
    }
  }
  return threshold;
}

/** Find the bright page quadrilateral against a darker photographic background. */
export function detectPageCorners(image: PixelImage): PageCorners | null {
  const width = image.width;
  const height = image.height;
  if (width < 3 || height < 3) return null;
  const gray = grayscaleData(image);
  const threshold = otsuThreshold(gray);
  if (threshold === null) return null;

  let foregroundCount = 0;
  for (const value of gray) {
    if (value > threshold) foregroundCount += 1;
  }
  const foregroundFraction = foregroundCount / gray.length;
  if (foregroundFraction <= PAGE_MIN_FOREGROUND) return null;
  if (foregroundFraction >= PAGE_ALMOST_ALL_FOREGROUND) {
    return {
      topLeft: { x: 0, y: 0 },
      topRight: { x: width - 1, y: 0 },
      bottomRight: { x: width - 1, y: height - 1 },
      bottomLeft: { x: 0, y: height - 1 },
    };
  }

  let topLeft = { x: 0, y: 0 };
  let topRight = { x: width - 1, y: 0 };
  let bottomRight = { x: width - 1, y: height - 1 };
  let bottomLeft = { x: 0, y: height - 1 };
  let minSum = Infinity;
  let maxSum = -Infinity;
  let maxXMinusY = -Infinity;
  let minXMinusY = Infinity;
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      if ((gray[y * width + x] ?? 0) <= threshold) continue;
      const sum = x + y;
      const diff = x - y;
      if (sum < minSum) {
        minSum = sum;
        topLeft = { x, y };
      }
      if (sum > maxSum) {
        maxSum = sum;
        bottomRight = { x, y };
      }
      if (diff > maxXMinusY) {
        maxXMinusY = diff;
        topRight = { x, y };
      }
      if (diff < minXMinusY) {
        minXMinusY = diff;
        bottomLeft = { x, y };
      }
    }
  }
  const corners = { topLeft, topRight, bottomRight, bottomLeft };
  const area = polygonArea([topLeft, topRight, bottomRight, bottomLeft]);
  if (area < width * height * PAGE_MIN_AREA_FRACTION) return null;
  return corners;
}

function solveLinearSystem(matrix: number[][], rhs: number[]): number[] | null {
  const size = rhs.length;
  for (let column = 0; column < size; column += 1) {
    let pivot = column;
    for (let row = column + 1; row < size; row += 1) {
      if (Math.abs(matrix[row]![column]!) > Math.abs(matrix[pivot]![column]!)) pivot = row;
    }
    if (Math.abs(matrix[pivot]![column]!) < HOMOGRAPHY_PIVOT_EPSILON) return null;
    if (pivot !== column) {
      [matrix[column], matrix[pivot]] = [matrix[pivot]!, matrix[column]!];
      [rhs[column], rhs[pivot]] = [rhs[pivot]!, rhs[column]!];
    }
    const pivotValue = matrix[column]![column]!;
    for (let row = column + 1; row < size; row += 1) {
      const factor = matrix[row]![column]! / pivotValue;
      if (factor === 0) continue;
      for (let next = column; next < size; next += 1) {
        matrix[row]![next] = matrix[row]![next]! - factor * matrix[column]![next]!;
      }
      rhs[row] = rhs[row]! - factor * rhs[column]!;
    }
  }
  const solution = new Array<number>(size).fill(0);
  for (let row = size - 1; row >= 0; row -= 1) {
    let sum = rhs[row] ?? 0;
    for (let column = row + 1; column < size; column += 1) {
      sum -= matrix[row]![column]! * solution[column]!;
    }
    solution[row] = sum / matrix[row]![row]!;
  }
  return solution;
}

function computeHomography(source: Point[], destination: Point[]): Matrix3 | null {
  if (source.length !== 4 || destination.length !== 4) return null;
  const matrix: number[][] = [];
  const rhs: number[] = [];
  for (let index = 0; index < 4; index += 1) {
    const s = source[index]!;
    const d = destination[index]!;
    matrix.push([s.x, s.y, 1, 0, 0, 0, -d.x * s.x, -d.x * s.y]);
    rhs.push(d.x);
    matrix.push([0, 0, 0, s.x, s.y, 1, -d.y * s.x, -d.y * s.y]);
    rhs.push(d.y);
  }
  const solution = solveLinearSystem(matrix, rhs);
  if (!solution) return null;
  return [
    solution[0]!,
    solution[1]!,
    solution[2]!,
    solution[3]!,
    solution[4]!,
    solution[5]!,
    solution[6]!,
    solution[7]!,
    1,
  ];
}

function applyHomography(matrix: Matrix3, point: Point): Point {
  const denominator = matrix[6] * point.x + matrix[7] * point.y + matrix[8];
  const safeDenominator = Math.abs(denominator) < 1e-9 ? 1 : denominator;
  return {
    x: (matrix[0] * point.x + matrix[1] * point.y + matrix[2]) / safeDenominator,
    y: (matrix[3] * point.x + matrix[4] * point.y + matrix[5]) / safeDenominator,
  };
}

/** Build the homography for a page quadrilateral. No image pixels are touched. */
export function planPagePerspective(corners: PageCorners): PerspectiveGeometry | null {
  const source = [corners.topLeft, corners.topRight, corners.bottomRight, corners.bottomLeft];
  const area = polygonArea(source);
  if (area < 1) return null;
  const outputWidth = Math.max(
    1,
    Math.round(
      Math.max(distance(corners.topLeft, corners.topRight), distance(corners.bottomLeft, corners.bottomRight)),
    ),
  );
  const outputHeight = Math.max(
    1,
    Math.round(
      Math.max(distance(corners.topLeft, corners.bottomLeft), distance(corners.topRight, corners.bottomRight)),
    ),
  );
  const destination: Point[] = [
    { x: 0, y: 0 },
    { x: outputWidth - 1, y: 0 },
    { x: outputWidth - 1, y: outputHeight - 1 },
    { x: 0, y: outputHeight - 1 },
  ];
  const sourceToDestination = computeHomography(source, destination);
  const destinationToSource = computeHomography(destination, source);
  if (!sourceToDestination || !destinationToSource) return null;
  if (outputWidth < 2 || outputHeight < 2) return null;
  return {
    corners,
    width: outputWidth,
    height: outputHeight,
    mapSourceToRectified: (point) => applyHomography(sourceToDestination, point),
    mapRectifiedToSource: (point) => applyHomography(destinationToSource, point),
  };
}

function sampleBilinearInto(
  source: Uint8ClampedArray,
  sourceWidth: number,
  sourceHeight: number,
  x: number,
  y: number,
  destination: Uint8ClampedArray,
  destinationOffset: number,
): void {
  const clampedX = clamp(x, 0, sourceWidth - 1);
  const clampedY = clamp(y, 0, sourceHeight - 1);
  const x0 = Math.floor(clampedX);
  const y0 = Math.floor(clampedY);
  const x1 = Math.min(sourceWidth - 1, x0 + 1);
  const y1 = Math.min(sourceHeight - 1, y0 + 1);
  const fx = clampedX - x0;
  const fy = clampedY - y0;
  const index00 = (y0 * sourceWidth + x0) * 4;
  const index10 = (y0 * sourceWidth + x1) * 4;
  const index01 = (y1 * sourceWidth + x0) * 4;
  const index11 = (y1 * sourceWidth + x1) * 4;
  const w00 = (1 - fx) * (1 - fy);
  const w10 = fx * (1 - fy);
  const w01 = (1 - fx) * fy;
  const w11 = fx * fy;
  for (let channel = 0; channel < 4; channel += 1) {
    destination[destinationOffset + channel] = Math.round(
      (source[index00 + channel] ?? 0) * w00 +
        (source[index10 + channel] ?? 0) * w10 +
        (source[index01 + channel] ?? 0) * w01 +
        (source[index11 + channel] ?? 0) * w11,
    );
  }
}

export function warpPerspective(image: PixelImage, geometry: PerspectiveGeometry): PixelImage {
  const output = createPixelImage(geometry.width, geometry.height);
  for (let y = 0; y < geometry.height; y += 1) {
    for (let x = 0; x < geometry.width; x += 1) {
      const source = geometry.mapRectifiedToSource({ x, y });
      sampleBilinearInto(
        image.data,
        image.width,
        image.height,
        source.x,
        source.y,
        output.data,
        (y * geometry.width + x) * 4,
      );
    }
  }
  return output;
}

export function mapBoxThroughPerspective(
  box: NormalizedBox,
  geometry: PerspectiveGeometry,
  sourceWidth: number,
  sourceHeight: number,
): NormalizedBox {
  const points: Point[] = [
    geometry.mapSourceToRectified({ x: box.x0 * sourceWidth, y: box.y0 * sourceHeight }),
    geometry.mapSourceToRectified({ x: box.x1 * sourceWidth, y: box.y0 * sourceHeight }),
    geometry.mapSourceToRectified({ x: box.x1 * sourceWidth, y: box.y1 * sourceHeight }),
    geometry.mapSourceToRectified({ x: box.x0 * sourceWidth, y: box.y1 * sourceHeight }),
  ];
  const xs = points.map((point) => point.x);
  const ys = points.map((point) => point.y);
  const x0 = clamp(Math.min(...xs) / geometry.width, 0, 1);
  const y0 = clamp(Math.min(...ys) / geometry.height, 0, 1);
  const x1 = clamp(Math.max(...xs) / geometry.width, 0, 1);
  const y1 = clamp(Math.max(...ys) / geometry.height, 0, 1);
  return { x0, y0, x1: Math.max(x0, x1), y1: Math.max(y0, y1) };
}

/**
 * Normalise uneven illumination by dividing each pixel by an interpolated
 * local paper-background estimate (high percentile of an 8x8 grid).
 */
export function flattenBackground(image: PixelImage): PixelImage {
  const width = image.width;
  const height = image.height;
  const gray = grayscaleData(image);
  const columns = Math.max(1, Math.min(BACKGROUND_GRID_DIMENSION, Math.floor(width / 4) || 1));
  const rows = Math.max(1, Math.min(BACKGROUND_GRID_DIMENSION, Math.floor(height / 4) || 1));
  const background = new Float32Array(columns * rows);

  for (let row = 0; row < rows; row += 1) {
    const y0 = Math.floor((row * height) / rows);
    const y1 = Math.max(y0 + 1, Math.floor(((row + 1) * height) / rows));
    for (let column = 0; column < columns; column += 1) {
      const x0 = Math.floor((column * width) / columns);
      const x1 = Math.max(x0 + 1, Math.floor(((column + 1) * width) / columns));
      const histogram = new Uint32Array(HISTOGRAM_BINS);
      let count = 0;
      for (let y = y0; y < Math.min(height, y1); y += 1) {
        for (let x = x0; x < Math.min(width, x1); x += 1) {
          const value = gray[y * width + x] ?? 0;
          histogram[value] = (histogram[value] ?? 0) + 1;
          count += 1;
        }
      }
      const target = Math.max(1, Math.round(count * BACKGROUND_PAPER_PERCENTILE));
      let cumulative = 0;
      let estimate = 255;
      for (let value = 0; value < HISTOGRAM_BINS; value += 1) {
        cumulative += histogram[value] ?? 0;
        if (cumulative >= target) {
          estimate = value;
          break;
        }
      }
      background[row * columns + column] = Math.max(BACKGROUND_MIN_LEVEL, estimate);
    }
  }

  const output = new Uint8ClampedArray(width * height * 4);
  for (let y = 0; y < height; y += 1) {
    const rawGridY = ((y + 0.5) / height) * rows - 0.5;
    const row0 = clamp(Math.floor(rawGridY), 0, rows - 1);
    const row1 = clamp(row0 + 1, 0, rows - 1);
    const fy = clamp(rawGridY - row0, 0, 1);
    for (let x = 0; x < width; x += 1) {
      const rawGridX = ((x + 0.5) / width) * columns - 0.5;
      const column0 = clamp(Math.floor(rawGridX), 0, columns - 1);
      const column1 = clamp(column0 + 1, 0, columns - 1);
      const fx = clamp(rawGridX - column0, 0, 1);
      const localBackground =
        (background[row0 * columns + column0] ?? 255) * (1 - fx) * (1 - fy) +
        (background[row0 * columns + column1] ?? 255) * fx * (1 - fy) +
        (background[row1 * columns + column0] ?? 255) * (1 - fx) * fy +
        (background[row1 * columns + column1] ?? 255) * fx * fy;
      const source = gray[y * width + x] ?? 255;
      const flattened = clamp((source * 255) / Math.max(BACKGROUND_MIN_LEVEL, localBackground), 0, 255);
      const offset = (y * width + x) * 4;
      output[offset] = flattened;
      output[offset + 1] = flattened;
      output[offset + 2] = flattened;
      output[offset + 3] = 255;
    }
  }
  return { width, height, data: output };
}

/** Sauvola-style adaptive threshold using integral images for local stats. */
export function applyAdaptiveThreshold(image: PixelImage): PixelImage {
  const width = image.width;
  const height = image.height;
  const gray = grayscaleData(image);
  const stride = width + 1;
  const integral = new Float64Array(stride * (height + 1));
  const squares = new Float64Array(stride * (height + 1));
  for (let y = 0; y < height; y += 1) {
    let rowSum = 0;
    let rowSquareSum = 0;
    for (let x = 0; x < width; x += 1) {
      const value = gray[y * width + x] ?? 0;
      rowSum += value;
      rowSquareSum += value * value;
      const index = (y + 1) * stride + (x + 1);
      integral[index] = (integral[index - stride] ?? 0) + rowSum;
      squares[index] = (squares[index - stride] ?? 0) + rowSquareSum;
    }
  }
  const windowHalf = clamp(
    Math.round(Math.min(width, height) / ADAPTIVE_WINDOW_DIVISOR),
    ADAPTIVE_MIN_WINDOW_HALF,
    ADAPTIVE_MAX_WINDOW_HALF,
  );
  const output = new Uint8ClampedArray(width * height * 4);
  for (let y = 0; y < height; y += 1) {
    const y0 = Math.max(0, y - windowHalf);
    const y1 = Math.min(height - 1, y + windowHalf);
    for (let x = 0; x < width; x += 1) {
      const x0 = Math.max(0, x - windowHalf);
      const x1 = Math.min(width - 1, x + windowHalf);
      const area = (x1 - x0 + 1) * (y1 - y0 + 1);
      const topLeft = y0 * stride + x0;
      const topRight = y0 * stride + (x1 + 1);
      const bottomLeft = (y1 + 1) * stride + x0;
      const bottomRight = (y1 + 1) * stride + (x1 + 1);
      const sum =
        (integral[bottomRight] ?? 0) -
        (integral[topRight] ?? 0) -
        (integral[bottomLeft] ?? 0) +
        (integral[topLeft] ?? 0);
      const squareSum =
        (squares[bottomRight] ?? 0) -
        (squares[topRight] ?? 0) -
        (squares[bottomLeft] ?? 0) +
        (squares[topLeft] ?? 0);
      const mean = sum / area;
      const variance = Math.max(0, squareSum / area - mean * mean);
      const deviation = Math.sqrt(variance);
      const threshold = mean * (1 + SAUVOLA_K * (deviation / SAUVOLA_R - 1));
      const source = gray[y * width + x] ?? 0;
      const value = source > threshold ? 255 : 0;
      const offset = (y * width + x) * 4;
      output[offset] = value;
      output[offset + 1] = value;
      output[offset + 2] = value;
      output[offset + 3] = 255;
    }
  }
  return { width, height, data: output };
}

function clampHistogram(histogram: Uint32Array, clipLimit: number): void {
  let excess = 0;
  for (let value = 0; value < HISTOGRAM_BINS; value += 1) {
    const count = histogram[value] ?? 0;
    if (count > clipLimit) {
      excess += count - clipLimit;
      histogram[value] = clipLimit;
    }
  }
  if (excess <= 0) return;
  const perBin = Math.floor(excess / HISTOGRAM_BINS);
  let remainder = excess - perBin * HISTOGRAM_BINS;
  for (let value = 0; value < HISTOGRAM_BINS; value += 1) {
    const add = perBin + (remainder > 0 ? 1 : 0);
    if (remainder > 0) remainder -= 1;
    histogram[value] = (histogram[value] ?? 0) + add;
  }
}

/** Contrast-limited adaptive histogram equalisation on luminance. */
export function applyClahe(image: PixelImage): PixelImage {
  const width = image.width;
  const height = image.height;
  const gray = grayscaleData(image);
  const tileColumns = Math.max(
    1,
    Math.min(CLAHE_MAX_TILE_DIMENSION, Math.round(width / CLAHE_TILE_SIZE_PX) || 1),
  );
  const tileRows = Math.max(
    1,
    Math.min(CLAHE_MAX_TILE_DIMENSION, Math.round(height / CLAHE_TILE_SIZE_PX) || 1),
  );
  const lookups: Uint8Array[] = [];

  for (let tileRow = 0; tileRow < tileRows; tileRow += 1) {
    const y0 = Math.floor((tileRow * height) / tileRows);
    const y1 = Math.max(y0 + 1, Math.floor(((tileRow + 1) * height) / tileRows));
    for (let tileColumn = 0; tileColumn < tileColumns; tileColumn += 1) {
      const x0 = Math.floor((tileColumn * width) / tileColumns);
      const x1 = Math.max(x0 + 1, Math.floor(((tileColumn + 1) * width) / tileColumns));
      const histogram = new Uint32Array(HISTOGRAM_BINS);
      let tilePixels = 0;
      for (let y = y0; y < Math.min(height, y1); y += 1) {
        for (let x = x0; x < Math.min(width, x1); x += 1) {
          histogram[gray[y * width + x] ?? 0] = (histogram[gray[y * width + x] ?? 0] ?? 0) + 1;
          tilePixels += 1;
        }
      }
      const clipLimit = Math.max(
        1,
        Math.floor((CLAHE_CLIP_FACTOR * tilePixels) / HISTOGRAM_BINS),
      );
      clampHistogram(histogram, clipLimit);
      const lookup = new Uint8Array(HISTOGRAM_BINS);
      let cumulative = 0;
      let firstNonZero = 0;
      let seen = false;
      for (let value = 0; value < HISTOGRAM_BINS; value += 1) {
        cumulative += histogram[value] ?? 0;
        if (!seen && histogram[value]) {
          seen = true;
          firstNonZero = cumulative;
        }
        const denominator = tilePixels - firstNonZero;
        lookup[value] =
          denominator > 0 ? Math.round(((cumulative - firstNonZero) * 255) / denominator) : value;
      }
      lookups.push(lookup);
    }
  }

  const output = new Uint8ClampedArray(width * height * 4);
  for (let y = 0; y < height; y += 1) {
    const rawTileY = ((y + 0.5) / height) * tileRows - 0.5;
    const tileRow0 = clamp(Math.floor(rawTileY), 0, tileRows - 1);
    const tileRow1 = clamp(tileRow0 + 1, 0, tileRows - 1);
    const fy = clamp(rawTileY - tileRow0, 0, 1);
    for (let x = 0; x < width; x += 1) {
      const rawTileX = ((x + 0.5) / width) * tileColumns - 0.5;
      const tileColumn0 = clamp(Math.floor(rawTileX), 0, tileColumns - 1);
      const tileColumn1 = clamp(tileColumn0 + 1, 0, tileColumns - 1);
      const fx = clamp(rawTileX - tileColumn0, 0, 1);
      const source = gray[y * width + x] ?? 0;
      const v00 = lookups[tileRow0 * tileColumns + tileColumn0]![source]!;
      const v10 = lookups[tileRow0 * tileColumns + tileColumn1]![source]!;
      const v01 = lookups[tileRow1 * tileColumns + tileColumn0]![source]!;
      const v11 = lookups[tileRow1 * tileColumns + tileColumn1]![source]!;
      const value = Math.round(
        v00 * (1 - fx) * (1 - fy) +
          v10 * fx * (1 - fy) +
          v01 * (1 - fx) * fy +
          v11 * fx * fy,
      );
      const offset = (y * width + x) * 4;
      output[offset] = value;
      output[offset + 1] = value;
      output[offset + 2] = value;
      output[offset + 3] = 255;
    }
  }
  return { width, height, data: output };
}

/** Plain bilinear upscaling; no learned or generative detail is invented. */
export function upscaleImage(image: PixelImage, factor = PREP_UPSCALE_FACTOR): PixelImage {
  const safeFactor = Number.isFinite(factor)
    ? clamp(factor, 1, MAX_PREP_UPSCALE_FACTOR)
    : PREP_UPSCALE_FACTOR;
  if (safeFactor <= 1 + 1e-6) return clonePixelImage(image);
  const targetWidth = Math.max(1, Math.round(image.width * safeFactor));
  const targetHeight = Math.max(1, Math.round(image.height * safeFactor));
  const output = createPixelImage(targetWidth, targetHeight);
  for (let y = 0; y < targetHeight; y += 1) {
    const sourceY = ((y + 0.5) * image.height) / targetHeight - 0.5;
    for (let x = 0; x < targetWidth; x += 1) {
      const sourceX = ((x + 0.5) * image.width) / targetWidth - 0.5;
      sampleBilinearInto(
        image.data,
        image.width,
        image.height,
        sourceX,
        sourceY,
        output.data,
        (y * targetWidth + x) * 4,
      );
    }
  }
  return output;
}

export function runPrepPipeline(
  image: PixelImage,
  input: PrepPipelineInput = {},
): PrepPipelineResult {
  const options = normalizePrepOptions(input);
  let current = clonePixelImage(image);
  let perspective: PerspectiveGeometry | null = null;
  const steps: PrepStepId[] = [];

  if (options.perspective) {
    const corners = options.corners ?? detectPageCorners(current);
    const geometry = corners ? planPagePerspective(corners) : null;
    if (geometry) {
      perspective = geometry;
      current = warpPerspective(current, geometry);
      steps.push('perspective');
    }
  }

  if (options.backgroundFlatten) {
    current = flattenBackground(current);
    steps.push('background-flatten');
  }

  if (options.tone === 'adaptive-threshold') {
    current = applyAdaptiveThreshold(current);
    steps.push('adaptive-threshold');
  } else if (options.tone === 'clahe') {
    current = applyClahe(current);
    steps.push('clahe');
  }

  if (options.upscale) {
    current = upscaleImage(current, options.upscaleFactor);
    steps.push('upscale');
  }

  return { image: current, steps, perspective };
}
