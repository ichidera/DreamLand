import { describe, expect, it } from 'vitest';
import {
  CROP_ROTATION_ANGLES,
  CROP_WHITELIST,
  DEFAULT_CROP_READ_STRATEGY,
  anchoringForCropCandidate,
  candidatesForCropPass,
  chooseCropCandidate,
  clampNormalizedBox,
  cropLikelyTooSmall,
  cropRotationAngles,
  cropSourceSizePx,
  isLowResolutionPhoto,
  isUsableCropBox,
  normalizeCropOcrText,
  normalizedBoxArea,
  type CropPassReading,
} from './crop';

const pass = (text: string, confidence = 70, rotationDeg = 0): CropPassReading => ({
  text,
  confidence,
  rotationDeg,
});

describe('crop reading helpers', () => {
  it('keeps the whitelist to one-value characters', () => {
    expect(CROP_WHITELIST).toContain('°');
    expect(CROP_WHITELIST).toContain("'");
    expect(CROP_WHITELIST).toContain('"');
    expect(CROP_WHITELIST).toContain('N');
    expect(CROP_WHITELIST).toContain('S');
    expect(CROP_WHITELIST).toContain('E');
    expect(CROP_WHITELIST).toContain('W');
    expect(CROP_WHITELIST).not.toMatch(/[A-DF-MO-RT-VX-Za-z]/);
  });

  it('uses a full circle of rotations only when requested', () => {
    expect(cropRotationAngles(false)).toEqual([0]);
    expect(cropRotationAngles(true)).toEqual(CROP_ROTATION_ANGLES);
    expect(CROP_ROTATION_ANGLES).toHaveLength(12);
    expect(CROP_ROTATION_ANGLES.at(-1)).toBe(330);
  });

  it('defaults to upscaling and rotations, not the losing ablations', () => {
    expect(DEFAULT_CROP_READ_STRATEGY).toEqual({
      rotations: true,
      upscale: true,
      whitelist: false,
      singleLine: false,
    });
  });

  it('recovers a decimal point split into a space by low-resolution OCR', () => {
    expect(normalizeCropOcrText('12 5m')).toBe('12.5m');
    expect(normalizeCropOcrText('45 0')).toBe('45.0');
    expect(normalizeCropOcrText('N12 30 45 E')).toBe('N12 30 45 E');
    expect(candidatesForCropPass(pass('12 5m'))[0]).toMatchObject({
      kind: 'distance',
      text: '12.5',
    });
  });

  it('tolerates common bearing delimiter and degree-symbol OCR swaps in crops', () => {
    expect(normalizeCropOcrText('179° 12" 45"')).toBe(`179°12'45"`);
    expect(normalizeCropOcrText('177° 35°')).toBe(`177°35'`);
    expect(normalizeCropOcrText(`N80o29'00"W`)).toBe(`N80°29'00"W`);
    // A decimal followed by a quote is usually a distance, so leave it alone.
    expect(normalizeCropOcrText('78.7"')).toBe('78.7"');
    expect(candidatesForCropPass(pass('179° 12" 45"'))[0]).toMatchObject({
      kind: 'bearing',
      text: `179°12'45"`,
    });
    expect(candidatesForCropPass(pass('177° 35°'))[0]).toMatchObject({
      kind: 'bearing',
      text: `177°35'`,
    });
    expect(candidatesForCropPass(pass('78.7"'))[0]).toMatchObject({
      kind: 'distance',
      text: '78.7',
    });
  });

  it('normalises reversed boxes and clamps them to the image', () => {
    expect(clampNormalizedBox({ x0: 0.8, y0: -0.2, x1: 0.1, y1: 1.4 })).toEqual({
      x0: 0.1,
      y0: 0,
      x1: 0.8,
      y1: 1,
    });
    expect(normalizedBoxArea({ x0: 0.2, y0: 0.2, x1: 0.6, y1: 0.7 })).toBeCloseTo(0.2);
  });

  it('rejects boxes too small for the reader', () => {
    expect(isUsableCropBox({ x0: 0.1, y0: 0.1, x1: 0.101, y1: 0.2 })).toBe(false);
    expect(isUsableCropBox({ x0: 0.1, y0: 0.1, x1: 0.2, y1: 0.2 })).toBe(true);
  });

  it('flags a missed crop when source pixels or the photo are too small', () => {
    expect(isLowResolutionPhoto(1024, 768)).toBe(true);
    expect(isLowResolutionPhoto(1025, 768)).toBe(false);
    expect(isLowResolutionPhoto(0, 768)).toBe(false);
    expect(cropSourceSizePx({ x0: 0.1, y0: 0.2, x1: 0.15, y1: 0.3 }, 2000, 1500)).toEqual({
      width: 100,
      height: 150,
    });
    expect(cropLikelyTooSmall({ x0: 0.1, y0: 0.1, x1: 0.108, y1: 0.2 }, 2000, 1500)).toBe(true);
    expect(cropLikelyTooSmall({ x0: 0.1, y0: 0.1, x1: 0.2, y1: 0.2 }, 800, 600)).toBe(true);
    expect(cropLikelyTooSmall({ x0: 0.1, y0: 0.1, x1: 0.2, y1: 0.2 }, 2000, 1500)).toBe(false);
    expect(cropLikelyTooSmall({ x0: 0.1, y0: 0.1, x1: 0.2, y1: 0.2 }, 0, 0)).toBe(false);
  });

  it('parses one line into a single value candidate', () => {
    expect(candidatesForCropPass(pass('60.25m'))[0]).toMatchObject({
      kind: 'distance',
      text: '60.25',
      unitHint: 'm',
    });
    expect(candidatesForCropPass(pass("N45°30'15\"W"))[0]).toMatchObject({
      kind: 'bearing',
      text: "N45°30'15\"W",
    });
    expect(candidatesForCropPass(pass(''))).toEqual([]);
  });

  it('reports anchoring and coverage for a crop line', () => {
    const [candidate] = candidatesForCropPass(pass('15°'));
    expect(candidate).toBeDefined();
    expect(anchoringForCropCandidate(pass('15°'), candidate!).anchored).toBe(true);
  });

  it('prefers an anchored full reading over an unanchored fragment', () => {
    const choice = chooseCropCandidate(
      [pass('W15°0', 80, 0), pass('20.00', 90, 90)],
      { x0: 0.1, y0: 0.1, x1: 0.4, y1: 0.2 },
      '1',
      'crop',
    );
    expect(choice?.candidate.text).toBe('20.00');
    expect(choice?.rotationDeg).toBe(90);
  });

  it('returns no choice when every pass is empty', () => {
    expect(
      chooseCropCandidate(
        [pass(''), pass('   ')],
        { x0: 0.1, y0: 0.1, x1: 0.4, y1: 0.2 },
        '1',
        'crop',
      ),
    ).toBeNull();
  });
});
