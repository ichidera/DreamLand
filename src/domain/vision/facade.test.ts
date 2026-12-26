import { describe, expect, it } from 'vitest';
import { footprintPolygon } from './footprint';
import {
  DOOR_HEIGHT_M,
  DOOR_WIDTH_M,
  MAX_OPENINGS_PER_WALL,
  MAX_WINDOWS_PER_WALL,
  TWO_WINDOW_ROWS_MIN_HEIGHT_M,
  buildingOpenings,
  openingWorldCorners,
  type WallOpening,
} from './facade';
import { createItem, type RectItem } from './types';

function buildingRect(widthM: number, depthM: number, rotationDeg = 0): RectItem {
  const base = createItem('building', 'm', { x: 10, y: 20 }, 'House');
  if (base.shape !== 'rect') throw new Error('building must be a rectangle');
  return { ...base, widthM, depthM, rotationDeg };
}

function footprint(widthM: number, depthM: number, rotationDeg = 0) {
  return footprintPolygon(buildingRect(widthM, depthM, rotationDeg));
}

function groupedByWall(openings: WallOpening[]): Map<number, WallOpening[]> {
  const walls = new Map<number, WallOpening[]>();
  for (const opening of openings) {
    const list = walls.get(opening.wallIndex) ?? [];
    list.push(opening);
    walls.set(opening.wallIndex, list);
  }
  return walls;
}

