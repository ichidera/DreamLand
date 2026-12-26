import type { Vec2 } from '../geometry/vec';
import { uid } from '../shared/ids';
import { METRES_PER_FOOT, type LengthUnit } from '../units/units';
import { normalizeBuildingStyle, type BuildingStyle } from './building-style';

export type {
  BuildingStyle,
  ResolvedBuildingStyle,
  RidgeDirection,
  RoofColorId,
  RoofType,
  WallColorId,
} from './building-style';

export type RectKind = 'building' | 'road' | 'path' | 'pool' | 'lawn' | 'crop';
export type CircleKind = 'tree' | 'plant';
export type LineKind = 'fence';
export type ItemKind = RectKind | CircleKind | LineKind;

/** Broad land-use groups used for the fit breakdown. */
export type ItemCategory = 'built' | 'paved' | 'planted' | 'water' | 'open';

interface ItemBase {
  id: string;
  kind: ItemKind;
  label: string;
  /** Centre of the footprint in world metres (x = east, y = north). */
  x: number;
  y: number;
  /** Locked items can be selected and renamed but not dragged or resized. */
  locked?: boolean;
}

export interface RectItem extends ItemBase {
  kind: RectKind;
  shape: 'rect';
  widthM: number;
  depthM: number;
  /** Counter-clockwise rotation in degrees, viewed north-up. */
  rotationDeg: number;
  /** Building height to eaves in metres; only used by the 3D illustration. */
  heightM?: number;
  /** Optional 3D house style; absent keeps the original unstyled flat box. */
  style?: BuildingStyle;
}

export interface CircleItem extends ItemBase {
  kind: CircleKind;
  shape: 'circle';
  diameterM: number;
  /** Tree or plant height in metres; only used by the 3D illustration. */
  heightM?: number;
}

/** A fence is a single line: it reports length and clearance but has no area. */
export interface LineItem extends ItemBase {
  kind: LineKind;
  shape: 'line';
  lengthM: number;
  /** Counter-clockwise rotation in degrees for the line's direction, viewed north-up. */
  rotationDeg: number;
}

export type VisionItem = RectItem | CircleItem | LineItem;
/** Items that cover ground area and take part in coverage/overlap maths. */
export type AreaVisionItem = RectItem | CircleItem;

export function isLineItem(item: VisionItem): item is LineItem {
  return item.shape === 'line';
}

export interface ItemKindMeta {
  kind: ItemKind;
  name: string;
  hint: string;
  shape: 'rect' | 'circle' | 'line';
  /** Land-use group, or null for line-only items (fences). */
  category: ItemCategory | null;
  /** Strong stroke + label colour. */
  color: string;
  /** Solid fill for the footprint (inside the plot). */
  fill: string;
  /** Soft background for chips/list rows. */
  soft: string;
}

export const ITEM_CATEGORIES: readonly ItemCategory[] = ['built', 'paved', 'planted', 'water', 'open'];

export const ITEM_CATEGORY_META: Record<ItemCategory, { name: string; hint: string; color: string }> = {
  built: { name: 'Built', hint: 'Buildings and roofed structures', color: '#a8502b' },
  paved: { name: 'Paved', hint: 'Driveways and paths', color: '#4f5a66' },
  planted: { name: 'Planted', hint: 'Beds, trees and garden plants', color: '#52752f' },
  water: { name: 'Water', hint: 'Pool or pond water', color: '#1f6f8b' },
  open: { name: 'Open lawn', hint: 'Lawn kept as open green space', color: '#5c8f3d' },
};

export const ITEM_KINDS: readonly ItemKind[] = [
  'building',
  'road',
  'path',
  'pool',
  'lawn',
  'crop',
  'tree',
  'plant',
  'fence',
];

