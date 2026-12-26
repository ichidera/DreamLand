import { DISCLAIMER_TEXT } from '../../domain/survey/disclaimer';
import { formatArea, type LengthUnit } from '../../domain/units/units';
import type { FitSummary } from '../../domain/vision/fit';
import {
  ITEM_CATEGORIES,
  ITEM_CATEGORY_META,
} from '../../domain/vision/types';
import type { PlotViewMode } from '../plot-view/projection/project';

export interface ShareSummaryInput {
  plotName: string;
  fit: FitSummary;
  itemCount: number;
  unit: LengthUnit;
  viewMode: PlotViewMode;
}

/**
 * Plain-text summary for pasting into a message. It describes only counts, areas,
 * coverage and the active view — no file names, coordinates or device details.
 */
export function buildShareSummary({
  plotName,
  fit,
  itemCount,
  unit,
  viewMode,
}: ShareSummaryInput): string {
  const name = plotName.trim() || 'My plot';
  const landUse = ITEM_CATEGORIES.map(
    (category) =>
      `${ITEM_CATEGORY_META[category].name} ${formatArea(fit.categoryAreasM2[category], unit)}`,
  ).join(' · ');
  const viewLabel =
    viewMode === 'perspective'
      ? '3D illustration (not to scale)'
      : 'Flat plan to scale';
  return [
    `${name} — DreamLand layout`,
    `Plot area: ${formatArea(fit.plotAreaM2, unit)}`,
    `Coverage: ${Math.round(fit.coveragePct)}% · ${formatArea(fit.usedAreaM2, unit)} covered · ${formatArea(fit.openSpaceAreaM2, unit)} free`,
    `Land use: ${landUse}`,
    `Items: ${itemCount} · ${fit.itemsOutside.length} outside or crossing · ${fit.overlapPairs.length} ${fit.overlapPairs.length === 1 ? 'overlap' : 'overlaps'}`,
    `View: ${viewLabel}`,
    ...(viewMode === 'perspective' ? ['Note: Illustration, not to scale.'] : []),
    '',
    DISCLAIMER_TEXT,
    'Made locally with DreamLand — no data uploaded.',
  ].join('\n');
}
