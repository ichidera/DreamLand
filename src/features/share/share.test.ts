import { describe, expect, it } from 'vitest';
import { DISCLAIMER_TEXT } from '../../domain/survey/disclaimer';
import type { FitSummary } from '../../domain/vision/fit';
import { buildShareSummary } from './share';

const fit: FitSummary = {
  plotAreaM2: 1779.04,
  usedAreaM2: 473.05,
  openSpaceAreaM2: 1305.99,
  coveragePct: 26.59,
  categoryAreasM2: { built: 117, paved: 78.05, planted: 13.24, water: 32, open: 180 },
  items: {},
  itemsOutside: ['a'],
  overlapPairs: [{ a: 'a', b: 'b', areaM2: 2 }],
};

describe('share summary', () => {
  it('includes metrics, every land-use category, view label, disclaimer and privacy line', () => {
    const text = buildShareSummary({
      plotName: '  Five-sided plot  ',
      fit,
      itemCount: 9,
      unit: 'm',
      viewMode: 'flat',
    });
    expect(text.split('\n')[0]).toBe('Five-sided plot — DreamLand layout');
    expect(text).toContain('Plot area: 1,779.04 m²');
    expect(text).toContain('Coverage: 27% · 473.05 m² covered · 1,305.99 m² free');
    expect(text).toContain('Built 117.00 m²');
    expect(text).toContain('Paved 78.05 m²');
    expect(text).toContain('Planted 13.24 m²');
    expect(text).toContain('Water 32.00 m²');
    expect(text).toContain('Open lawn 180.00 m²');
    expect(text).toContain('Items: 9 · 1 outside or crossing · 1 overlap');
    expect(text).toContain('View: Flat plan to scale');
    expect(text).toContain(DISCLAIMER_TEXT);
    expect(text).toContain('Made locally with DreamLand — no data uploaded.');
  });

  it('uses the plot fallback name, imperial units and 3D note', () => {
    const text = buildShareSummary({
      plotName: '   ',
      fit,
      itemCount: 1,
      unit: 'ft',
      viewMode: 'perspective',
    });
    expect(text.split('\n')[0]).toBe('My plot — DreamLand layout');
    expect(text).toContain('sq\u00A0ft');
    expect(text).toContain('View: 3D illustration (not to scale)');
    expect(text).toContain('Illustration, not to scale');
  });
});
