import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { geometryFromCoordinates } from '../../../domain/survey/traverse';
import { computeFit } from '../../../domain/vision/fit';
import { applyItemPatch, createItem, type RectItem } from '../../../domain/vision/types';
import { PerspectiveScene } from './PerspectiveScene';
import { mixHex } from './colors';
import { createOrbitCamera, DEFAULT_CAMERA_ANGLES, fitPerspectiveView } from './project';

const PLOT = geometryFromCoordinates([
  { x: 0, y: 0 },
  { x: 50, y: 0 },
  { x: 50, y: 30 },
  { x: 0, y: 30 },
])!;

function baseHouse(label = 'Family house'): RectItem {
  const item = createItem('building', 'm', { x: 22, y: 15 }, label);
  if (item.shape !== 'rect') throw new Error('building must be a rectangle');
  return item;
}

function styledHouse(patch: Parameters<typeof applyItemPatch>[1], label = 'Styled house'): RectItem {
  const item = applyItemPatch(baseHouse(label), patch);
  if (item.shape !== 'rect') throw new Error('building must be a rectangle');
  return item;
}

function renderScene(items: Parameters<typeof computeFit>[1]): string {
  const fit = computeFit(PLOT, items);
  const camera = createOrbitCamera(PLOT.vertices, DEFAULT_CAMERA_ANGLES);
  const transform = fitPerspectiveView(PLOT.vertices, camera, 900, 640, 50);
  return renderToStaticMarkup(
    createElement(PerspectiveScene, {
      geometry: PLOT,
      items,
      fit,
      unit: 'm',
      transform,
      camera,
    }),
  );
}

describe('PerspectiveScene styled buildings', () => {
  it('renders a legacy building without style through the original flat-box path', () => {
    const markup = renderScene([baseHouse()]);
    expect(markup).toContain('Family house');
    expect(markup).not.toContain('data-roof-face');
    expect(markup).not.toContain('data-opening');
    expect(markup).not.toContain('data-flat-roof-inset');
    expect(markup).not.toContain('data-style-building');
  });

  it('draws gable roof faces, wall shading and perspective window/door openings', () => {
    const item = styledHouse({
      widthM: 10,
      depthM: 8,
      heightM: 3,
      style: {
        roof: 'gable',
        pitchDeg: 30,
        ridge: 'long',
        wallColor: 'sage',
        roofColor: 'slate',
        windows: true,
      },
    });
    const markup = renderScene([item]);
    expect(markup).toContain('data-roof-face="slope"');
    expect(markup).toContain('data-roof-face="gable"');
    expect(markup).toContain('data-opening="window"');
    expect(markup).toContain('data-opening="door"');
    expect(markup).not.toContain('data-flat-roof-inset');
    const wallStroke = mixHex('#a9bca3', '#2c2a24', 0.5);
    const roofStroke = mixHex('#56616e', '#221d19', 0.55);
    expect(markup).toContain(`stroke="${wallStroke}"`);
    expect(markup).toContain(`stroke="${roofStroke}"`);
    expect(markup).toContain('Styled house');

    const roofFaceIndex = markup.indexOf('data-roof-face="slope"');
    const firstOpeningIndex = markup.indexOf('data-opening="window"');
    const wallFaceIndex = markup.indexOf(`stroke="${wallStroke}"`);
    expect(wallFaceIndex).toBeGreaterThan(-1);
    expect(firstOpeningIndex).toBeGreaterThan(wallFaceIndex);
    expect(roofFaceIndex).toBeGreaterThan(firstOpeningIndex);
  });

  it('renders a flat-roofed style without windows and with its parapet detail', () => {
    const item = styledHouse({
      style: {
        roof: 'flat',
        wallColor: 'sand',
        roofColor: 'brown',
        windows: false,
      },
    });
    const markup = renderScene([item]);
    expect(markup).toContain('data-roof-face="flat"');
    expect(markup).toContain('data-flat-roof-inset="true"');
    expect(markup).not.toContain('data-opening');
    expect(markup).not.toContain('data-roof-face="gable"');
    expect(markup).not.toContain('data-roof-face="slope"');
  });

  it('renders square hip roofs with triangular faces and no gable ends', () => {
    const item = styledHouse({
      widthM: 8,
      depthM: 8,
      heightM: 6,
      style: {
        roof: 'hip',
        pitchDeg: 25,
        wallColor: 'terracotta',
        roofColor: 'dark-red',
        windows: true,
      },
    });
    const markup = renderScene([item]);
    expect(markup).toContain('data-roof-face="slope"');
    expect(markup).not.toContain('data-roof-face="gable"');
    expect(markup).not.toContain('NaN');
    expect(markup).toContain('data-opening="door"');
  });
});
