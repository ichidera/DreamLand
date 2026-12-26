import { formatNumber, fromMetres, sqMetresToArea, type LengthUnit } from '../units/units';
import {
  DEFAULT_RIDGE_DIRECTION,
  STOREY_HEIGHT_M,
  buildingStylesEqual,
  defaultPitchForRoof,
  mergeBuildingStylePatch,
  normalizeBuildingStyle,
  resolveBuildingStyle,
  type BuildingStyle,
  type RidgeDirection,
  type RoofType,
} from './building-style';
import type { RectItem, VisionItem } from './types';

export const BUILDING_PRESET_IDS = [
  'cabin',
  'cottage-1-bed',
  'bungalow-2-bed',
  'bungalow-3-bed',
  'bungalow-4-bed',
  'family-home-2-storey',
  'duplex',
  'modern-flat',
  'row-unit',
  'staff-quarters',
  'garage-double',
  'farm-barn',
] as const;

export type BuildingPresetId = (typeof BUILDING_PRESET_IDS)[number];

export interface BuildingPreset {
  id: BuildingPresetId;
  name: string;
  widthM: number;
  depthM: number;
  storeys: number;
  roof: RoofType;
  /** Only set when a preset differs from its roof's default pitch. */
  pitchDeg?: number;
  ridge?: RidgeDirection;
}

const PRESET_DEFINITIONS: Record<
  BuildingPresetId,
  Omit<BuildingPreset, 'id'> & { roof: RoofType }
> = {
  cabin: {
    name: 'Cabin / tiny home',
    widthM: 3,
    depthM: 6,
    storeys: 1,
    roof: 'gable',
  },
  'cottage-1-bed': {
    name: '1-bedroom cottage',
    widthM: 6,
    depthM: 8,
    storeys: 1,
    roof: 'gable',
  },
  'bungalow-2-bed': {
    name: '2-bedroom bungalow',
    widthM: 9,
    depthM: 11,
    storeys: 1,
    roof: 'hip',
  },
  'bungalow-3-bed': {
    name: '3-bedroom bungalow',
    widthM: 11,
    depthM: 13,
    storeys: 1,
    roof: 'hip',
  },
  'bungalow-4-bed': {
    name: '4-bedroom bungalow',
    widthM: 13,
    depthM: 15,
    storeys: 1,
    roof: 'hip',
  },
  'family-home-2-storey': {
    name: 'Two-storey family home',
    widthM: 9,
    depthM: 12,
    storeys: 2,
    roof: 'gable',
  },
  duplex: {
    name: 'Duplex',
    widthM: 10,
    depthM: 12,
    storeys: 2,
    roof: 'hip',
  },
  'modern-flat': {
    name: 'Modern flat-roof house',
    widthM: 8,
    depthM: 14,
    storeys: 2,
    roof: 'flat',
  },
  'row-unit': {
    name: 'Row/terrace unit',
    widthM: 5,
    depthM: 12,
    storeys: 2,
    roof: 'gable',
  },
  'staff-quarters': {
    name: 'Staff/guest quarters',
    widthM: 5,
    depthM: 6,
    storeys: 1,
    roof: 'flat',
  },
  'garage-double': {
    name: 'Garage (double)',
    widthM: 6,
    depthM: 6,
    storeys: 1,
    roof: 'gable',
  },
  'farm-barn': {
    name: 'Farm shed / barn',
    widthM: 8,
    depthM: 16,
    storeys: 1,
    roof: 'gable',
    pitchDeg: 20,
    ridge: 'long',
  },
};

export const BUILDING_PRESETS: readonly BuildingPreset[] = BUILDING_PRESET_IDS.map((id) => ({
  id,
  ...PRESET_DEFINITIONS[id],
}));

/** Shown next to presets so a rough example size never reads as approval or code. */
export const BUILDING_PRESET_NOTE =
  'Typical, edit freely — sizes are starting points, not building code or a design.';

export function isBuildingPresetId(value: unknown): value is BuildingPresetId {
  return typeof value === 'string' && (BUILDING_PRESET_IDS as readonly string[]).includes(value);
}

export function getBuildingPreset(id: unknown): BuildingPreset | undefined {
  if (!isBuildingPresetId(id)) return undefined;
  return BUILDING_PRESETS.find((preset) => preset.id === id);
}

export function presetHeightM(preset: BuildingPreset): number {
  return preset.storeys * STOREY_HEIGHT_M;
}

