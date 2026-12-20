import { areaToSqMetres, formatEditable, fromMetres, toMetres } from '../../units/units';
import { createEdgeRow, createEmptyDraft, createPointRow, type SurveyDraft } from '../draft';
import { quadrilateralFromSidesAndArea } from './quad-from-area';
import type { SurveyReading } from './reading';

const DEFAULT_PLOT_NAME = 'Imported plot';

export interface ReadingImport {
  draft: SurveyDraft;
  /** Things the owner must look at before trusting the import. Shown as a review list. */
  flags: string[];
}

function formatNumber(value: number): string {
  return String(Number(value.toFixed(4)));
}

/**
 * Turn a reading into an editable draft. The draft is a suggestion only: nothing here is
 * trusted, so every unclear value stays blank and is listed in `flags` for the owner to fix.
 */
export function readingToDraft(reading: SurveyReading): ReadingImport {
  const flags: string[] = [];
  const base = createEmptyDraft();

  const edges = reading.sides.map((side, index) => {
    const name = side.label.trim() || `Side ${index + 1}`;
    const bearing = side.bearing.trim();
    if (side.distance === null) flags.push(`${name}: the distance could not be read. Please type it in.`);
    if (bearing === '') flags.push(`${name}: the bearing could not be read.`);
    return createEdgeRow(bearing, side.distance === null ? '' : formatNumber(side.distance));
  });

  if (edges.length === 0) flags.push('No boundary sides were found. Enter the measurements yourself.');
  else if (edges.length < 3) flags.push('Fewer than three sides were found, which cannot enclose a plot.');

  for (const note of reading.notes) {
    const text = note.trim();
    if (text) flags.push(`Reader note: ${text}`);
  }

  // No bearings anywhere, but four lengths plus a stated area: offer an estimated shape as corner points.
  const lengths = reading.sides.map((side) => side.distance);
  const noBearings = reading.sides.every((side) => side.bearing.trim() === '');
  if (noBearings && reading.statedArea !== null && lengths.length === 4 && lengths.every((n) => n !== null && n > 0)) {
    const [a, b, c, d] = lengths.map((n) => toMetres(n as number, reading.units)) as [number, number, number, number];
    const quad = quadrilateralFromSidesAndArea([a, b, c, d], areaToSqMetres(reading.statedArea, reading.units));
    if (quad.ok) {
      flags.push('This plan has no bearings, so the shape is ESTIMATED from the side lengths and stated area. Check it against the plan.');
      const points = quad.points.map((pt) =>
        createPointRow(formatEditable(fromMetres(pt.x, reading.units)), formatEditable(fromMetres(pt.y, reading.units))),
      );
      return {
        draft: {
          ...base,
          plotName: reading.surveyTitle.trim() || DEFAULT_PLOT_NAME,
          unit: reading.units,
          mode: 'points',
          points,
          edges,
          statedArea: formatNumber(reading.statedArea),
        },
        flags,
      };
    }
    flags.push(quad.error);
  }

  const draft: SurveyDraft = {
    ...base,
    plotName: reading.surveyTitle.trim() || DEFAULT_PLOT_NAME,
    unit: reading.units,
    mode: 'edges',
    edges: edges.length > 0 ? edges : base.edges,
    statedArea: reading.statedArea === null ? '' : formatNumber(reading.statedArea),
  };
  return { draft, flags };
}