describe('building facade openings', () => {
  it('returns no openings when disabled, too short, or malformed', () => {
    const rect = footprint(10, 8);
    expect(buildingOpenings(rect, 3, false)).toEqual([]);
    expect(buildingOpenings(rect, 1.2, true)).toEqual([]);
    expect(buildingOpenings(rect, Number.NaN, true)).toEqual([]);
    expect(buildingOpenings([], 3, true)).toEqual([]);
    expect(buildingOpenings(rect.slice(0, 3), 3, true)).toEqual([]);
    expect(buildingOpenings([{ x: 0, y: 0 }, { x: 0, y: 0 }, { x: 1, y: 0 }, { x: 0, y: 1 }], 3, true)).toEqual([]);
  });

  it('places one door on the long wall and windows on all walls in wall coordinates', () => {
    const rect = footprint(10, 8);
    const wallHeightM = 3;
    const openings = buildingOpenings(rect, wallHeightM, true);
    const doors = openings.filter((opening) => opening.kind === 'door');
    expect(doors).toHaveLength(1);
    expect(doors[0]!.wallIndex).toBe(0);
    expect(doors[0]!.bottomM).toBe(0);
    expect(doors[0]!.topM).toBeCloseTo(Math.min(DOOR_HEIGHT_M, wallHeightM - 0.2), 9);
    expect(doors[0]!.endM - doors[0]!.startM).toBeCloseTo(DOOR_WIDTH_M, 9);
    expect((doors[0]!.startM + doors[0]!.endM) / 2).toBeCloseTo(5, 9);

    const walls = groupedByWall(openings);
    expect([...walls.keys()].sort()).toEqual([0, 1, 2, 3]);
    for (const wallIndex of [0, 1, 2, 3]) {
      const wallOpenings = walls.get(wallIndex)!;
      expect(wallOpenings.length).toBeLessThanOrEqual(MAX_OPENINGS_PER_WALL);
      expect(wallOpenings.filter((opening) => opening.kind === 'window').length).toBeLessThanOrEqual(
        MAX_WINDOWS_PER_WALL,
      );
      const length = wallIndex % 2 === 0 ? 10 : 8;
      for (const opening of wallOpenings) {
        expect(opening.startM).toBeGreaterThanOrEqual(0);
        expect(opening.endM).toBeLessThanOrEqual(length + 1e-9);
        expect(opening.startM).toBeLessThan(opening.endM);
        expect(opening.bottomM).toBeGreaterThanOrEqual(0);
        expect(opening.topM).toBeGreaterThan(opening.bottomM);
        expect(opening.topM).toBeLessThanOrEqual(wallHeightM + 1e-9);
      }
    }
    for (const wallIndex of [1, 2, 3]) {
      expect(walls.get(wallIndex)!.some((opening) => opening.kind === 'window')).toBe(true);
    }
  });

  it('chooses the long wall for deep footprints too', () => {
    const openings = buildingOpenings(footprint(6, 12), 3, true);
    const door = openings.find((opening) => opening.kind === 'door')!;
    expect(door.wallIndex).toBe(1);
    expect((door.startM + door.endM) / 2).toBeCloseTo(6, 9);
  });

  it('adds a second window row on two-storey walls while respecting per-wall caps', () => {
    const rect = footprint(18, 12);
    const wallHeightM = 6;
    const openings = buildingOpenings(rect, wallHeightM, true);
    const walls = groupedByWall(openings);
    expect(wallHeightM).toBeGreaterThanOrEqual(TWO_WINDOW_ROWS_MIN_HEIGHT_M);
    const allWindows = openings.filter((opening) => opening.kind === 'window');
    const lower = allWindows.filter((opening) => opening.topM <= wallHeightM / 2);
    const upper = allWindows.filter((opening) => opening.bottomM >= wallHeightM / 2);
    expect(lower.length).toBeGreaterThan(0);
    expect(upper.length).toBeGreaterThan(0);
    for (const wallOpenings of walls.values()) {
      expect(wallOpenings.length).toBeLessThanOrEqual(MAX_OPENINGS_PER_WALL);
      expect(wallOpenings.filter((opening) => opening.kind === 'window').length).toBeLessThanOrEqual(
        MAX_WINDOWS_PER_WALL,
      );
    }
    for (const window of allWindows) {
      expect(window.topM).toBeLessThanOrEqual(wallHeightM + 1e-9);
    }
  });

  it('keeps openings away from overlapping a door on the same wall', () => {
    const openings = buildingOpenings(footprint(10, 8), 3, true);
    const door = openings.find((opening) => opening.kind === 'door')!;
    const doorWallWindows = openings.filter(
      (opening) => opening.kind === 'window' && opening.wallIndex === door.wallIndex,
    );
    for (const window of doorWallWindows) {
      expect(window.endM <= door.startM || window.startM >= door.endM).toBe(true);
    }
  });

  it('keeps a useful door on very short walls without crashing', () => {
    const openings = buildingOpenings(footprint(1.5, 3), 3, true);
    expect(openings.some((opening) => opening.kind === 'door')).toBe(true);
    expect(openings.length).toBeLessThanOrEqual(2);
    expect(openings.find((opening) => opening.kind === 'door')?.wallIndex).toBe(1);
  });

  it('converts every wall opening corner to the matching world-space point', () => {
    const rect = footprint(10, 8);
    const doors = buildingOpenings(rect, 3, true).filter((opening) => opening.kind === 'door');
    const corners = openingWorldCorners(rect, doors[0]!);
    expect(corners).toHaveLength(4);
    expect(corners[0]!.x).toBeCloseTo(9.525, 9);
    expect(corners[0]!.y).toBeCloseTo(16, 9);
    expect(corners[0]!.z).toBe(0);
    expect(corners[1]!.x).toBeCloseTo(10.475, 9);
    expect(corners[1]!.y).toBeCloseTo(16, 9);
    expect(corners[3]!.x).toBeCloseTo(9.525, 9);
    expect(corners[3]!.y).toBeCloseTo(16, 9);
    expect(corners[2]!.z).toBeCloseTo(Math.min(DOOR_HEIGHT_M, 2.8), 9);
    expect(corners[3]!.z).toBeCloseTo(corners[2]!.z, 9);

    const rotated = footprint(10, 8, 90);
    const rotatedDoor = buildingOpenings(rotated, 3, true).find((opening) => opening.kind === 'door')!;
    const rotatedCorners = openingWorldCorners(rotated, rotatedDoor);
    expect(rotatedCorners).toHaveLength(4);
    for (const corner of rotatedCorners) {
      expect(Math.hypot(corner.x - 10, corner.y - 20)).toBeLessThanOrEqual(Math.hypot(5, 4) + 1e-9);
    }
    const edgeMid = {
      x: (rotatedCorners[0]!.x + rotatedCorners[1]!.x) / 2,
      y: (rotatedCorners[0]!.y + rotatedCorners[1]!.y) / 2,
    };
    expect(Math.hypot(edgeMid.x - 10, edgeMid.y - 20)).toBeCloseTo(4, 9);
  });

  it('returns no corners for degenerate wall segments', () => {
    const opening: WallOpening = {
      key: 'window-0-0-0',
      kind: 'window',
      wallIndex: 0,
      startM: 0.5,
      endM: 1.5,
      bottomM: 1,
      topM: 2,
    };
    expect(openingWorldCorners([{ x: 0, y: 0 }, { x: 0, y: 0 }], opening)).toEqual([]);
  });
});
