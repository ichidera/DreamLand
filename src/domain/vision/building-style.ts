/** Roof shapes supported by the 3D illustration. */
export const ROOF_TYPES = ['flat', 'gable', 'hip'] as const;
export type RoofType = (typeof ROOF_TYPES)[number];

export const RIDGE_DIRECTIONS = ['long', 'short'] as const;
export type RidgeDirection = (typeof RIDGE_DIRECTIONS)[number];

export const WALL_COLOR_IDS = [
  'white',
  'cream',
  'sand',
  'grey',
  'terracotta',
  'sage',
  'blue-grey',
] as const;
export type WallColorId = (typeof WALL_COLOR_IDS)[number];

export const ROOF_COLOR_IDS = [
  'terracotta-tile',
  'slate',
  'brown',
  'dark-red',
  'green',
] as const;
export type RoofColorId = (typeof ROOF_COLOR_IDS)[number];

/**
 * Style is optional on a building. Omitting it keeps the original unstyled
 * flat-box illustration; adding it only affects the 3D view and exports.
 */
export interface BuildingStyle {
  roof: RoofType;
  /** Degrees above horizontal; ignored for flat roofs. */
  pitchDeg?: number;
  /** Ridge axis relative to the footprint's long or short side; gable only. */
  ridge?: RidgeDirection;
  wallColor?: WallColorId;
  roofColor?: RoofColorId;
  /** Windows and a door drawn on the 3D walls. */
  windows?: boolean;
}

export interface ResolvedBuildingStyle {
  roof: RoofType;
  /** 0 for flat roofs, otherwise clamped degrees. */
  pitchDeg: number;
  ridge: RidgeDirection;
  wallColor: WallColorId;
  roofColor: RoofColorId;
  windows: boolean;
}

export const MIN_ROOF_PITCH_DEG = 10;
export const MAX_ROOF_PITCH_DEG = 45;
export const DEFAULT_GABLE_PITCH_DEG = 30;
export const DEFAULT_HIP_PITCH_DEG = 25;
export const DEFAULT_RIDGE_DIRECTION: RidgeDirection = 'long';
export const DEFAULT_WALL_COLOR_ID: WallColorId = 'cream';
export const DEFAULT_ROOF_COLOR_ID: RoofColorId = 'terracotta-tile';
export const STOREY_HEIGHT_M = 3;

export function defaultPitchForRoof(roof: RoofType): number {
  if (roof === 'hip') return DEFAULT_HIP_PITCH_DEG;
  if (roof === 'gable') return DEFAULT_GABLE_PITCH_DEG;
  return 0;
}

export function clampRoofPitch(pitchDeg: number): number {
  if (!Number.isFinite(pitchDeg)) return DEFAULT_GABLE_PITCH_DEG;
  return Math.max(MIN_ROOF_PITCH_DEG, Math.min(MAX_ROOF_PITCH_DEG, pitchDeg));
}

export type LabelInk = '#17211c' | '#ffffff';
const INK_DARK: LabelInk = '#17211c';
const INK_LIGHT: LabelInk = '#ffffff';

function hexChannels(hex: string): [number, number, number] {
  const raw = hex.replace('#', '');
  const expanded =
    raw.length === 3
      ? raw
          .split('')
          .map((char) => char + char)
          .join('')
      : raw;
  const value = Number.parseInt(expanded.slice(0, 6), 16);
  if (!Number.isFinite(value)) return [0, 0, 0];
  return [(value >> 16) & 255, (value >> 8) & 255, value & 255];
}

