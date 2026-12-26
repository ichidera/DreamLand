import type { Vec2, Vec3 } from '../geometry/vec';

const EPSILON = 1e-9;

/** Caps keep busy 50-house layouts fast in the SVG illustration. */
export const MAX_WINDOWS_PER_WALL = 4;
export const MAX_OPENINGS_PER_WALL = MAX_WINDOWS_PER_WALL + 1;

export const WINDOW_WIDTH_M = 0.85;
export const WINDOW_MAX_HEIGHT_M = 1.15;
export const WINDOW_SILL_M = 0.95;
export const WINDOW_GAP_M = 0.65;
export const WINDOW_EDGE_MARGIN_M = 0.65;
export const DOOR_WIDTH_M = 0.95;
export const DOOR_HEIGHT_M = 2.05;
export const MIN_WALL_HEIGHT_FOR_OPENINGS_M = 1.5;
export const TWO_WINDOW_ROWS_MIN_HEIGHT_M = 5.2;

export type OpeningKind = 'window' | 'door';

/** One opening in wall coordinates: distance along the CCW wall and height above ground. */
export interface WallOpening {
  key: string;
  kind: OpeningKind;
  wallIndex: number;
  startM: number;
  endM: number;
  bottomM: number;
  topM: number;
}

function wallLength(footprint: Vec2[], wallIndex: number): number {
  const a = footprint[wallIndex]!;
  const b = footprint[(wallIndex + 1) % footprint.length]!;
  return Math.hypot(b.x - a.x, b.y - a.y);
}

/**
 * Simple editable-looking facade pattern: one or two rows of evenly spaced
 * windows on each wall plus one door centred on a long wall. Returns no
 * openings when windows are disabled or walls are too short.
 */
export function buildingOpenings(
  footprint: Vec2[],
  wallHeightM: number,
  enabled: boolean,
): WallOpening[] {
  if (!enabled || footprint.length !== 4) return [];
  if (!Number.isFinite(wallHeightM) || wallHeightM < MIN_WALL_HEIGHT_FOR_OPENINGS_M) return [];

  const lengths = footprint.map((_, index) => wallLength(footprint, index));
  if (lengths.some((length) => length <= EPSILON)) return [];

  const longWallIndex = lengths[0]! >= lengths[1]! ? 0 : 1;
  const rows = wallHeightM >= TWO_WINDOW_ROWS_MIN_HEIGHT_M ? 2 : 1;
  const bandHeightM = wallHeightM / rows;
  const windowHeightM = Math.min(WINDOW_MAX_HEIGHT_M, bandHeightM * 0.36);
  const windowSillM = Math.min(WINDOW_SILL_M, bandHeightM * 0.32);
  const perRowCap = Math.max(1, Math.floor(MAX_WINDOWS_PER_WALL / rows));
  const openings: WallOpening[] = [];

  const doorLength = lengths[longWallIndex]!;
  const doorFits = doorLength >= DOOR_WIDTH_M + WINDOW_EDGE_MARGIN_M * 2;
  let doorStart = 0;
  let doorEnd = 0;
  if (doorFits) {
    doorStart = (doorLength - DOOR_WIDTH_M) / 2;
    doorEnd = doorStart + DOOR_WIDTH_M;
    const doorTopM = Math.min(DOOR_HEIGHT_M, Math.max(0.8, wallHeightM - 0.2));
    openings.push({
      key: `door-${longWallIndex}`,
      kind: 'door',
      wallIndex: longWallIndex,
      startM: doorStart,
      endM: doorEnd,
      bottomM: 0,
      topM: doorTopM,
    });
  }

  for (let wallIndex = 0; wallIndex < lengths.length; wallIndex += 1) {
    const lengthM = lengths[wallIndex]!;
    const usableM = lengthM - WINDOW_EDGE_MARGIN_M * 2;
    if (usableM < WINDOW_WIDTH_M) continue;
    const fitCount = Math.floor((usableM + WINDOW_GAP_M) / (WINDOW_WIDTH_M + WINDOW_GAP_M));
    const windowCount = Math.min(perRowCap, fitCount);
    if (windowCount <= 0) continue;

    let createdForWall = 0;
    for (let row = 0; row < rows; row += 1) {
      const bottomM = row * bandHeightM + windowSillM;
      const topM = Math.min((row + 1) * bandHeightM - 0.18, bottomM + windowHeightM);
      if (topM <= bottomM) continue;
      for (let slot = 0; slot < windowCount; slot += 1) {
        if (createdForWall >= MAX_WINDOWS_PER_WALL) break;
        const centerM = WINDOW_EDGE_MARGIN_M + (usableM * (slot + 0.5)) / windowCount;
        const startM = centerM - WINDOW_WIDTH_M / 2;
        const endM = centerM + WINDOW_WIDTH_M / 2;
        if (wallIndex === longWallIndex && doorFits) {
          const overlapsDoor = endM > doorStart - WINDOW_GAP_M / 2 && startM < doorEnd + WINDOW_GAP_M / 2;
          if (overlapsDoor) continue;
        }
        openings.push({
          key: `window-${wallIndex}-${row}-${slot}`,
          kind: 'window',
          wallIndex,
          startM,
          endM,
          bottomM,
          topM,
        });
        createdForWall += 1;
      }
    }
  }
  return openings;
}

/**
 * Four world-space corners of an opening's wall rectangle. Project each corner
 * individually so perspective keeps the opening attached to its wall.
 */
export function openingWorldCorners(footprint: Vec2[], opening: WallOpening): Vec3[] {
  const a = footprint[opening.wallIndex]!;
  const b = footprint[(opening.wallIndex + 1) % footprint.length]!;
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const length = Math.hypot(dx, dy);
  if (length <= EPSILON) return [];
  const at = (s: number, z: number): Vec3 => ({
    x: a.x + (dx * s) / length,
    y: a.y + (dy * s) / length,
    z,
  });
  return [
    at(opening.startM, opening.bottomM),
    at(opening.endM, opening.bottomM),
    at(opening.endM, opening.topM),
    at(opening.startM, opening.topM),
  ];
}
