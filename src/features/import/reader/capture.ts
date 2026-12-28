import {
  assessCapture,
  measureCaptureQuality,
  type CaptureAssessment,
} from '../../../domain/survey/import/capture-quality';
import { createCanvas, context2d } from './canvas';

/** Keep browser-side checking quick even for very large phone photos. */
const CAPTURE_ANALYSIS_MAX_EDGE_PX = 1024;

/**
 * Measure a loaded image for blur, exposure, glare, size, uneven illumination
 * and text skew before OCR. Pixel analysis runs on a bounded copy; the size
 * finding uses the real image dimensions so a large photo is never reported
 * as small. The assessment also carries the detected capture condition used
 * to choose conditional prep.
 */
export function assessLoadedImage(image: HTMLImageElement | ImageBitmap): CaptureAssessment {
  const width =
    'naturalWidth' in image ? image.naturalWidth || image.width : image.width;
  const height =
    'naturalHeight' in image ? image.naturalHeight || image.height : image.height;
  if (width <= 0 || height <= 0) {
    throw new Error('The selected photo has no readable dimensions.');
  }
  const scale = Math.min(1, CAPTURE_ANALYSIS_MAX_EDGE_PX / Math.max(width, height));
  const analysisWidth = Math.max(1, Math.round(width * scale));
  const analysisHeight = Math.max(1, Math.round(height * scale));
  const canvas = createCanvas(analysisWidth, analysisHeight);
  const context = context2d(canvas);
  context.imageSmoothingEnabled = true;
  context.imageSmoothingQuality = 'high';
  context.drawImage(image, 0, 0, analysisWidth, analysisHeight);
  const pixels = context.getImageData(0, 0, analysisWidth, analysisHeight).data;
  const measured = measureCaptureQuality({
    width: analysisWidth,
    height: analysisHeight,
    data: pixels,
  });
  return assessCapture({
    ...measured,
    width,
    height,
    longEdge: Math.max(width, height),
    megapixels: (width * height) / 1_000_000,
  });
}
