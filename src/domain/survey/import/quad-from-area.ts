import type { Vec2 } from '../../geometry/vec';

const SCAN_STEPS = 512;
const BISECTION_ROUNDS = 56;

export type QuadFromAreaResult =
  | { ok: true; points: Vec2[]; diagonal: number }
  | { ok: false; error: string };

function triangleArea(a: number, b: number, c: number): number {
  const s = (a + b + c) / 2;
  return Math.sqrt(Math.max(0, s * (s - a) * (s - b) * (s - c)));
}

/**
 * Fallback for plans that print four side lengths and an area but no bearings (e.g. many Lagos plans).
 *
 * Sides are in perimeter order: P0-P1 = a, P1-P2 = b, P2-P3 = c, P3-P0 = d.
 * The shape is pinned by choosing the diagonal P0-P2 so the two triangles add up to the stated area.
 *
 * Why this is only an estimate: four sides plus an area still allow more than one shape (the first
 * matching diagonal is taken, and the quad is assumed convex across that diagonal). The UI must say so.
 */
export function quadrilateralFromSidesAndArea(
  sides: [number, number, number, number],
  statedAreaM2: number,
): QuadFromAreaResult {
  const [a, b, c, d] = sides;
  if (![a, b, c, d, statedAreaM2].every((n) => Number.isFinite(n) && n > 0)) {
    return { ok: false, error: 'Sides and area must all be positive numbers.' };
  }

  const low = Math.max(Math.abs(a - b), Math.abs(c - d));
  const high = Math.min(a + b, c + d);
  if (high <= low) return { ok: false, error: 'These four side lengths cannot form a closed shape.' };

  const areaAt = (diagonal: number) => triangleArea(a, b, diagonal) + triangleArea(d, c, diagonal);

  let previousD = low;
  let previousDiff = areaAt(low) - statedAreaM2;
  let maxArea = areaAt(low);
  let maxDiagonal = low;
  let diagonal: number | null = null;

  for (let step = 1; step <= SCAN_STEPS && diagonal === null; step += 1) {
    const x = low + ((high - low) * step) / SCAN_STEPS;
    const area = areaAt(x);
    if (area > maxArea) {
      maxArea = area;
      maxDiagonal = x;
    }
    const diff = area - statedAreaM2;
    if (previousDiff === 0) diagonal = previousD;
    else if (previousDiff * diff < 0) {
      let lo = previousD;
      let hi = x;
      let loDiff = previousDiff;
      for (let round = 0; round < BISECTION_ROUNDS; round += 1) {
        const mid = (lo + hi) / 2;
        const midDiff = areaAt(mid) - statedAreaM2;
        if (loDiff * midDiff <= 0) hi = mid;
        else {
          lo = mid;
          loDiff = midDiff;
        }
      }
      diagonal = (lo + hi) / 2;
    }
    previousD = x;
    previousDiff = diff;
  }

  if (diagonal === null && previousDiff === 0) diagonal = previousD;

  // When the stated area lands right on the maximum (for example a square typed
  // as four equal sides and its exact area), no scan sample may cross it. Refine
  // around the best sample so the peak itself can satisfy the area.
  if (diagonal === null && maxArea < statedAreaM2) {
    const stepSize = (high - low) / SCAN_STEPS;
    let left = Math.max(low, maxDiagonal - stepSize);
    let right = Math.min(high, maxDiagonal + stepSize);
    const ratio = (Math.sqrt(5) - 1) / 2;
    let x1 = right - ratio * (right - left);
    let x2 = left + ratio * (right - left);
    let f1 = areaAt(x1);
    let f2 = areaAt(x2);
    for (let round = 0; round < BISECTION_ROUNDS; round += 1) {
      if (f1 < f2) {
        left = x1;
        x1 = x2;
        f1 = f2;
        x2 = left + ratio * (right - left);
        f2 = areaAt(x2);
      } else {
        right = x2;
        x2 = x1;
        f2 = f1;
        x1 = right - ratio * (right - left);
        f1 = areaAt(x1);
      }
    }
    const peakDiagonal = (left + right) / 2;
    const peakArea = areaAt(peakDiagonal);
    if (peakArea > maxArea) {
      maxArea = peakArea;
      maxDiagonal = peakDiagonal;
    }
    const peakTolerance = Math.max(1e-7, peakArea * 1e-9);
    if (statedAreaM2 <= peakArea + peakTolerance) {
      if (Math.abs(statedAreaM2 - peakArea) <= peakTolerance) {
        diagonal = peakDiagonal;
      } else {
        const bounds: Array<[number, number]> = [
          [Math.max(low, maxDiagonal - stepSize), maxDiagonal],
          [maxDiagonal, Math.min(high, maxDiagonal + stepSize)],
        ];
        for (const [a, b] of bounds) {
          const dA = areaAt(a) - statedAreaM2;
          const dB = areaAt(b) - statedAreaM2;
          if (dA * dB > 0) continue;
          let lo = a;
          let hi = b;
          let loDiff = dA;
          for (let round = 0; round < BISECTION_ROUNDS; round += 1) {
            const mid = (lo + hi) / 2;
            const midDiff = areaAt(mid) - statedAreaM2;
            if (loDiff * midDiff <= 0) hi = mid;
            else {
              lo = mid;
              loDiff = midDiff;
            }
          }
          diagonal = (lo + hi) / 2;
          break;
        }
      }
    }
  }

  if (diagonal === null) {
    return {
      ok: false,
      error:
        maxArea < statedAreaM2
          ? 'The stated area is larger than these sides can enclose. Check the sides or the area.'
          : 'No shape matches these sides and this area. Check the sides or the area.',
    };
  }

  const along1 = (a * a + diagonal * diagonal - b * b) / (2 * diagonal);
  const height1 = Math.sqrt(Math.max(0, a * a - along1 * along1));
  const along3 = (d * d + diagonal * diagonal - c * c) / (2 * diagonal);
  const height3 = Math.sqrt(Math.max(0, d * d - along3 * along3));

  return {
    ok: true,
    diagonal,
    points: [
      { x: 0, y: 0 },
      { x: along1, y: height1 },
      { x: diagonal, y: 0 },
      { x: along3, y: -height3 },
    ],
  };
}
