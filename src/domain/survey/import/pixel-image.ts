/**
 * Small pixel helpers shared by capture checks and the local photo-prep
 * pipeline. Pure data in, pure data out: no DOM or image codecs here so the
 * same code runs in the browser and in Node-based tests.
 */
export interface PixelImage {
  width: number;
  height: number;
  /** RGBA, row-major, 8 bits per channel. */
  data: Uint8ClampedArray;
}

export function createPixelImage(width: number, height: number, fill = 255): PixelImage {
  const safeWidth = Math.max(1, Math.round(width));
  const safeHeight = Math.max(1, Math.round(height));
  const data = new Uint8ClampedArray(safeWidth * safeHeight * 4);
  const value = Math.max(0, Math.min(255, Math.round(fill)));
  for (let index = 0; index < data.length; index += 4) {
    data[index] = value;
    data[index + 1] = value;
    data[index + 2] = value;
    data[index + 3] = 255;
  }
  return { width: safeWidth, height: safeHeight, data };
}

export function clonePixelImage(image: PixelImage): PixelImage {
  return {
    width: image.width,
    height: image.height,
    data: new Uint8ClampedArray(image.data),
  };
}

export function rgbLuma(red: number, green: number, blue: number): number {
  return 0.299 * red + 0.587 * green + 0.114 * blue;
}

export function lumaAt(data: ArrayLike<number>, offset: number): number {
  return rgbLuma(data[offset] ?? 0, data[offset + 1] ?? 0, data[offset + 2] ?? 0);
}

export function writeGray(data: Uint8ClampedArray, offset: number, value: number, alpha = 255): void {
  const clamped = Math.max(0, Math.min(255, Math.round(value)));
  data[offset] = clamped;
  data[offset + 1] = clamped;
  data[offset + 2] = clamped;
  data[offset + 3] = alpha;
}

export function grayscaleData(image: PixelImage): Uint8Array {
  const pixels = image.width * image.height;
  const gray = new Uint8Array(pixels);
  for (let index = 0; index < pixels; index += 1) {
    gray[index] = Math.round(lumaAt(image.data, index * 4));
  }
  return gray;
}

export function rgbaFromGray(width: number, height: number, gray: ArrayLike<number>): PixelImage {
  const safeWidth = Math.max(1, Math.round(width));
  const safeHeight = Math.max(1, Math.round(height));
  const data = new Uint8ClampedArray(safeWidth * safeHeight * 4);
  const pixels = Math.min(gray.length, safeWidth * safeHeight);
  for (let index = 0; index < pixels; index += 1) {
    writeGray(data, index * 4, gray[index] ?? 255);
  }
  return { width: safeWidth, height: safeHeight, data };
}
