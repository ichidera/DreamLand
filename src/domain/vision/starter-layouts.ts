import { boundingBox } from '../geometry/vec';
import { polygonCentroid } from '../geometry/polygon';
import { roundPosition, createItem, applyItemPatch, nextItemLabel, type ItemKind, type VisionItem } from './types';
import {
  DEFAULT_GABLE_PITCH_DEG,
  DEFAULT_RIDGE_DIRECTION,
  type BuildingStyle,
} from './building-style';
import type { LengthUnit } from '../units/units';
import type { PlotGeometry } from '../survey/traverse';

export type StarterLayoutId = 'family-home' | 'small-farm' | 'rental-plots';
export type QuickAddId = 'house-drive' | 'garden-corner' | 'farm-bed';

export interface StarterLayoutDefinition {
  id: StarterLayoutId;
  name: string;
  description: string;
  includes: string;
}

export interface QuickAddDefinition {
  id: QuickAddId;
  label: string;
  description: string;
}

export const STARTER_LAYOUTS: readonly StarterLayoutDefinition[] = [
  {
    id: 'family-home',
    name: 'Family home with garden',
    description: 'A house, drive, lawn, path and a few trees and plants.',
    includes: 'House · driveway · lawn · path · 2 trees · 3 plants',
  },
  {
    id: 'small-farm',
    name: 'Small farm',
    description: 'Three crop beds, a small house, a path and two trees.',
    includes: '3 crop plots · house · path · 2 trees',
  },
  {
    id: 'rental-plots',
    name: 'Rental plots',
    description: 'Three small units sharing a walkway and drive, with lawn and a tree.',
    includes: '3 houses · path · driveway · lawn · tree',
  },
];

export const QUICK_ADD_PRESETS: readonly QuickAddDefinition[] = [
  { id: 'house-drive', label: 'House + drive', description: 'Adds a house with a driveway beside it.' },
  { id: 'garden-corner', label: 'Garden corner', description: 'Adds a lawn, two trees and two plants.' },
  { id: 'farm-bed', label: 'Farm bed', description: 'Adds two crop beds and a tree.' },
];

const FAMILY_HOME_STYLE: BuildingStyle = {
  roof: 'gable',
  pitchDeg: DEFAULT_GABLE_PITCH_DEG,
  ridge: DEFAULT_RIDGE_DIRECTION,
  wallColor: 'sage',
  roofColor: 'slate',
  windows: true,
};

interface Frame {
  minX: number;
  minY: number;
  maxX: number;
  maxY: number;
  width: number;
  height: number;
  cx: number;
  cy: number;
  unit: LengthUnit;
}

function frameFor(geometry: PlotGeometry, unit: LengthUnit): Frame {
  const box = boundingBox(geometry.vertices);
  const cx = (box.minX + box.maxX) / 2;
  const cy = (box.minY + box.maxY) / 2;
  return { ...box, cx, cy, unit };
}

function makeRect(
  kind: Exclude<ItemKind, 'tree' | 'plant' | 'fence'>,
  label: string,
  x: number,
  y: number,
  widthM: number,
  depthM: number,
  unit: LengthUnit,
  created: VisionItem[],
  rotationDeg = 0,
  style?: BuildingStyle,
): VisionItem {
  const base = createItem(kind, unit, { x: roundPosition(x), y: roundPosition(y) }, label);
  const patched = applyItemPatch(base, {
    x: roundPosition(x),
    y: roundPosition(y),
    widthM,
    depthM,
    rotationDeg,
    ...(style !== undefined ? { style } : {}),
  });
  created.push(patched);
  return patched;
}

function makeCircle(
  kind: 'tree' | 'plant',
  label: string,
  x: number,
  y: number,
  diameterM: number,
  unit: LengthUnit,
  created: VisionItem[],
): VisionItem {
  const base = createItem(kind, unit, { x: roundPosition(x), y: roundPosition(y) }, label);
  const patched = applyItemPatch(base, {
    x: roundPosition(x),
    y: roundPosition(y),
    diameterM,
  });
  created.push(patched);
  return patched;
}

function scaledWidth(base: number, frame: Frame, fraction: number): number {
  return Math.max(0.5, Math.min(base, frame.width * fraction));
}

function scaledDepth(base: number, frame: Frame, fraction: number): number {
  return Math.max(0.5, Math.min(base, frame.height * fraction));
}

function scaledDiameter(base: number, frame: Frame, fraction: number): number {
  return Math.max(0.25, Math.min(base, Math.min(frame.width, frame.height) * fraction));
}