export function presetPitchDeg(preset: BuildingPreset): number | undefined {
  if (preset.roof === 'flat') return undefined;
  return preset.pitchDeg ?? defaultPitchForRoof(preset.roof);
}

/** Size rounded sensibly for the owner's display unit while data stays in metres. */
export function formatPresetLength(metres: number, unit: LengthUnit): string {
  const display = fromMetres(metres, unit);
  if (unit === 'ft') return formatNumber(Math.round(display), 0);
  const rounded = Math.round(display * 10) / 10;
  return formatNumber(rounded, Number.isInteger(rounded) ? 0 : 1);
}

export function formatPresetSize(preset: BuildingPreset, unit: LengthUnit): string {
  const label = unit === 'ft' ? 'ft' : 'm';
  return `${formatPresetLength(preset.widthM, unit)} × ${formatPresetLength(preset.depthM, unit)} ${label}`;
}

export function formatPresetFloorArea(preset: BuildingPreset, unit: LengthUnit): string {
  const areaM2 = preset.widthM * preset.depthM;
  const value = Math.round(sqMetresToArea(areaM2, unit));
  return unit === 'ft' ? `${formatNumber(value, 0)} sq ft` : `${formatNumber(value, 0)} m²`;
}

export function formatPresetRoof(preset: BuildingPreset): string {
  const pitch = presetPitchDeg(preset);
  if (!pitch) return 'Flat roof';
  return `${preset.roof === 'gable' ? 'Gable' : 'Hip'} roof · ${pitch}°`;
}

export function formatStoreys(storeys: number): string {
  return `${storeys} ${storeys === 1 ? 'storey' : 'storeys'}`;
}

/**
 * Apply a preset's size, storeys and roof as one item update, preserving
 * position, rotation, label, lock state, colours and facade preference.
 */
export function applyBuildingPreset(item: RectItem, preset: BuildingPreset): RectItem {
  const current = resolveBuildingStyle(item.style);
  const pitchDeg = presetPitchDeg(preset);
  const style = normalizeBuildingStyle({
    roof: preset.roof,
    pitchDeg,
    ridge: preset.roof === 'gable' ? preset.ridge ?? DEFAULT_RIDGE_DIRECTION : undefined,
    wallColor: current.wallColor,
    roofColor: current.roofColor,
    windows: current.windows,
  });
  return {
    ...item,
    widthM: preset.widthM,
    depthM: preset.depthM,
    heightM: presetHeightM(preset),
    ...(style ? { style } : {}),
  };
}

export interface ItemUpdateResult {
  items: VisionItem[];
  changed: boolean;
}

/** Apply a preset to unlocked selected buildings in one immutable result. */
export function applyBuildingPresetToItems(
  items: VisionItem[],
  ids: Iterable<string>,
  presetId: BuildingPresetId,
): ItemUpdateResult {
  const preset = getBuildingPreset(presetId);
  if (!preset) return { items, changed: false };
  const idSet = new Set(ids);
  let changed = false;
  const nextItems = items.map((item) => {
    if (!idSet.has(item.id) || item.locked) return item;
    if (item.shape !== 'rect' || item.kind !== 'building') return item;
    const updated = applyBuildingPreset(item, preset);
    const same =
      updated.widthM === item.widthM &&
      updated.depthM === item.depthM &&
      updated.heightM === item.heightM &&
      buildingStylesEqual(item.style, updated.style);
    if (same) return item;
    changed = true;
    return updated;
  });
  return changed ? { items: nextItems, changed } : { items, changed: false };
}

/** Apply a style patch to unlocked selected buildings in one immutable result. */
export function applyBuildingStylePatchToItems(
  items: VisionItem[],
  ids: Iterable<string>,
  patch: Partial<BuildingStyle>,
): ItemUpdateResult {
  const hasPatch = Object.values(patch).some((value) => value !== undefined);
  if (!hasPatch) return { items, changed: false };
  const idSet = new Set(ids);
  let changed = false;
  const nextItems = items.map((item) => {
    if (!idSet.has(item.id) || item.locked) return item;
    if (item.shape !== 'rect' || item.kind !== 'building') return item;
    const merged = mergeBuildingStylePatch(item.style, patch);
    if (buildingStylesEqual(item.style, merged)) return item;
    changed = true;
    return { ...item, style: merged };
  });
  return changed ? { items: nextItems, changed } : { items, changed: false };
}
