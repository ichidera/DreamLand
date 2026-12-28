import { describe, expect, it } from 'vitest';
import { createPixelImage, writeGray, type PixelImage } from './pixel-image';
import {
  CONDITIONAL_PREP_STEPS,
  DEFAULT_PREP_PIPELINE,
  applyAdaptiveThreshold,
  applyClahe,
  detectPageCorners,
  flattenBackground,
  hasNonPerspectivePrepSteps,
  mapBoxThroughPerspective,
  normalizePrepOptions,
  planPagePerspective,
  prepForCaptureCondition,
  runPrepPipeline,
  upscaleImage,
  warpPerspective,
  type PageCorners,
} from './prep';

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

function grayAt(image: PixelImage, x: number, y: number): number {
  return image.data[(y * image.width + x) * 4] ?? 0;
}

function meanGray(image: PixelImage): number {
  let sum = 0;
  for (let index = 0; index < image.data.length; index += 4) sum += image.data[index] ?? 0;
  return sum / (image.width * image.height);
}

function stdDevGray(image: PixelImage): number {
  const mean = meanGray(image);
  let squares = 0;
  for (let index = 0; index < image.data.length; index += 4) {
    const difference = (image.data[index] ?? 0) - mean;
    squares += difference * difference;
  }
  return Math.sqrt(squares / (image.width * image.height));
}

function pointInPolygon(x: number, y: number, points: PageCorners): boolean {
  const vertices = [points.topLeft, points.topRight, points.bottomRight, points.bottomLeft];
  let inside = false;
  for (let index = 0, previous = vertices.length - 1; index < vertices.length; previous = index++) {
    const a = vertices[index]!;
    const b = vertices[previous]!;
    const intersects =
      a.y > y !== b.y > y && x < ((b.x - a.x) * (y - a.y)) / (b.y - a.y) + a.x;
    if (intersects) inside = !inside;
  }
  return inside;
}

function trapezoid() {
  const corners: PageCorners = {
    topLeft: { x: 20, y: 10 },
    topRight: { x: 100, y: 14 },
    bottomRight: { x: 106, y: 80 },
    bottomLeft: { x: 14, y: 76 },
  };
  const image = grayImage(120, 90, (x, y) => (pointInPolygon(x, y, corners) ? 235 : 25));
  return { image, corners };
}