/** Build a complete editable starting layout sized to the current plot's bounds. */
export function buildStarterLayout(id: StarterLayoutId, geometry: PlotGeometry, unit: LengthUnit): VisionItem[] {
  const frame = frameFor(geometry, unit);
  const { cx, cy, width: w, height: h } = frame;
  const created: VisionItem[] = [];

  if (id === 'family-home') {
    makeRect(
      'building',
      'House',
      cx,
      cy + h * 0.15,
      scaledWidth(unit === 'ft' ? 40 * 0.3048 : 12, frame, 0.38),
      scaledDepth(unit === 'ft' ? 30 * 0.3048 : 9, frame, 0.31),
      unit,
      created,
      0,
      FAMILY_HOME_STYLE,
    );
    makeRect(
      'road',
      'Driveway',
      cx + w * 0.32,
      cy - h * 0.02,
      scaledWidth(unit === 'ft' ? 12 * 0.3048 : 3.5, frame, 0.09),
      scaledDepth(unit === 'ft' ? 30 * 0.3048 : 9, frame, 0.3),
      unit,
      created,
    );
    makeRect(
      'lawn',
      'Lawn',
      cx - w * 0.25,
      cy - h * 0.2,
      scaledWidth(unit === 'ft' ? 50 * 0.3048 : 15, frame, 0.34),
      scaledDepth(unit === 'ft' ? 30 * 0.3048 : 8.1, frame, 0.27),
      unit,
      created,
    );
    makeRect(
      'path',
      'Garden path',
      cx + w * 0.1,
      cy - h * 0.12,
      scaledWidth(unit === 'ft' ? 32 * 0.3048 : 10, frame, 0.26),
      scaledDepth(unit === 'ft' ? 4 * 0.3048 : 1.2, frame, 0.05),
      unit,
      created,
    );
    const tree = scaledDiameter(unit === 'ft' ? 13 * 0.3048 : 4, frame, 0.12);
    makeCircle('tree', 'Tree', cx + w * 0.28, cy - h * 0.27, tree, unit, created);
    makeCircle('tree', 'Tree 2', cx - w * 0.34, cy + h * 0.28, tree, unit, created);
    const plant = Math.min(unit === 'ft' ? 2 * 0.3048 : 0.6, tree * 0.25);
    makeCircle('plant', 'Plant', cx - w * 0.08, cy - h * 0.08, plant, unit, created);
    makeCircle('plant', 'Plant 2', cx, cy - h * 0.08, plant, unit, created);
    makeCircle('plant', 'Plant 3', cx + w * 0.08, cy - h * 0.08, plant, unit, created);
    return created;
  }

  if (id === 'small-farm') {
    const cropWidth = scaledWidth(unit === 'ft' ? 32 * 0.3048 : 10, frame, 0.24);
    const cropDepth = scaledDepth(unit === 'ft' ? 32 * 0.3048 : 9.6, frame, 0.32);
    for (let index = 0; index < 3; index += 1) {
      const x = cx + (index - 1) * w * 0.25;
      makeRect('crop', index === 0 ? 'Crop plot' : `Crop plot ${index + 1}`, x, cy + h * 0.12, cropWidth, cropDepth, unit, created);
    }
    makeRect(
      'building',
      'Farmhouse',
      cx - w * 0.34,
      cy - h * 0.23,
      scaledWidth(unit === 'ft' ? 30 * 0.3048 : 9, frame, 0.18),
      scaledDepth(unit === 'ft' ? 24 * 0.3048 : 7.2, frame, 0.24),
      unit,
      created,
    );
    makeRect(
      'path',
      'Path',
      cx + w * 0.08,
      cy - h * 0.17,
      scaledWidth(unit === 'ft' ? 32 * 0.3048 : 10, frame, 0.3),
      scaledDepth(unit === 'ft' ? 4 * 0.3048 : 1.2, frame, 0.05),
      unit,
      created,
    );
    const tree = scaledDiameter(unit === 'ft' ? 13 * 0.3048 : 4, frame, 0.13);
    makeCircle('tree', 'Tree', cx + w * 0.35, cy - h * 0.25, tree, unit, created);
    makeCircle('tree', 'Tree 2', cx - w * 0.05, cy - h * 0.31, tree, unit, created);
    return created;
  }

  const unitWidth = scaledWidth(unit === 'ft' ? 30 * 0.3048 : 10, frame, 0.2);
  const unitDepth = scaledDepth(unit === 'ft' ? 25 * 0.3048 : 7.5, frame, 0.25);
  for (let index = 0; index < 3; index += 1) {
    const x = cx + (index - 1) * w * 0.27;
    makeRect('building', `Rental unit ${index + 1}`, x, cy + h * 0.16, unitWidth, unitDepth, unit, created);
  }
  makeRect(
    'path',
    'Shared walkway',
    cx,
    cy,
    scaledWidth(unit === 'ft' ? 100 * 0.3048 : 33, frame, 0.66),
    scaledDepth(unit === 'ft' ? 6 * 0.3048 : 1.8, frame, 0.06),
    unit,
    created,
  );
  makeRect(
    'road',
    'Shared drive',
    cx,
    cy - h * 0.2,
    scaledWidth(unit === 'ft' ? 12 * 0.3048 : 3.5, frame, 0.09),
    scaledDepth(unit === 'ft' ? 30 * 0.3048 : 9, frame, 0.3),
    unit,
    created,
  );
  makeRect(
    'lawn',
    'Shared lawn',
    cx - w * 0.26,
    cy - h * 0.23,
    scaledWidth(unit === 'ft' ? 43 * 0.3048 : 13, frame, 0.26),
    scaledDepth(unit === 'ft' ? 22 * 0.3048 : 6.6, frame, 0.22),
    unit,
    created,
  );
  makeCircle(
    'tree',
    'Tree',
    cx + w * 0.3,
    cy - h * 0.22,
    scaledDiameter(unit === 'ft' ? 13 * 0.3048 : 4, frame, 0.12),
    unit,
    created,
  );
  return created;
}

