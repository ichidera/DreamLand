import { grayscaleData, type PixelImage } from './pixel-image';

/**
 * On-device capture quality checks for plan photos.
 *
 * These are advisory, plain-language checks measured before OCR: blur from the
 * variance of the Laplacian, exposure from a luminance histogram, glare from
 * clipped highlights, and image size. They never block a reading; severe
 * findings ask for a retake. The same metrics also pick one dominant capture
 * condition (shadowed, angled, dim, bright or far) that gates conditional prep.
 */
export const CAPTURE_HISTOGRAM_BINS = 256;
export const CLIPPED_HIGHLIGHT_LUMA = 250;
export const CLIPPED_SHADOW_LUMA = 8;

export const BLUR_WARNING_VARIANCE = 45;
export const BLUR_SEVERE_VARIANCE = 15;
export const EXPOSURE_DARK_MEAN_WARNING = 85;
export const EXPOSURE_DARK_MEAN_SEVERE = 55;
export const EXPOSURE_BRIGHT_MEAN_WARNING = 195;
export const EXPOSURE_BRIGHT_MEAN_SEVERE = 225;
export const EXPOSURE_LOW_CONTRAST_STDDEV_WARNING = 22;
export const EXPOSURE_LOW_CONTRAST_STDDEV_SEVERE = 12;
/** Bright photos with almost no tonal range are washed out; white paper with dark print still has range. */
export const BRIGHT_LOW_CONTRAST_MAX_STDDEV = 30;
export const GLARE_WARNING_RATIO = 0.02;
export const GLARE_SEVERE_RATIO = 0.08;
/** A bright scan whose clipped highlights are mostly the white page background is not glare. */
export const PAPER_BACKGROUND_CLIP_RATIO = 0.5;
export const SIZE_WARNING_LONG_EDGE_PX = 1024;
export const SIZE_SEVERE_LONG_EDGE_PX = 640;

const ILLUMINATION_GRID_COLUMNS = 4;
const ILLUMINATION_GRID_ROWS = 4;
const ILLUMINATION_BACKGROUND_PERCENTILE = 0.9;
const TEXT_SKEW_SAMPLE_EDGE_PX = 512;
const TEXT_SKEW_LOCAL_RADIUS = 6;
const TEXT_SKEW_INK_CONTRAST = 28;
const TEXT_SKEW_MAX_DEGREES = 15;
const TEXT_SKEW_PROJECTION_BIN_SCALE = 1.5;

/**
 * Condition thresholds sit in the gap between moderate real-photo lighting
 * variation and the stronger synthetic stress conditions.
 */
export const SHADOWED_CONDITION_MIN_ILLUMINATION_RANGE = 80;
export const ANGLED_CONDITION_MIN_SKEW_DEGREES = 4;
export const DIM_CONDITION_MAX_MEAN_LUMA = 165;
export const DIM_CONDITION_MAX_LUMA_STDDEV = 60;
export const BRIGHT_CONDITION_MIN_MEAN_LUMA = 220;
export const BRIGHT_CONDITION_MAX_CLIPPED_HIGHLIGHT_RATIO = 0.05;
export const FAR_CONDITION_MAX_LONG_EDGE_PX = 1200;

export type CaptureWarningCode = 'blur' | 'exposure' | 'glare' | 'size';
export type CaptureSeverity = 'warning' | 'severe';
/** Dominant capture condition used to enable conditional photo prep. */
export type CaptureCondition = 'bright' | 'dim' | 'shadowed' | 'angled' | 'far';

export interface CaptureMetrics {
  width: number;
  height: number;
  longEdge: number;
  megapixels: number;
  /** Variance of the 3x3 Laplacian over interior luminance pixels. */
  blurVariance: number;
  /** 256-bin luminance counts (0 = black, 255 = white). */
  histogram: number[];
  meanLuma: number;
  lumaStdDev: number;
  clippedShadowRatio: number;
  clippedHighlightRatio: number;
  glareRatio: number;
  /** Spread of the estimated paper brightness across a 4x4 grid. */
  illuminationRange: number;
  /** Document text-line skew measured from projection profiles, in degrees. */
  textSkewDegrees: number;
}

export interface CaptureWarning {
  code: CaptureWarningCode;
  severity: CaptureSeverity;
  message: string;
}

export interface CaptureAssessment {
  metrics: CaptureMetrics;
  warnings: CaptureWarning[];
  /** True when at least one finding is severe enough to ask for a retake. */
  retakeRecommended: boolean;
  /** The strongest detected lighting/framing condition, if any. */
  detectedCondition: CaptureCondition | null;
}

export const CAPTURE_WARNING_LABELS: Record<CaptureWarningCode, string> = {
  blur: 'Blur',
  exposure: 'Exposure',
  glare: 'Glare',
  size: 'Size',
};

