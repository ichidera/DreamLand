import { uid } from '../shared/ids';
import { METRES_PER_FOOT, type LengthUnit } from '../units/units';
import type { Vec2 } from '../geometry/vec';

export type ItemKind = 'building' | 'road' | 'crop' | 'tree';
export type RectKind = Exclude<ItemKind, 'tree'>;

interface ItemBase {
  id: string;
  kind: ItemKind;
  label: string;
  /** Centre of the footprint in world metres (x = east, y = north). */
  x: number;
  y: number;
}

export interface RectItem extends ItemBase {
  kind: RectKind;
  shape: 'rect';
  widthM: number;
  depthM: number;
  /** Counter-clockwise rotation in degrees, viewed north-up. */
  rotationDeg: number;
}

export interface CircleItem extends ItemBase {
  kind: 'tree';
  shape: 'circle';
  diameterM: number;
}

export type VisionItem = RectItem | CircleItem;

export interface ItemKindMeta {
  kind: ItemKind;
  name: string;
  hint: string;
  shape: 'rect' | 'circle';
  /** Strong stroke + label colour. */
  color: string;
  /** Solid fill for the footprint (inside the plot). */
  fill: string;
  /** Soft background for chips/list rows. */
  soft: string;
}

export const ITEM_KINDS: readonly ItemKind[] = ['building', 'road', 'crop', 'tree'];

export const ITEM_META: Record<ItemKind, ItemKindMeta> = {
  building: {
    kind: 'building',
    name: 'House',
    hint: 'Home or building footprint',
    shape: 'rect',
    color: '#a8502b',
    fill: '#e3ab8a',
    soft: '#f6e4d9',
  },
  road: {
    kind: 'road',
    name: 'Road',
    hint: 'Drive or access track',
    shape: 'rect',
    color: '#4f5a66',
    fill: '#b9c1ca',
    soft: '#e8ecf0',
  },
  crop: {
    kind: 'crop',
    name: 'Crop plot',
    hint: 'Farm bed or garden',
    shape: 'rect',
    color: '#6f7d22',
    fill: '#c9d189',
    soft: '#eff2d9',
  },
  tree: {
    kind: 'tree',
    name: 'Tree',
    hint: 'Single tree canopy',
    shape: 'circle',
    color: '#256140',
    fill: '#8fbb9c',
    soft: '#e0eee4',
  },
};

/**
 * Default footprints. Metric presets are round metric sizes; imperial presets are
 * round foot sizes (a 40 × 30 ft house is 12.19 × 9.14 m).
 */
export function defaultRectSize(kind: RectKind, unit: LengthUnit): { widthM: number; depthM: number } {
  const ft = (value: number) => value * METRES_PER_FOOT;
  switch (kind) {
    case 'building':
      return unit === 'ft' ? { widthM: ft(40), depthM: ft(30) } : { widthM: 12, depthM: 9 };
    case 'road':
      return unit === 'ft' ? { widthM: ft(60), depthM: ft(12) } : { widthM: 18, depthM: 3.5 };
    case 'crop':
      return unit === 'ft' ? { widthM: ft(32), depthM: ft(32) } : { widthM: 10, depthM: 10 };
  }
}

export function defaultTreeDiameterM(unit: LengthUnit): number {
  return unit === 'ft' ? 13 * METRES_PER_FOOT : 4;
}

/** Next default label for a kind: "House", "House 2", "House 3"… */
export function nextItemLabel(kind: ItemKind, existing: VisionItem[]): string {
  const base = ITEM_META[kind].name;
  const count = existing.filter((item) => item.kind === kind).length;
  return count === 0 ? base : `${base} ${count + 1}`;
}

export function createItem(kind: ItemKind, unit: LengthUnit, at: Vec2, label: string): VisionItem {
  const id = uid('item');
  const centre = { x: roundPosition(at.x), y: roundPosition(at.y) };
  if (kind === 'tree') {
    return {
      id,
      kind: 'tree',
      shape: 'circle',
      label,
      ...centre,
      diameterM: defaultTreeDiameterM(unit),
    };
  }
  const { widthM, depthM } = defaultRectSize(kind, unit);
  return {
    id,
    kind,
    shape: 'rect',
    label,
    ...centre,
    widthM,
    depthM,
    rotationDeg: 0,
  };
}

/** Positions are kept to the centimetre so dragged values stay readable. */
export function roundPosition(value: number): number {
  return Math.round(value * 100) / 100;
}

/** Smallest footprint dimension the inspector will accept. */
export const MIN_ITEM_SIZE_M = 0.05;

export type VisionItemPatch = Partial<{
  label: string;
  x: number;
  y: number;
  widthM: number;
  depthM: number;
  rotationDeg: number;
  diameterM: number;
}>;

export function applyItemPatch(item: VisionItem, patch: VisionItemPatch): VisionItem {
  if (item.shape === 'circle') {
    return {
      ...item,
      label: patch.label ?? item.label,
      x: patch.x ?? item.x,
      y: patch.y ?? item.y,
      diameterM:
        patch.diameterM !== undefined ? Math.max(patch.diameterM, MIN_ITEM_SIZE_M) : item.diameterM,
    };
  }
  return {
    ...item,
    label: patch.label ?? item.label,
    x: patch.x ?? item.x,
    y: patch.y ?? item.y,
    widthM: patch.widthM !== undefined ? Math.max(patch.widthM, MIN_ITEM_SIZE_M) : item.widthM,
    depthM: patch.depthM !== undefined ? Math.max(patch.depthM, MIN_ITEM_SIZE_M) : item.depthM,
    rotationDeg: patch.rotationDeg ?? item.rotationDeg,
  };
}
