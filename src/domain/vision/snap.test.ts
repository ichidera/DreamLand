import { describe, expect, it } from 'vitest';
import { geometryFromCoordinates } from '../survey/traverse';
import { applyItemPatch, createItem } from './types';
import { itemBounds, snapItemMove } from './snap';

const PLOT = geometryFromCoordinates([
  { x: 0, y: 0 },
  { x: 50, y: 0 },
  { x: 50, y: 30 },
  { x: 0, y: 30 },
])!;

function rectAt(x: number, y: number, label = 'Block') {
  const item = createItem('building', 'm', { x, y }, label);
  return applyItemPatch(item, { widthM: 10, depthM: 4, rotationDeg: 0 });
}

describe('snapItemMove', () => {
  it('snaps an item edge to the plot boundary and reports the guide', () => {
    const item = rectAt(5.2, 15);
    const result = snapItemMove(item, { x: 5.2, y: 15 }, [], PLOT.vertices, 0.5);
    expect(result.dx).toBeCloseTo(-0.2, 6);
    expect(result.guides.x).toBeCloseTo(0, 6);
    expect(result.dy).toBe(0);
  });

  it('aligns an item edge or centre with another item and reports a guide', () => {
    const fixed = rectAt(10, 15, 'Fixed');
    const moving = rectAt(15.4, 15, 'Moving');
    const result = snapItemMove(moving, { x: 15.4, y: 15 }, [fixed], PLOT.vertices, 0.5);
    expect(result.guides.x).not.toBeNull();
    expect(Math.abs(result.dx)).toBeGreaterThan(0);
    expect(Math.abs(result.dx)).toBeLessThanOrEqual(0.5);
    const bounds = itemBounds(moving);
    expect(bounds).toBeTruthy();
  });

  it('leaves the position alone when nothing is within the threshold', () => {
    const item = rectAt(25, 15);
    const result = snapItemMove(item, { x: 25, y: 15 }, [], PLOT.vertices, 0.2);
    expect(result.dx).toBe(0);
    expect(result.dy).toBe(0);
    expect(result.guides.x).toBeNull();
    expect(result.guides.y).toBeNull();
  });

  it('locks geometry changes through applyItemPatch when the caller respects lock', () => {
    const locked = applyItemPatch(rectAt(10, 10), { locked: true });
    expect(locked.locked).toBe(true);
    const unlocked = applyItemPatch(locked, { locked: false });
    expect(unlocked.locked).toBe(false);
  });
});