const BLUR_MESSAGE = 'The photo looks blurry. Hold the phone steady and retake it in focus.';
const DARK_MESSAGE = 'The photo is too dark. Move to brighter, even light and retake it.';
const BRIGHT_MESSAGE = 'The photo is too bright or washed out. Reduce glare or exposure and retake it.';
const LOW_CONTRAST_MESSAGE = 'The photo has very little contrast. Use even light without shadows and retake it.';
const GLARE_MESSAGE = 'Bright glare is covering part of the plan. Tilt the phone away from the light and retake it.';

function safeDimension(value: number): number {
  return Number.isFinite(value) ? Math.max(0, Math.round(value)) : 0;
}

/** Variance of the 3x3 Laplacian on interior grayscale pixels. */
export function laplacianVariance(gray: Uint8Array, width: number, height: number): number {
  if (width < 3 || height < 3) return 0;
  let sum = 0;
  let sumSquares = 0;
  let count = 0;
  for (let y = 1; y < height - 1; y += 1) {
    for (let x = 1; x < width - 1; x += 1) {
      const index = y * width + x;
      const center = gray[index] ?? 0;
      const value =
        4 * center -
        (gray[index - 1] ?? 0) -
        (gray[index + 1] ?? 0) -
        (gray[index - width] ?? 0) -
        (gray[index + width] ?? 0);
      sum += value;
      sumSquares += value * value;
      count += 1;
    }
  }
  if (count === 0) return 0;
  const mean = sum / count;
  return Math.max(0, sumSquares / count - mean * mean);
}

/**
 * Spread between the brightest and darkest paper-background estimates across
 * a 4x4 grid. Each cell uses its 90th luminance percentile so dark ink does not
 * masquerade as lighting, while a shadow gradient drops whole cells.
 */
export function measureIlluminationRange(gray: Uint8Array, width: number, height: number): number {
  if (width < 1 || height < 1 || gray.length < width * height) return 0;
  let minimum = 255;
  let maximum = 0;
  let measuredCells = 0;
  const histogram = new Uint32Array(CAPTURE_HISTOGRAM_BINS);
  for (let row = 0; row < ILLUMINATION_GRID_ROWS; row += 1) {
    for (let column = 0; column < ILLUMINATION_GRID_COLUMNS; column += 1) {
      const x0 = Math.floor((column * width) / ILLUMINATION_GRID_COLUMNS);
      const x1 = Math.max(x0 + 1, Math.floor(((column + 1) * width) / ILLUMINATION_GRID_COLUMNS));
      const y0 = Math.floor((row * height) / ILLUMINATION_GRID_ROWS);
      const y1 = Math.max(y0 + 1, Math.floor(((row + 1) * height) / ILLUMINATION_GRID_ROWS));
      if (x0 >= width || y0 >= height) continue;
      const endX = Math.min(width, x1);
      const endY = Math.min(height, y1);
      histogram.fill(0);
      let count = 0;
      for (let y = y0; y < endY; y += 1) {
        for (let x = x0; x < endX; x += 1) {
          histogram[gray[y * width + x] ?? 0] += 1;
          count += 1;
        }
      }
      if (count === 0) continue;
      const target = Math.max(1, Math.round(count * ILLUMINATION_BACKGROUND_PERCENTILE));
      let cumulative = 0;
      let value = 0;
      for (let level = 0; level < CAPTURE_HISTOGRAM_BINS; level += 1) {
        cumulative += histogram[level] ?? 0;
        if (cumulative >= target) {
          value = level;
          break;
        }
      }
      minimum = Math.min(minimum, value);
      maximum = Math.max(maximum, value);
      measuredCells += 1;
    }
  }
  return measuredCells > 0 ? maximum - minimum : 0;
}

/**
 * Estimate document skew by projecting dark ink pixels over angles from -15°
 * to +15° and keeping the angle that produces the sharpest line profile.
 * Page-corner detection is unreliable on a photo with no visible page border,
 * so this works from the printed text itself.
 */