function labelFor(kind: ItemKind, existing: VisionItem[], created: VisionItem[]): string {
  return nextItemLabel(kind, [...existing, ...created]);
}

/** A small, movable cluster of items for quick-add buttons. */
export function buildQuickAdd(id: QuickAddId, geometry: PlotGeometry, unit: LengthUnit, existing: VisionItem[]): VisionItem[] {
  const frame = frameFor(geometry, unit);
  const { cx, cy, width: w, height: h } = frame;
  const vertexCenter = polygonCentroid(geometry.vertices);
  const slot = existing.length % 4;
  const offsetScale = Math.min(w, h) * 0.025 * slot;
  const ax = (Number.isFinite(vertexCenter.x) ? vertexCenter.x : cx) + offsetScale;
  const ay = (Number.isFinite(vertexCenter.y) ? vertexCenter.y : cy) - offsetScale;
  const created: VisionItem[] = [];

  if (id === 'house-drive') {
    makeRect(
      'building',
      labelFor('building', existing, created),
      ax - w * 0.06,
      ay + h * 0.03,
      scaledWidth(unit === 'ft' ? 40 * 0.3048 : 12, frame, 0.28),
      scaledDepth(unit === 'ft' ? 30 * 0.3048 : 9, frame, 0.24),
      unit,
      created,
    );
    makeRect(
      'road',
      labelFor('road', existing, created),
      ax + w * 0.2,
      ay - h * 0.02,
      scaledWidth(unit === 'ft' ? 12 * 0.3048 : 3.5, frame, 0.08),
      scaledDepth(unit === 'ft' ? 30 * 0.3048 : 9, frame, 0.26),
      unit,
      created,
    );
    return created;
  }

  if (id === 'garden-corner') {
    makeRect(
      'lawn',
      labelFor('lawn', existing, created),
      ax - w * 0.12,
      ay - h * 0.12,
      scaledWidth(unit === 'ft' ? 50 * 0.3048 : 15, frame, 0.28),
      scaledDepth(unit === 'ft' ? 30 * 0.3048 : 8.4, frame, 0.28),
      unit,
      created,
    );
    const tree = scaledDiameter(unit === 'ft' ? 13 * 0.3048 : 4, frame, 0.12);
    makeCircle('tree', labelFor('tree', existing, created), ax + w * 0.16, ay, tree, unit, created);
    makeCircle('tree', labelFor('tree', existing, created), ax - w * 0.28, ay + h * 0.22, tree, unit, created);
    const plant = Math.min(unit === 'ft' ? 2 * 0.3048 : 0.6, tree * 0.25);
    makeCircle('plant', labelFor('plant', existing, created), ax + w * 0.06, ay - h * 0.18, plant, unit, created);
    makeCircle('plant', labelFor('plant', existing, created), ax + w * 0.1, ay - h * 0.18, plant, unit, created);
    return created;
  }

  const cropWidth = scaledWidth(unit === 'ft' ? 32 * 0.3048 : 10, frame, 0.2);
  const cropDepth = scaledDepth(unit === 'ft' ? 32 * 0.3048 : 10, frame, 0.28);
  makeRect('crop', labelFor('crop', existing, created), ax - w * 0.12, ay + h * 0.02, cropWidth, cropDepth, unit, created);
  makeRect('crop', labelFor('crop', existing, created), ax + w * 0.12, ay + h * 0.02, cropWidth, cropDepth, unit, created);
  makeCircle(
    'tree',
    labelFor('tree', existing, created),
    ax + w * 0.3,
    ay - h * 0.2,
    scaledDiameter(unit === 'ft' ? 13 * 0.3048 : 4, frame, 0.12),
    unit,
    created,
  );
  return created;
}
