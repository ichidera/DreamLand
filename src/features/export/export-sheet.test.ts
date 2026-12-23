import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { DISCLAIMER_TEXT } from '../../domain/survey/disclaimer';
import { geometryFromCoordinates } from '../../domain/survey/traverse';
import { shapeEstimateNote } from '../../domain/survey/simple-draft';
import { computeFit } from '../../domain/vision/fit';
import { createItem } from '../../domain/vision/types';
import { ExportSheet } from './ExportSheet';

const PLOT = geometryFromCoordinates([
  { x: 0, y: 0 },
  { x: 50, y: 0 },
  { x: 50, y: 30 },
  { x: 0, y: 30 },
])!;

describe('ExportSheet', () => {
  it('includes the layout, plot size, legend and visualization-only notice', () => {
    const items = [createItem('building', 'm', { x: 20, y: 15 }, 'Family house')];
    const fit = computeFit(PLOT, items);
    const markup = renderToStaticMarkup(
      createElement(ExportSheet, {
        plotName: 'My plot',
        geometry: PLOT,
        items,
        fit,
        unit: 'm',
        dateLabel: '21 Dec 2026',
      }),
    );
    expect(markup).toContain('My plot');
    expect(markup).toContain('1,500.00 m²');
    expect(markup).toContain('Family house');
    expect(markup).toContain(DISCLAIMER_TEXT);
  });

  it('prints an unmistakable estimate banner alongside the sheet when the outline was estimated', () => {
    const fit = computeFit(PLOT, []);
    const note = shapeEstimateNote('quad')!;
    const markup = renderToStaticMarkup(
      createElement(ExportSheet, {
        plotName: 'Four-sided plot',
        geometry: PLOT,
        items: [],
        fit,
        unit: 'm',
        dateLabel: '21 Dec 2026',
        shapeNote: note,
      }),
    );
    expect(markup).toContain('data-testid="export-estimate-banner"');
    expect(markup).toContain('ESTIMATE — NOT SURVEYED');
    const text = markup.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
    expect(text).toContain(note);
    expect(text).toContain(DISCLAIMER_TEXT);
  });
});