export function estimateTextSkewDegrees(gray: Uint8Array, width: number, height: number): number {
  if (width < 1 || height < 1 || gray.length < width * height) return 0;
  const step = Math.max(1, Math.round(Math.max(width, height) / TEXT_SKEW_SAMPLE_EDGE_PX));
  const sampledWidth = Math.floor(width / step);
  const sampledHeight = Math.floor(height / step);
  if (sampledWidth < 1 || sampledHeight < 1) return 0;
  const sampled = new Float32Array(sampledWidth * sampledHeight);
  for (let y = 0; y < sampledHeight; y += 1) {
    for (let x = 0; x < sampledWidth; x += 1) {
      sampled[y * sampledWidth + x] = gray[y * step * width + x * step] ?? 0;
    }
  }
  const integral = new Float64Array((sampledWidth + 1) * (sampledHeight + 1));
  for (let y = 0; y < sampledHeight; y += 1) {
    let rowSum = 0;
    for (let x = 0; x < sampledWidth; x += 1) {
      rowSum += sampled[y * sampledWidth + x] ?? 0;
      integral[(y + 1) * (sampledWidth + 1) + (x + 1)] =
        (integral[y * (sampledWidth + 1) + (x + 1)] ?? 0) + rowSum;
    }
  }
  const radius = TEXT_SKEW_LOCAL_RADIUS;
  const windowSize = (2 * radius + 1) * (2 * radius + 1);
  const points: number[] = [];
  for (let y = radius + 1; y < sampledHeight - radius - 1; y += 1) {
    for (let x = radius + 1; x < sampledWidth - radius - 1; x += 1) {
      const x0 = x - radius;
      const y0 = y - radius;
      const x1 = x + radius + 1;
      const y1 = y + radius + 1;
      const sum =
        (integral[y1 * (sampledWidth + 1) + x1] ?? 0) -
        (integral[y0 * (sampledWidth + 1) + x1] ?? 0) -
        (integral[y1 * (sampledWidth + 1) + x0] ?? 0) +
        (integral[y0 * (sampledWidth + 1) + x0] ?? 0);
      const localMean = sum / windowSize;
      if ((sampled[y * sampledWidth + x] ?? 0) < localMean - TEXT_SKEW_INK_CONTRAST) {
        points.push(x, y);
      }
    }
  }
  if (points.length === 0) return 0;
  let bestAngle = 0;
  let bestScore = -Infinity;
  for (let angle = -TEXT_SKEW_MAX_DEGREES; angle <= TEXT_SKEW_MAX_DEGREES; angle += 1) {
    const radians = (angle * Math.PI) / 180;
    const sine = Math.sin(radians);
    const cosine = Math.cos(radians);
    const bins = new Map<number, number>();
    for (let index = 0; index < points.length; index += 2) {
      const x = points[index] ?? 0;
      const y = points[index + 1] ?? 0;
      const bin = Math.round((y * cosine - x * sine) / TEXT_SKEW_PROJECTION_BIN_SCALE);
      bins.set(bin, (bins.get(bin) ?? 0) + 1);
    }
    let score = 0;
    for (const count of bins.values()) score += count * count;
    if (score > bestScore) {
      bestScore = score;
      bestAngle = angle;
    }
  }
  return bestAngle;
}

/**
 * Pick one dominant capture condition so overlapping flags do not stack
 * conflicting prep steps. Order matters: uneven light and skew are stronger
 * signals than tone or resolution alone.
 */
export function detectCaptureCondition(metrics: CaptureMetrics): CaptureCondition | null {
  if (metrics.illuminationRange >= SHADOWED_CONDITION_MIN_ILLUMINATION_RANGE) return 'shadowed';
  if (Math.abs(metrics.textSkewDegrees) >= ANGLED_CONDITION_MIN_SKEW_DEGREES) return 'angled';
  if (
    metrics.meanLuma <= DIM_CONDITION_MAX_MEAN_LUMA &&
    metrics.lumaStdDev <= DIM_CONDITION_MAX_LUMA_STDDEV
  ) {
    return 'dim';
  }
  if (
    metrics.meanLuma >= BRIGHT_CONDITION_MIN_MEAN_LUMA &&
    metrics.clippedHighlightRatio < BRIGHT_CONDITION_MAX_CLIPPED_HIGHLIGHT_RATIO
  ) {
    return 'bright';
  }
  if (
    metrics.longEdge > 0 &&
    metrics.longEdge <= FAR_CONDITION_MAX_LONG_EDGE_PX
  ) {
    return 'far';
  }
  return null;
}