export const ITEM_META: Record<ItemKind, ItemKindMeta> = {
  building: {
    kind: 'building',
    name: 'House',
    hint: 'Home or building footprint',
    shape: 'rect',
    category: 'built',
    color: '#a8502b',
    fill: '#e3ab8a',
    soft: '#f6e4d9',
  },
  road: {
    kind: 'road',
    name: 'Driveway',
    hint: 'Drive or access track',
    shape: 'rect',
    category: 'paved',
    color: '#4f5a66',
    fill: '#b9c1ca',
    soft: '#e8ecf0',
  },
  path: {
    kind: 'path',
    name: 'Path',
    hint: 'Garden path or stepping-stone walk',
    shape: 'rect',
    category: 'paved',
    color: '#806b4c',
    fill: '#dcc8a8',
    soft: '#f4ecdf',
  },
  pool: {
    kind: 'pool',
    name: 'Pool',
    hint: 'Swimming pool or pond',
    shape: 'rect',
    category: 'water',
    color: '#1f6f8b',
    fill: '#8fcad9',
    soft: '#e1f1f5',
  },
  lawn: {
    kind: 'lawn',
    name: 'Lawn',
    hint: 'Grass or open green space',
    shape: 'rect',
    category: 'open',
    color: '#4f7d34',
    fill: '#b8d897',
    soft: '#eaf3df',
  },
  crop: {
    kind: 'crop',
    name: 'Crop plot',
    hint: 'Farm bed or vegetable garden',
    shape: 'rect',
    category: 'planted',
    color: '#6f7d22',
    fill: '#c9d189',
    soft: '#eff2d9',
  },
  tree: {
    kind: 'tree',
    name: 'Tree',
    hint: 'Mature tree canopy',
    shape: 'circle',
    category: 'planted',
    color: '#256140',
    fill: '#8fbb9c',
    soft: '#e0eee4',
  },
  plant: {
    kind: 'plant',
    name: 'Plant',
    hint: 'Shrub, flower bed or young plant',
    shape: 'circle',
    category: 'planted',
    color: '#3c7a54',
    fill: '#b5d9bf',
    soft: '#e6f2e9',
  },
  fence: {
    kind: 'fence',
    name: 'Fence',
    hint: 'Boundary or garden fence line',
    shape: 'line',
    category: null,
    color: '#7a5a3a',
    fill: '#dcc5a5',
    soft: '#f2e9dc',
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
    case 'path':
      return unit === 'ft' ? { widthM: ft(32), depthM: ft(4) } : { widthM: 10, depthM: 1.2 };
    case 'pool':
      return unit === 'ft' ? { widthM: ft(26), depthM: ft(13) } : { widthM: 8, depthM: 4 };
    case 'lawn':
      return unit === 'ft' ? { widthM: ft(50), depthM: ft(40) } : { widthM: 15, depthM: 12 };
    case 'crop':
      return unit === 'ft' ? { widthM: ft(32), depthM: ft(32) } : { widthM: 10, depthM: 10 };
  }
}

export function defaultCircleDiameterM(kind: CircleKind, unit: LengthUnit): number {
  switch (kind) {
    case 'tree':
      return unit === 'ft' ? 13 * METRES_PER_FOOT : 4;
    case 'plant':
      return unit === 'ft' ? 2 * METRES_PER_FOOT : 0.6;
  }
}

export function defaultTreeDiameterM(unit: LengthUnit): number {
  return defaultCircleDiameterM('tree', unit);
}

export function defaultFenceLengthM(unit: LengthUnit): number {
  return unit === 'ft' ? 60 * METRES_PER_FOOT : 20;
}

/** Default height in metres for kinds that rise out of the ground; null for flat kinds. */
export function defaultHeightM(kind: ItemKind, unit: LengthUnit): number | null {
  const ft = (value: number) => value * METRES_PER_FOOT;
  switch (kind) {
    case 'building':
      return unit === 'ft' ? ft(10) : 3;
    case 'tree':
      return unit === 'ft' ? ft(20) : 6;
    case 'plant':
      return unit === 'ft' ? ft(2) : 0.6;
    default:
      return null;
  }
}