describe('photo preparation steps', () => {
  it('detects page corners and rectifies a trapezoid page', () => {
    const { image, corners } = trapezoid();
    const detected = detectPageCorners(image);
    expect(detected).not.toBeNull();
    expect(Math.abs((detected?.topLeft.x ?? 0) - corners.topLeft.x)).toBeLessThanOrEqual(2);
    expect(Math.abs((detected?.topRight.y ?? 0) - corners.topRight.y)).toBeLessThanOrEqual(2);
    expect(Math.abs((detected?.bottomRight.x ?? 0) - corners.bottomRight.x)).toBeLessThanOrEqual(2);
    expect(Math.abs((detected?.bottomLeft.y ?? 0) - corners.bottomLeft.y)).toBeLessThanOrEqual(2);

    const geometry = planPagePerspective(detected!);
    expect(geometry).not.toBeNull();
    const rectified = warpPerspective(image, geometry!);
    expect(rectified.width).toBeGreaterThan(75);
    expect(rectified.height).toBeGreaterThan(60);
    expect(meanGray(rectified)).toBeGreaterThan(180);
    const mapped = mapBoxThroughPerspective(
      { x0: 0.45, y0: 0.45, x1: 0.55, y1: 0.55 },
      geometry!,
      image.width,
      image.height,
    );
    expect((mapped.x0 + mapped.x1) / 2).toBeCloseTo(0.5, 1);
    expect((mapped.y0 + mapped.y1) / 2).toBeCloseTo(0.5, 1);
  });

  it('flattens a strong illumination gradient while keeping dark print dark', () => {
    const image = grayImage(128, 128, (x) => (x % 16 < 2 ? 30 : 90 + Math.round((x / 127) * 110)));
    const backgroundBeforeBright = grayAt(image, 110, 40);
    const backgroundBeforeDark = grayAt(image, 20, 40);
    expect(backgroundBeforeBright - backgroundBeforeDark).toBeGreaterThan(70);

    const flattened = flattenBackground(image);
    const backgroundBright = grayAt(flattened, 110, 40);
    const backgroundDark = grayAt(flattened, 20, 40);
    expect(backgroundBright).toBeGreaterThan(220);
    expect(backgroundDark).toBeGreaterThan(220);
    expect(Math.abs(backgroundBright - backgroundDark)).toBeLessThan(25);
    expect(grayAt(flattened, 0, 40)).toBeLessThan(backgroundDark - 80);
  });

  it('thresholds text under an uneven background with adaptive local statistics', () => {
    const image = grayImage(96, 96, (x) => (x >= 44 && x <= 46 ? 40 : 100 + Math.round((x / 95) * 110)));
    const thresholded = applyAdaptiveThreshold(image);
    expect(grayAt(thresholded, 45, 48)).toBe(0);
    expect(grayAt(thresholded, 20, 48)).toBe(255);
    expect(grayAt(thresholded, 80, 20)).toBe(255);
    const values = new Set<number>();
    for (let index = 0; index < thresholded.data.length; index += 4) {
      values.add(thresholded.data[index] ?? 0);
    }
    expect([...values].sort((a, b) => a - b)).toEqual([0, 255]);
  });

  it('increases local contrast with CLAHE', () => {
    const image = grayImage(96, 96, (x, y) => 110 + Math.round((x / 95) * 25) + ((x + y) % 8 < 2 ? -8 : 0));
    const beforeStdDev = stdDevGray(image);
    const enhanced = applyClahe(image);
    expect(enhanced.width).toBe(image.width);
    expect(enhanced.height).toBe(image.height);
    expect(stdDevGray(enhanced)).toBeGreaterThan(beforeStdDev * 1.2);
  });

  it('upscales with plain bilinear interpolation and stable corner values', () => {
    const source = grayImage(2, 2, (x, y) => {
      if (x === 0 && y === 0) return 0;
      if (x === 1 && y === 0) return 100;
      if (x === 0 && y === 1) return 150;
      return 255;
    });
    const upscaled = upscaleImage(source, 2);
    expect(upscaled.width).toBe(4);
    expect(upscaled.height).toBe(4);
    expect(grayAt(upscaled, 0, 0)).toBe(0);
    expect(grayAt(upscaled, 3, 0)).toBe(100);
    expect(grayAt(upscaled, 0, 3)).toBe(150);
    expect(grayAt(upscaled, 3, 3)).toBe(255);
    for (let y = 0; y < 4; y += 1) {
      for (let x = 0; x < 4; x += 1) {
        expect(grayAt(upscaled, x, y)).toBeGreaterThanOrEqual(0);
        expect(grayAt(upscaled, x, y)).toBeLessThanOrEqual(255);
      }
    }
    expect(grayAt(upscaled, 1, 1)).toBeGreaterThan(0);
    expect(grayAt(upscaled, 1, 1)).toBeLessThan(255);
    const same = upscaleImage(source, 1);
    expect(same).not.toBe(source);
    expect(same.data).toEqual(source.data);
  });

  it('runs each pipeline step only when switched on and in the documented order', () => {
    const { image } = trapezoid();
    const off = runPrepPipeline(image);
    expect(off.steps).toEqual([]);
    expect(off.image.data).toEqual(image.data);
    expect(hasNonPerspectivePrepSteps(normalizePrepOptions())).toBe(false);

    const flattenedThenThreshold = runPrepPipeline(image, {
      backgroundFlatten: true,
      tone: 'adaptive-threshold',
    });
    expect(flattenedThenThreshold.steps).toEqual(['background-flatten', 'adaptive-threshold']);
    expect(hasNonPerspectivePrepSteps(normalizePrepOptions({ tone: 'clahe' }))).toBe(true);

    const claheUpscaled = runPrepPipeline(image, { tone: 'clahe', upscale: true, upscaleFactor: 2 });
    expect(claheUpscaled.steps).toEqual(['clahe', 'upscale']);
    expect(claheUpscaled.image.width).toBe(image.width * 2);
    expect(claheUpscaled.image.height).toBe(image.height * 2);

    const perspective = runPrepPipeline(image, { perspective: true });
    expect(perspective.steps).toEqual(['perspective']);
    expect(perspective.perspective).not.toBeNull();
    expect(perspective.image.width).toBeGreaterThan(70);
  });

  it('keeps defaults all-off and enables only evidence-backed conditional steps', () => {
    expect(DEFAULT_PREP_PIPELINE).toEqual({
      perspective: false,
      backgroundFlatten: false,
      tone: 'none',
      upscale: false,
      upscaleFactor: 2,
      corners: null,
    });
    expect(CONDITIONAL_PREP_STEPS.shadowed).toEqual(['background-flatten', 'clahe']);
    expect(CONDITIONAL_PREP_STEPS.far).toEqual(['background-flatten']);
    expect(prepForCaptureCondition(null)).toEqual(DEFAULT_PREP_PIPELINE);
    expect(prepForCaptureCondition('bright')).toEqual(DEFAULT_PREP_PIPELINE);
    expect(prepForCaptureCondition('dim')).toEqual(DEFAULT_PREP_PIPELINE);
    expect(prepForCaptureCondition('angled')).toEqual(DEFAULT_PREP_PIPELINE);
    expect(prepForCaptureCondition('shadowed')).toMatchObject({
      backgroundFlatten: true,
      tone: 'clahe',
      perspective: false,
      upscale: false,
    });
    expect(prepForCaptureCondition('far')).toMatchObject({
      backgroundFlatten: true,
      tone: 'none',
      perspective: false,
      upscale: false,
    });
  });
});