function relativeLuminance(hex: string): number {
  const channels = hexChannels(hex).map((channel) => {
    const value = channel / 255;
    return value <= 0.03928 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * channels[0]! + 0.7152 * channels[1]! + 0.0722 * channels[2]!;
}

/** WCAG contrast ratio between two hex colours. */
export function contrastRatio(firstHex: string, secondHex: string): number {
  const first = relativeLuminance(firstHex);
  const second = relativeLuminance(secondHex);
  return (Math.max(first, second) + 0.05) / (Math.min(first, second) + 0.05);
}

/** Pick dark or white label ink, whichever has more contrast on the swatch. */
export function readableInk(backgroundHex: string): LabelInk {
  return contrastRatio(backgroundHex, INK_LIGHT) >= contrastRatio(backgroundHex, INK_DARK)
    ? INK_LIGHT
    : INK_DARK;
}

export interface ColorSwatch<Id extends string> {
  id: Id;
  name: string;
  hex: string;
  /** Text ink that stays readable over this swatch (>= 4.5:1). */
  labelInk: LabelInk;
}

const WALL_DEFINITIONS: Record<WallColorId, { name: string; hex: string }> = {
  white: { name: 'White', hex: '#f3f0e7' },
  cream: { name: 'Cream', hex: '#eadcbd' },
  sand: { name: 'Sand', hex: '#d9be96' },
  grey: { name: 'Grey', hex: '#c8cac4' },
  terracotta: { name: 'Terracotta', hex: '#c77b59' },
  sage: { name: 'Sage', hex: '#a9bca3' },
  'blue-grey': { name: 'Blue-grey', hex: '#9db4c2' },
};

const ROOF_DEFINITIONS: Record<RoofColorId, { name: string; hex: string }> = {
  'terracotta-tile': { name: 'Terracotta tile', hex: '#b5543c' },
  slate: { name: 'Slate', hex: '#56616e' },
  brown: { name: 'Brown', hex: '#76503b' },
  'dark-red': { name: 'Dark red', hex: '#80342f' },
  green: { name: 'Green', hex: '#476c57' },
};

export const WALL_SWATCHES: readonly ColorSwatch<WallColorId>[] = WALL_COLOR_IDS.map((id) => ({
  id,
  ...WALL_DEFINITIONS[id],
  labelInk: readableInk(WALL_DEFINITIONS[id].hex),
}));

export const ROOF_SWATCHES: readonly ColorSwatch<RoofColorId>[] = ROOF_COLOR_IDS.map((id) => ({
  id,
  ...ROOF_DEFINITIONS[id],
  labelInk: readableInk(ROOF_DEFINITIONS[id].hex),
}));

export const WALL_SWATCH_BY_ID: Record<WallColorId, ColorSwatch<WallColorId>> = Object.fromEntries(
  WALL_SWATCHES.map((swatch) => [swatch.id, swatch]),
) as Record<WallColorId, ColorSwatch<WallColorId>>;

export const ROOF_SWATCH_BY_ID: Record<RoofColorId, ColorSwatch<RoofColorId>> = Object.fromEntries(
  ROOF_SWATCHES.map((swatch) => [swatch.id, swatch]),
) as Record<RoofColorId, ColorSwatch<RoofColorId>>;

function isRoofType(value: unknown): value is RoofType {
  return typeof value === 'string' && (ROOF_TYPES as readonly string[]).includes(value);
}

function isWallColorId(value: unknown): value is WallColorId {
  return typeof value === 'string' && (WALL_COLOR_IDS as readonly string[]).includes(value);
}

function isRoofColorId(value: unknown): value is RoofColorId {
  return typeof value === 'string' && (ROOF_COLOR_IDS as readonly string[]).includes(value);
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/**
 * Sanitise an imported/saved style. Unknown roofs fall back to a hardcoded
 * default, bad pitches are clamped, unknown palette ids are replaced and junk
 * extra keys are dropped. Returns undefined only when there is no style object.
 */
export function normalizeBuildingStyle(value: unknown): BuildingStyle | undefined {
  if (!isRecord(value)) return undefined;
  const roof: RoofType = isRoofType(value.roof) ? value.roof : 'flat';
  const wallColor = isWallColorId(value.wallColor) ? value.wallColor : DEFAULT_WALL_COLOR_ID;
  const roofColor = isRoofColorId(value.roofColor) ? value.roofColor : DEFAULT_ROOF_COLOR_ID;
  const windows = typeof value.windows === 'boolean' ? value.windows : false;

  if (roof === 'flat') {
    return { roof, wallColor, roofColor, windows };
  }
  const rawPitch =
    typeof value.pitchDeg === 'number' && Number.isFinite(value.pitchDeg)
      ? value.pitchDeg
      : defaultPitchForRoof(roof);
  if (roof === 'hip') {
    return { roof, pitchDeg: clampRoofPitch(rawPitch), wallColor, roofColor, windows };
  }
  return {
    roof,
    pitchDeg: clampRoofPitch(rawPitch),
    ridge: value.ridge === 'short' ? 'short' : DEFAULT_RIDGE_DIRECTION,
    wallColor,
    roofColor,
    windows,
  };
}

/** Effective drawing/UI values, filling in defaults for an absent style. */
export function resolveBuildingStyle(style: BuildingStyle | undefined): ResolvedBuildingStyle {
  const normalized = normalizeBuildingStyle(style);
  if (!normalized) {
    return {
      roof: 'flat',
      pitchDeg: 0,
      ridge: DEFAULT_RIDGE_DIRECTION,
      wallColor: DEFAULT_WALL_COLOR_ID,
      roofColor: DEFAULT_ROOF_COLOR_ID,
      windows: false,
    };
  }
  const roof = normalized.roof;
  return {
    roof,
    pitchDeg: roof === 'flat' ? 0 : normalized.pitchDeg ?? defaultPitchForRoof(roof),
    ridge: roof === 'gable' ? normalized.ridge ?? DEFAULT_RIDGE_DIRECTION : DEFAULT_RIDGE_DIRECTION,
    wallColor: normalized.wallColor ?? DEFAULT_WALL_COLOR_ID,
    roofColor: normalized.roofColor ?? DEFAULT_ROOF_COLOR_ID,
    windows: normalized.windows === true,
  };
}

/** Patch that selects a roof shape and resets pitch/ridge to that roof's defaults. */
export function roofStylePatch(roof: RoofType): Partial<BuildingStyle> {
  if (roof === 'flat') return { roof };
  return {
    roof,
    pitchDeg: defaultPitchForRoof(roof),
    ...(roof === 'gable' ? { ridge: DEFAULT_RIDGE_DIRECTION } : {}),
  };
}

/** Merge a small style change into whatever the building currently has. */
export function mergeBuildingStylePatch(
  style: BuildingStyle | undefined,
  patch: Partial<BuildingStyle>,
): BuildingStyle {
  const current = resolveBuildingStyle(style);
  const roof: RoofType = patch.roof !== undefined ? patch.roof : current.roof;
  const roofChanged = roof !== current.roof;
  let pitchDeg: number | undefined;
  if (roof !== 'flat') {
    if (patch.pitchDeg !== undefined) pitchDeg = patch.pitchDeg;
    else if (roofChanged || current.roof === 'flat') pitchDeg = defaultPitchForRoof(roof);
    else pitchDeg = current.pitchDeg;
  }
  const merged: Partial<BuildingStyle> = {
    roof,
    pitchDeg,
    ridge: patch.ridge ?? current.ridge,
    wallColor: patch.wallColor ?? current.wallColor,
    roofColor: patch.roofColor ?? current.roofColor,
    windows: patch.windows !== undefined ? patch.windows : current.windows,
  };
  return normalizeBuildingStyle(merged) ?? { roof: 'flat', wallColor: DEFAULT_WALL_COLOR_ID, roofColor: DEFAULT_ROOF_COLOR_ID, windows: false };
}

/** Compares sanitised style values; undefined (legacy box) differs from a styled flat roof. */
export function buildingStylesEqual(
  first: BuildingStyle | undefined,
  second: BuildingStyle | undefined,
): boolean {
  const a = normalizeBuildingStyle(first);
  const b = normalizeBuildingStyle(second);
  if (!a || !b) return a === b;
  return (
    a.roof === b.roof &&
    a.pitchDeg === b.pitchDeg &&
    a.ridge === b.ridge &&
    a.wallColor === b.wallColor &&
    a.roofColor === b.roofColor &&
    a.windows === b.windows
  );
}
