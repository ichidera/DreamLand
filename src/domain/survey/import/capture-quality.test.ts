import { describe, expect, it } from 'vitest';
import {
  CAPTURE_HISTOGRAM_BINS,
  GLARE_SEVERE_RATIO,
  assessCapture,
  detectCaptureCondition,
  measureCaptureQuality,
} from './capture-quality';
import { createPixelImage, writeGray, type PixelImage } from './pixel-image';

function grayImage(
  width: number,
  height: number,
  valueAt: (x: number, y: number) => number,
): PixelImage {
  const image = createPixelImage(width, height);
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      writeGray(image.data, (y * width + x) * 4, valueAt(x, y));
    }
  }
  return image;
}

function checkerboard(width = 64, height = 64): PixelImage {
  return grayImage(width, height, (x, y) => ((x + y) % 2 === 0 ? 0 : 255));
}

describe('capture quality metrics', () => {
  it('measures zero Laplacian variance on a flat image and high variance on sharp edges', () => {
    const flat = measureCaptureQuality(grayImage(32, 32, () => 128));
    const sharp = measureCaptureQuality(checkerboard());
    expect(flat.blurVariance).toBeLessThan(1);
    expect(sharp.blurVariance).toBeGreaterThan(1000);
  });

  it('fills a 256-bin luminance histogram with one count per pixel', () => {
    const metrics = measureCaptureQuality(grayImage(20, 10, (x) => (x < 10 ? 40 : 210)));
    expect(metrics.histogram).toHaveLength(CAPTURE_HISTOGRAM_BINS);
    expect(metrics.histogram.reduce((sum, count) => sum + count, 0)).toBe(200);
    expect(metrics.histogram[40]).toBe(100);
    expect(metrics.histogram[210]).toBe(100);
    expect(metrics.meanLuma).toBeCloseTo(125, 5);
    expect(metrics.lumaStdDev).toBeCloseTo(85, 5);
  });

  it('reports size, megapixels and clipped highlight share', () => {
    const image = grayImage(100, 80, (x, y) => (x < 30 && y < 30 ? 255 : 128));
    const metrics = measureCaptureQuality(image);
    expect(metrics.width).toBe(100);
    expect(metrics.height).toBe(80);
    expect(metrics.longEdge).toBe(100);
    expect(metrics.megapixels).toBeCloseTo(0.008, 6);
    expect(metrics.glareRatio).toBeCloseTo(900 / 8000, 6);
    expect(metrics.clippedHighlightRatio).toBeGreaterThan(GLARE_SEVERE_RATIO);
  });

  it('measures uneven lighting across the page and dark ink-line skew', () => {
    const flat = measureCaptureQuality(grayImage(120, 120, () => 180));
    expect(flat.illuminationRange).toBe(0);
    const uneven = measureCaptureQuality(
      grayImage(120, 120, (x) => Math.round(70 + (x / 119) * 170)),
    );
    expect(uneven.illuminationRange).toBeGreaterThan(60);
    const slope = Math.tan((8 * Math.PI) / 180);
    const slanted = measureCaptureQuality(
      grayImage(256, 256, (x, y) => {
        const distance = ((y - 128 - (x - 128) * slope) % 40 + 40) % 40;
        return distance < 3 ? 20 : 245;
      }),
    );
    expect(Math.abs(slanted.textSkewDegrees)).toBeGreaterThanOrEqual(6);
    expect(Math.abs(slanted.textSkewDegrees)).toBeLessThanOrEqual(10);
    expect(flat.textSkewDegrees).toBe(0);
  });

  it('detects one dominant capture condition for conditional prep', () => {
    const sharp = measureCaptureQuality(checkerboard());
    const base = {
      ...sharp,
      width: 2000,
      height: 1500,
      longEdge: 2000,
      megapixels: 3,
      meanLuma: 200,
      lumaStdDev: 50,
      clippedHighlightRatio: 0.6,
      glareRatio: 0,
      illuminationRange: 0,
      textSkewDegrees: 0,
    };
    expect(detectCaptureCondition(base)).toBeNull();
    expect(detectCaptureCondition({ ...base, illuminationRange: 72, textSkewDegrees: 3 })).toBeNull();
    expect(detectCaptureCondition({ ...base, illuminationRange: 90, textSkewDegrees: -8 })).toBe(
      'shadowed',
    );
    expect(detectCaptureCondition({ ...base, textSkewDegrees: 4 })).toBe('angled');
    expect(detectCaptureCondition({ ...base, textSkewDegrees: -8, longEdge: 600 })).toBe('angled');
    expect(detectCaptureCondition({ ...base, meanLuma: 120, lumaStdDev: 25 })).toBe('dim');
    expect(detectCaptureCondition({ ...base, lumaStdDev: 25 })).toBeNull();
    expect(
      detectCaptureCondition({ ...base, meanLuma: 240, clippedHighlightRatio: 0.01 }),
    ).toBe('bright');
    expect(
      detectCaptureCondition({ ...base, meanLuma: 240, clippedHighlightRatio: 0.5, longEdge: 900 }),
    ).toBe('far');
    expect(assessCapture({ ...base, illuminationRange: 90 }).detectedCondition).toBe('shadowed');
  });

  it('flags severe blur, dark/bright exposure, glare and small size', () => {
    const sharp = measureCaptureQuality(checkerboard());
    const base = {
      ...sharp,
      width: 2000,
      height: 1500,
      longEdge: 2000,
      glareRatio: 0,
      clippedHighlightRatio: 0,
    };
    expect(assessCapture(base).warnings).toEqual([]);
    expect(assessCapture(base).retakeRecommended).toBe(false);

    const blurry = assessCapture({ ...base, blurVariance: 0 });
    expect(blurry.warnings).toEqual(
      expect.arrayContaining([expect.objectContaining({ code: 'blur', severity: 'severe' })]),
    );
    expect(blurry.retakeRecommended).toBe(true);

    const dark = assessCapture({ ...base, meanLuma: 30, lumaStdDev: 30 });
    expect(dark.warnings).toEqual(
      expect.arrayContaining([expect.objectContaining({ code: 'exposure', severity: 'severe' })]),
    );
    expect(dark.warnings.find((warning) => warning.code === 'exposure')?.message).toMatch(/too dark/i);

    const bright = assessCapture({ ...base, meanLuma: 240, lumaStdDev: 20 });
    expect(bright.warnings).toEqual(
      expect.arrayContaining([expect.objectContaining({ code: 'exposure', severity: 'severe' })]),
    );
    expect(bright.warnings.find((warning) => warning.code === 'exposure')?.message).toMatch(/too bright/i);

    const glare = assessCapture({ ...base, glareRatio: 0.2 });
    expect(glare.warnings).toEqual(
      expect.arrayContaining([expect.objectContaining({ code: 'glare', severity: 'severe' })]),
    );
    expect(glare.warnings.find((warning) => warning.code === 'glare')?.message).toMatch(/glare/i);

    const small = assessCapture({ ...base, width: 600, height: 400, longEdge: 600 });
    expect(small.warnings).toEqual(
      expect.arrayContaining([expect.objectContaining({ code: 'size', severity: 'severe' })]),
    );
    expect(small.warnings.find((warning) => warning.code === 'size')?.message).toContain('600 × 400');
    expect(small.retakeRecommended).toBe(true);
  });

  it('uses warning severity for borderline findings without automatically demanding a retake', () => {
    const sharp = measureCaptureQuality(checkerboard());
    const base = {
      ...sharp,
      width: 2000,
      height: 1500,
      longEdge: 2000,
      glareRatio: 0,
      clippedHighlightRatio: 0,
    };
    const borderline = assessCapture({
      ...base,
      blurVariance: 30,
      meanLuma: 205,
      lumaStdDev: 20,
      glareRatio: 0,
      width: 900,
      height: 700,
      longEdge: 900,
    });
    expect(borderline.warnings.map((warning) => warning.code)).toEqual(
      expect.arrayContaining(['blur', 'exposure', 'size']),
    );
    expect(borderline.warnings.every((warning) => warning.severity === 'warning')).toBe(true);
    expect(borderline.retakeRecommended).toBe(false);
  });

  it('does not treat a bright white page background and dark print as overexposure or glare', () => {
    const paper = grayImage(64, 64, (_x, y) => (y % 8 === 0 ? 20 : 255));
    const metrics = {
      ...measureCaptureQuality(paper),
      width: 2000,
      height: 1500,
      longEdge: 2000,
      megapixels: 3,
    };
    expect(metrics.meanLuma).toBeGreaterThan(200);
    expect(metrics.lumaStdDev).toBeGreaterThan(30);
    expect(metrics.clippedHighlightRatio).toBeGreaterThan(0.5);
    const assessment = assessCapture(metrics);
    expect(assessment.warnings).toEqual([]);
    expect(assessment.retakeRecommended).toBe(false);
  });
});