/** Stored height when present, otherwise the unit-appropriate default. */
export function itemHeightM(item: VisionItem, unit: LengthUnit): number {
  if (isLineItem(item)) return 0;
  return item.heightM ?? defaultHeightM(item.kind, unit) ?? 0;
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
  if (kind === 'tree' || kind === 'plant') {
    return {
      id,
      kind,
      shape: 'circle',
      label,
      ...centre,
      diameterM: defaultCircleDiameterM(kind, unit),
      heightM: defaultHeightM(kind, unit) ?? undefined,
    };
  }
  if (kind === 'fence') {
    return {
      id,
      kind: 'fence',
      shape: 'line',
      label,
      ...centre,
      lengthM: defaultFenceLengthM(unit),
      rotationDeg: 0,
    };
  }
  const { widthM, depthM } = defaultRectSize(kind, unit);
  const heightM = defaultHeightM(kind, unit);
  return {
    id,
    kind,
    shape: 'rect',
    label,
    ...centre,
    widthM,
    depthM,
    rotationDeg: 0,
    ...(heightM !== null ? { heightM } : {}),
  };
}

/** Positions are kept to the centimetre so dragged values stay readable. */
export function roundPosition(value: number): number {
  return Math.round(value * 100) / 100;
}

/** Smallest footprint dimension the inspector will accept. */
export const MIN_ITEM_SIZE_M = 0.05;
/** Smallest height the inspector will accept for buildings/trees/plants. */
export const MIN_ITEM_HEIGHT_M = 0.2;
/** Height used to draw the simple illustrated fence in the 3D view. */
export const FENCE_HEIGHT_M = 1.1;

export type VisionItemPatch = Partial<{
  label: string;
  x: number;
  y: number;
  widthM: number;
  depthM: number;
  rotationDeg: number;
  diameterM: number;
  heightM: number;
  lengthM: number;
  locked: boolean;
  style: BuildingStyle;
}>;

export function applyItemPatch(item: VisionItem, patch: VisionItemPatch): VisionItem {
  const lockedPatch = patch.locked !== undefined ? { locked: patch.locked } : {};
  if (item.shape === 'line') {
    return {
      ...item,
      ...lockedPatch,
      label: patch.label ?? item.label,
      x: patch.x ?? item.x,
      y: patch.y ?? item.y,
      lengthM: patch.lengthM !== undefined ? Math.max(patch.lengthM, MIN_ITEM_SIZE_M) : item.lengthM,
      rotationDeg: patch.rotationDeg ?? item.rotationDeg,
    };
  }
  if (item.shape === 'circle') {
    const nextHeight = patch.heightM !== undefined ? Math.max(patch.heightM, MIN_ITEM_HEIGHT_M) : item.heightM;
    return {
      ...item,
      ...lockedPatch,
      label: patch.label ?? item.label,
      x: patch.x ?? item.x,
      y: patch.y ?? item.y,
      diameterM:
        patch.diameterM !== undefined ? Math.max(patch.diameterM, MIN_ITEM_SIZE_M) : item.diameterM,
      ...(nextHeight !== undefined ? { heightM: nextHeight } : {}),
    };
  }
  const canHaveHeight = item.kind === 'building';
  const nextHeight =
    canHaveHeight && patch.heightM !== undefined
      ? Math.max(patch.heightM, MIN_ITEM_HEIGHT_M)
      : item.heightM;
  const nextStyle =
    item.kind === 'building' && patch.style !== undefined
      ? normalizeBuildingStyle(patch.style) ?? item.style
      : item.style;
  return {
    ...item,
    ...lockedPatch,
    label: patch.label ?? item.label,
    x: patch.x ?? item.x,
    y: patch.y ?? item.y,
    widthM: patch.widthM !== undefined ? Math.max(patch.widthM, MIN_ITEM_SIZE_M) : item.widthM,
    depthM: patch.depthM !== undefined ? Math.max(patch.depthM, MIN_ITEM_SIZE_M) : item.depthM,
    rotationDeg: patch.rotationDeg ?? item.rotationDeg,
    ...(nextHeight !== undefined ? { heightM: nextHeight } : {}),
    ...(item.kind === 'building' && nextStyle !== undefined ? { style: nextStyle } : {}),
  };
}
