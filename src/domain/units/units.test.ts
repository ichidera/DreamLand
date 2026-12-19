import { describe, expect, it } from 'vitest';
import {
  areaToSqMetres,
  formatArea,
  formatAreaCompanion,
  formatAreaDelta,
  formatEditable,
  formatLength,
  fromMetres,
  parseNumberInput,
  sqMetresToArea,
  toMetres,
} from './units';

const NBSP = '\u00A0';

describe('unit conversion', () => {
  it('round-trips metres and feet', () => {
    expect(toMetres(100, 'ft')).toBeCloseTo(30.48, 9);
    expect(fromMetres(30.48, 'ft')).toBeCloseTo(100, 9);
    expect(toMetres(42, 'm')).toBe(42);
  });

  it('converts areas by the square of the length factor', () => {
    expect(areaToSqMetres(1000, 'ft')).toBeCloseTo(92.90304, 6);
    expect(sqMetresToArea(92.90304, 'ft')).toBeCloseTo(1000, 6);
  });
});

describe('formatting', () => {
  it('formats lengths and areas in the chosen display unit', () => {
    expect(formatLength(12.5, 'm')).toBe('12.50 m');
    expect(formatLength(30.48, 'ft')).toBe('100.00 ft');
    expect(formatArea(1779.043, 'm')).toBe('1,779.04 m²');
    // Keep "sq ft" together as one wrapping unit.
    expect(formatArea(92.90304, 'ft')).toBe(`1,000.00 sq${NBSP}ft`);
    expect(formatAreaCompanion(17790.43, 'm')).toBe('1.78 ha');
    expect(formatAreaCompanion(40468.564224, 'ft')).toBe('10.00 acres');
    expect(formatAreaDelta(-12.3, 'm')).toBe('−12.30 m²');
    expect(formatAreaDelta(12.3, 'm')).toBe('+12.30 m²');
  });

  it('returns a dash for non-finite values', () => {
    expect(formatLength(Number.NaN, 'm')).toBe('—');
    expect(formatArea(Number.POSITIVE_INFINITY, 'ft')).toBe('—');
  });

  it('formats editable values without trailing zeros', () => {
    expect(formatEditable(12.5)).toBe('12.5');
    expect(formatEditable(12.004)).toBe('12');
    expect(formatEditable(Number.NaN)).toBe('');
  });
});

describe('parseNumberInput', () => {
  it('accepts commas and trailing units', () => {
    expect(parseNumberInput('1,500.25')).toBe(1500.25);
    expect(parseNumberInput(' 36.5 m ')).toBe(36.5);
    expect(parseNumberInput("40'")).toBe(40);
    expect(parseNumberInput('-12')).toBe(-12);
  });

  it('rejects text without a number', () => {
    expect(parseNumberInput('')).toBeNull();
    expect(parseNumberInput('  -  ')).toBeNull();
    expect(parseNumberInput('abc')).toBeNull();
  });
});
