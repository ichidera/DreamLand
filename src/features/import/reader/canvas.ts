/** Canvas preparation shared by the whole-page and cropped local readers. */
import type { PixelImage } from '../../../domain/survey/import/pixel-image';

export function createCanvas(width: number, height: number): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(width));
  canvas.height = Math.max(1, Math.round(height));
  return canvas;
}

export function context2d(canvas: HTMLCanvasElement): CanvasRenderingContext2D {
  const context = canvas.getContext('2d', { willReadFrequently: true });
  if (!context) throw new Error('This browser cannot prepare images for reading.');
  return context;
}

export function canvasToPixelImage(canvas: HTMLCanvasElement): PixelImage {
  const image = context2d(canvas).getImageData(0, 0, canvas.width, canvas.height);
  return { width: canvas.width, height: canvas.height, data: image.data };
}

export function pixelImageToCanvas(image: PixelImage): HTMLCanvasElement {
  const canvas = createCanvas(image.width, image.height);
  const context = context2d(canvas);
  const pixels = new ImageData(new Uint8ClampedArray(image.data), image.width, image.height);
  context.putImageData(pixels, 0, 0);
  return canvas;
}

const LOW_DYNAMIC_RANGE = 120;
const LOW_STRETCH_MARGIN = 12;
const NORMAL_STRETCH_MARGIN = 8;
const LOW_PERCENTILE = 0.02;
const HIGH_PERCENTILE = 0.98;
const LOW_PIXEL_LUMA = 20;
const HIGH_PIXEL_LUMA = 235;

/** Grayscale + percentile contrast stretch so pencil lines and faint print separate. */
export function enhanceContrast(canvas: HTMLCanvasElement): void {
  const context = context2d(canvas);
  const image = context.getImageData(0, 0, canvas.width, canvas.height);
  const data = image.data;
  const histogram = new Uint32Array(256);
  let samples = 0;
  for (let i = 0; i < data.length; i += 16) {
    const r = data[i]!;
    const g = data[i + 1]!;
    const b = data[i + 2]!;
    const gray = Math.round(0.299 * r + 0.587 * g + 0.114 * b);
    data[i] = gray;
    data[i + 1] = gray;
    data[i + 2] = gray;
    histogram[gray]! += 1;
    samples += 1;
  }
  if (samples === 0) return;

  const lowTarget = samples * LOW_PERCENTILE;
  const highTarget = samples * HIGH_PERCENTILE;
  let cumulative = 0;
  let low = 0;
  let high = 255;
  for (let value = 0; value < 256; value += 1) {
    cumulative += histogram[value]!;
    if (cumulative >= lowTarget) {
      low = value;
      break;
    }
  }
  cumulative = 0;
  for (let value = 0; value < 256; value += 1) {
    cumulative += histogram[value]!;
    if (cumulative >= highTarget) {
      high = value;
      break;
    }
  }
  if (high - low < LOW_DYNAMIC_RANGE) {
    const lowStretch = Math.max(0, low - LOW_STRETCH_MARGIN);
    const highStretch = Math.min(255, high + LOW_STRETCH_MARGIN);
    stretchChannel(data, lowStretch, highStretch);
  } else if (low > LOW_PIXEL_LUMA || high < HIGH_PIXEL_LUMA) {
    const lowStretch = Math.max(0, low - NORMAL_STRETCH_MARGIN);
    const highStretch = Math.min(255, high + NORMAL_STRETCH_MARGIN);
    stretchChannel(data, lowStretch, highStretch);
  }
  context.putImageData(image, 0, 0);
}

function stretchChannel(data: Uint8ClampedArray, low: number, high: number): void {
  const span = Math.max(1, high - low);
  for (let i = 0; i < data.length; i += 4) {
    const stretched = Math.round(((data[i]! - low) / span) * 255);
    const clamped = Math.max(0, Math.min(255, stretched));
    data[i] = clamped;
    data[i + 1] = clamped;
    data[i + 2] = clamped;
  }
}

export interface DrawTransformedOptions {
  scale: number;
  angleDeg: number;
}

/**
 * Scale and rotate a prepared crop on a white canvas. The output grows to fit
 * the whole rotated crop so slanted labels are not clipped at the corners.
 */
export function drawTransformed(source: HTMLCanvasElement, options: DrawTransformedOptions): HTMLCanvasElement {
  const scale = Math.max(0.05, options.scale);
  const radians = (options.angleDeg * Math.PI) / 180;
  const needsTransform = Math.abs(scale - 1) > 1e-6 || Math.abs(options.angleDeg) > 1e-6;
  if (!needsTransform) return source;

  const cos = Math.abs(Math.cos(radians));
  const sin = Math.abs(Math.sin(radians));
  const target = createCanvas(
    (source.width * cos + source.height * sin) * scale,
    (source.width * sin + source.height * cos) * scale,
  );
  const context = context2d(target);
  context.fillStyle = '#ffffff';
  context.fillRect(0, 0, target.width, target.height);
  context.imageSmoothingEnabled = true;
  context.imageSmoothingQuality = 'high';
  context.translate(target.width / 2, target.height / 2);
  context.rotate(radians);
  context.scale(scale, scale);
  context.drawImage(source, -source.width / 2, -source.height / 2);
  return target;
}
