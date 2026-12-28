import { grayscaleData, type PixelImage } from './pixel-image';

/**
 * On-device capture quality checks for plan photos.
 *
 * These are advisory, plain-language checks measured before OCR: blur from the
 * variance of the Laplacian, exposure from a luminance histogram, glare from
 * clipped highlights, and image size. They never block a reading; severe
 * findings ask for a retake.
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

export type CaptureWarningCode = 'blur' | 'exposure' | 'glare' | 'size';
export type CaptureSeverity = 'warning' | 'severe';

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
  };
}