export function measureCaptureQuality(image: PixelImage): CaptureMetrics {
  const width = safeDimension(image.width);
  const height = safeDimension(image.height);
  const pixelCount = Math.max(0, Math.min(width * height, Math.floor(image.data.length / 4)));
  const histogram = Array.from({ length: CAPTURE_HISTOGRAM_BINS }, () => 0);
  const gray = pixelCount === width * height ? grayscaleData({ ...image, width, height }) : new Uint8Array(pixelCount);

  let lumaSum = 0;
  let lumaSquareSum = 0;
  let clippedShadows = 0;
  let clippedHighlights = 0;
  for (let index = 0; index < pixelCount; index += 1) {
    const luma = gray[index] ?? 0;
    histogram[luma] = (histogram[luma] ?? 0) + 1;
    lumaSum += luma;
    lumaSquareSum += luma * luma;
    if (luma <= CLIPPED_SHADOW_LUMA) clippedShadows += 1;
    if (luma >= CLIPPED_HIGHLIGHT_LUMA) clippedHighlights += 1;
  }
  const meanLuma = pixelCount > 0 ? lumaSum / pixelCount : 0;
  const variance = pixelCount > 0 ? Math.max(0, lumaSquareSum / pixelCount - meanLuma * meanLuma) : 0;
  const clippedHighlightRatio = pixelCount > 0 ? clippedHighlights / pixelCount : 0;
  return {
    width,
    height,
    longEdge: Math.max(width, height),
    megapixels: (width * height) / 1_000_000,
    blurVariance: laplacianVariance(gray, width, height),
    histogram,
    meanLuma,
    lumaStdDev: Math.sqrt(variance),
    clippedShadowRatio: pixelCount > 0 ? clippedShadows / pixelCount : 0,
    clippedHighlightRatio,
    glareRatio: clippedHighlightRatio,
    illuminationRange: measureIlluminationRange(gray, width, height),
    textSkewDegrees: estimateTextSkewDegrees(gray, width, height),
  };
}

function severityFor(value: number, severeBelow: number, warningBelow: number): CaptureSeverity | null {
  if (value <= severeBelow) return 'severe';
  if (value <= warningBelow) return 'warning';
  return null;
}

export function assessCapture(metrics: CaptureMetrics): CaptureAssessment {
  const warnings: CaptureWarning[] = [];

  const blurSeverity = severityFor(
    metrics.blurVariance,
    BLUR_SEVERE_VARIANCE,
    BLUR_WARNING_VARIANCE,
  );
  if (blurSeverity) warnings.push({ code: 'blur', severity: blurSeverity, message: BLUR_MESSAGE });

  let exposure: { severity: CaptureSeverity; message: string } | null = null;
  const brightButFlat = metrics.lumaStdDev < BRIGHT_LOW_CONTRAST_MAX_STDDEV;
  if (metrics.meanLuma <= EXPOSURE_DARK_MEAN_SEVERE) {
    exposure = { severity: 'severe', message: DARK_MESSAGE };
  } else if (metrics.meanLuma <= EXPOSURE_DARK_MEAN_WARNING) {
    exposure = { severity: 'warning', message: DARK_MESSAGE };
  } else if (metrics.meanLuma >= EXPOSURE_BRIGHT_MEAN_SEVERE && brightButFlat) {
    exposure = { severity: 'severe', message: BRIGHT_MESSAGE };
  } else if (metrics.meanLuma >= EXPOSURE_BRIGHT_MEAN_WARNING && brightButFlat) {
    exposure = { severity: 'warning', message: BRIGHT_MESSAGE };
  } else if (metrics.lumaStdDev <= EXPOSURE_LOW_CONTRAST_STDDEV_SEVERE) {
    exposure = { severity: 'severe', message: LOW_CONTRAST_MESSAGE };
  } else if (metrics.lumaStdDev <= EXPOSURE_LOW_CONTRAST_STDDEV_WARNING) {
    exposure = { severity: 'warning', message: LOW_CONTRAST_MESSAGE };
  }
  if (exposure) warnings.push({ code: 'exposure', ...exposure });

  // White paper scans are naturally near the top of the histogram. Only treat
  // clipped highlights as glare when they are not just the bright page itself.
  const clippedPaperBackground =
    metrics.meanLuma >= EXPOSURE_BRIGHT_MEAN_WARNING &&
    metrics.clippedHighlightRatio >= PAPER_BACKGROUND_CLIP_RATIO;
  const glareRatio = clippedPaperBackground ? 0 : metrics.glareRatio;
  if (glareRatio >= GLARE_SEVERE_RATIO) {
    warnings.push({ code: 'glare', severity: 'severe', message: GLARE_MESSAGE });
  } else if (glareRatio >= GLARE_WARNING_RATIO) {
    warnings.push({ code: 'glare', severity: 'warning', message: GLARE_MESSAGE });
  }

  if (metrics.longEdge > 0 && metrics.longEdge <= SIZE_WARNING_LONG_EDGE_PX) {
    const severity: CaptureSeverity =
      metrics.longEdge <= SIZE_SEVERE_LONG_EDGE_PX ? 'severe' : 'warning';
    warnings.push({
      code: 'size',
      severity,
      message: `The photo is small (${metrics.width} × ${metrics.height} px). Move closer or use a higher-resolution photo so the numbers are larger.`,
    });
  }

  return {
    metrics,
    warnings,
    retakeRecommended: warnings.some((warning) => warning.severity === 'severe'),
    detectedCondition: detectCaptureCondition(metrics),
  };
}
