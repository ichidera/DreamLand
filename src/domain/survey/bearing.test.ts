import { describe, expect, it } from 'vitest';
import {
  formatBearingQuadrant,
  formatBearingWholeCircle,
  normalizeAzimuth,
  parseBearing,
} from './bearing';

function parseOk(input: string) {
  const result = parseBearing(input);
  if (!result.ok) throw new Error(`Expected "${input}" to parse, got: ${result.error}`);
  return result.value;
}

describe('parseBearing — whole-circle', () => {
  it('reads degrees, minutes and seconds', () => {
    const b = parseOk('89°12\'45"');
    expect(b.style).toBe('whole-circle');
    expect(b.azimuthDeg).toBeCloseTo(89 + 12 / 60 + 45 / 3600, 9);
    expect(b.text).toBe('89°12\'45"');
  });

  it('accepts space separated and colon separated DMS', () => {
    expect(parseOk('89 12 45').azimuthDeg).toBeCloseTo(parseOk('89:12:45').azimuthDeg, 9);
    expect(parseOk('89 12 45').text).toBe('89°12\'45"');
  });

  it('reads degrees and minutes without seconds', () => {
    const b = parseOk('88°08\'');
    expect(b.azimuthDeg).toBeCloseTo(88 + 8 / 60, 9);
    expect(b.text).toBe('88°08\'00"');
  });

  it('reads decimal degrees', () => {
    expect(parseOk('78.7').azimuthDeg).toBeCloseTo(78.7, 9);
    expect(parseOk('78.7°').text).toBe('78°42\'00"');
  });

  it('allows decimal seconds', () => {
    expect(parseOk('12 30 15.5').azimuthDeg).toBeCloseTo(12 + 30 / 60 + 15.5 / 3600, 9);
  });

  it('wraps 360 to 0 and rejects bearings of 360 or more', () => {
    expect(parseOk('0').azimuthDeg).toBe(0);
    expect(parseBearing('360').ok).toBe(false);
    expect(parseBearing('361 00 00').ok).toBe(false);
  });
});

describe('parseBearing — quadrant', () => {
  it('converts N…W into a whole-circle azimuth', () => {
    const b = parseOk('N80°29\'00"W');
    expect(b.style).toBe('quadrant');
    expect(b.azimuthDeg).toBeCloseTo(360 - (80 + 29 / 60), 9);
    expect(b.text).toBe('N80°29\'00"W');
  });

  it('converts all four quadrants correctly', () => {
    expect(parseOk('N45°00\'00"E').azimuthDeg).toBeCloseTo(45, 9);
    expect(parseOk('S45°00\'00"E').azimuthDeg).toBeCloseTo(135, 9);
    expect(parseOk('S45°00\'00"W').azimuthDeg).toBeCloseTo(225, 9);
    expect(parseOk('N45°00\'00"W').azimuthDeg).toBeCloseTo(315, 9);
  });

  it('is case-insensitive and tolerates spacing', () => {
    const b = parseOk('s 77 45 00 e');
    expect(b.azimuthDeg).toBeCloseTo(180 - (77 + 45 / 60), 9);
    expect(b.text).toBe('S77°45\'00"E');
  });

  it('accepts decimal degree quadrant angles', () => {
    expect(parseOk('N 12.5 E').azimuthDeg).toBeCloseTo(12.5, 9);
    expect(parseOk('N 12.5 E').text).toBe('N12°30\'00"E');
  });

  it('accepts the 90° edge and normalises it', () => {
    expect(parseOk('N90°00\'00"E').azimuthDeg).toBe(90);
    expect(parseOk('S90°00\'00"W').azimuthDeg).toBe(270);
    expect(parseOk('N0°00\'00"W').azimuthDeg).toBe(0);
  });

  it('rejects quadrant angles above 90°', () => {
    const result = parseBearing('N95°00\'00"E');
    expect(result.ok).toBe(false);
  });
});

describe('parseBearing — invalid input', () => {
  it.each(['', '   ', 'abc', '12 60', '12 30 60', '88.5 30', '12 30.5 10', 'N45', '45 E', '-12'])(
    'rejects "%s"',
    (input) => {
      expect(parseBearing(input).ok).toBe(false);
    },
  );
});

describe('formatting', () => {
  it('formats whole-circle bearings back to DMS', () => {
    expect(formatBearingWholeCircle(89 + 12 / 60 + 45 / 3600)).toBe('89°12\'45"');
    expect(formatBearingWholeCircle(0)).toBe('0°00\'00"');
  });

  it('formats azimuths as quadrant bearings', () => {
    expect(formatBearingQuadrant(360 - (80 + 29 / 60))).toBe('N80°29\'00"W');
    expect(formatBearingQuadrant(180 - (77 + 45 / 60))).toBe('S77°45\'00"E');
    expect(formatBearingQuadrant(90)).toBe('N90°00\'00"E');
  });

  it('normalises azimuths into [0, 360)', () => {
    expect(normalizeAzimuth(-90)).toBe(270);
    expect(normalizeAzimuth(720)).toBe(0);
    expect(normalizeAzimuth(360.5)).toBeCloseTo(0.5, 9);
  });
});
