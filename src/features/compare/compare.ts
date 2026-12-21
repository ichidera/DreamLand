import type { Vec2 } from '../../domain/geometry/vec';
import { formatArea, formatAreaDelta, formatNumber, type LengthUnit } from '../../domain/units/units';
import type { FitSummary } from '../../domain/vision/fit';
import {
  ITEM_CATEGORIES,
  ITEM_CATEGORY_META,
  type ItemCategory,
} from '../../domain/vision/types';
import { fitView, type ViewTransform } from '../plot-view/view';

export interface LayoutSnapshot {
  plotAreaM2: number;
  coveragePct: number;
  coveredAreaM2: number;
  freeAreaM2: number;
  categoryAreasM2: Record<ItemCategory, number>;
  itemCount: number;
  notFullyInsideCount: number;
  overlapCount: number;
}

export function snapshotFromFit(fit: FitSummary, itemCount: number): LayoutSnapshot {
  return {
    plotAreaM2: fit.plotAreaM2,
    coveragePct: fit.coveragePct,
    coveredAreaM2: fit.usedAreaM2,
    freeAreaM2: fit.openSpaceAreaM2,
    categoryAreasM2: { ...fit.categoryAreasM2 },
    itemCount,
    notFullyInsideCount: fit.itemsOutside.length,
    overlapCount: fit.overlapPairs.length,
  };
}

export type ComparisonMetricUnit = 'area' | 'points' | 'count';

export interface ComparisonRow {
  key: string;
  label: string;
  unit: ComparisonMetricUnit;
  currentValue: number;
  savedValue: number;
  delta: number;
  color?: string;
}

/**
 * Rows compare the saved layout against the current working layout
 * (`delta = saved - current`).
 */
export function buildComparisonRows(
  current: LayoutSnapshot,
  saved: LayoutSnapshot,
): ComparisonRow[] {
  const row = (
    key: string,
    label: string,
    unit: ComparisonMetricUnit,
    currentValue: number,
    savedValue: number,
    color?: string,
  ): ComparisonRow => ({
    key,
    label,
    unit,
    currentValue,
    savedValue,
    delta: savedValue - currentValue,
    ...(color ? { color } : {}),
  });

  return [
    row('plot', 'Plot area', 'area', current.plotAreaM2, saved.plotAreaM2),
    row('coverage', 'Coverage', 'points', current.coveragePct, saved.coveragePct),
    row('covered', 'Covered ground', 'area', current.coveredAreaM2, saved.coveredAreaM2),
    row('free', 'Free ground', 'area', current.freeAreaM2, saved.freeAreaM2),
    ...ITEM_CATEGORIES.map((category) =>
      row(
        `category-${category}`,
        ITEM_CATEGORY_META[category].name,
        'area',
        current.categoryAreasM2[category],
        saved.categoryAreasM2[category],
        ITEM_CATEGORY_META[category].color,
      ),
    ),
    row('items', 'Items', 'count', current.itemCount, saved.itemCount),
  ];
}

export function formatComparisonValue(
  value: number,
  unit: ComparisonMetricUnit,
  displayUnit: LengthUnit,
): string {
  if (unit === 'area') return formatArea(value, displayUnit);
  if (unit === 'points') return `${formatNumber(value, 1)}%`;
  return formatNumber(value, 0);
}

export function formatComparisonDelta(
  delta: number,
  unit: ComparisonMetricUnit,
  displayUnit: LengthUnit,
): string {
  if (unit === 'area') return formatAreaDelta(delta, displayUnit);
  if (unit === 'points') {
    const rounded = Math.round(delta * 10) / 10;
    if (Math.abs(rounded) < 0.05) return '0.0 pts';
    return `${rounded > 0 ? '+' : '−'}${formatNumber(Math.abs(rounded), 1)} pts`;
  }
  const rounded = Math.round(delta);
  if (rounded === 0) return '0';
  return `${rounded > 0 ? '+' : '−'}${Math.abs(rounded)}`;
}

export function comparisonDirection(
  delta: number,
  unit: ComparisonMetricUnit,
): 'up' | 'down' | 'same' {
  const threshold = unit === 'points' ? 0.05 : unit === 'count' ? 0.5 : 0.005;
  if (delta > threshold) return 'up';
  if (delta < -threshold) return 'down';
  return 'same';
}

/**
 * Fit each plot in its own preview while using the same pixels-per-metre scale
 * (the tighter-fitting plot sets the shared scale), so card sizes compare fairly.
 */
export function sharedCompareTransforms(
  currentVertices: Vec2[],
  savedVertices: Vec2[],
  width: number,
  height: number,
  padding: number,
): { current: ViewTransform; saved: ViewTransform } {
  const currentFit = fitView(currentVertices, width, height, padding);
  const savedFit = fitView(savedVertices, width, height, padding);
  const scale = Math.min(currentFit.scale, savedFit.scale);
  const atSharedScale = (fit: ViewTransform): ViewTransform => {
    const ratio = fit.scale > 0 ? scale / fit.scale : 1;
    const centreX = fit.width / 2;
    const centreY = fit.height / 2;
    return {
      scale,
      originX: centreX - (centreX - fit.originX) * ratio,
      originY: centreY - (centreY - fit.originY) * ratio,
      width: fit.width,
      height: fit.height,
    };
  };
  return {
    current: atSharedScale(currentFit),
    saved: atSharedScale(savedFit),
  };
}
