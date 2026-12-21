import type { Vec2 } from '../geometry/vec';
import {
  areaToSqMetres,
  formatEditable,
  fromMetres,
  METRES_PER_FOOT,
  parseNumberInput,
  toMetres,
  type LengthUnit,
} from '../units/units';
import { parseBearing } from './bearing';
import {
  changeSimpleDraftUnit,
  createSimpleDraft,
  evaluateSimpleDraft,
  isSimpleDraftPristine,
  type ShapeEstimate,
  type SimpleDraft,
} from './simple-draft';
import { geometryFromCoordinates, solveTraverse, type PlotGeometry, type TraverseEdgeInput } from './traverse';

export type EntryMode = 'simple' | 'edges' | 'points';

export interface EdgeDraftRow {
  id: string;
  bearing: string;
  distance: string;
}

export interface PointDraftRow {
  id: string;
  easting: string;
  northing: string;
}

export interface SurveyDraft {
  plotName: string;
  unit: LengthUnit;
  mode: EntryMode;
  /** Friendly shape builder used when `mode` is `simple`. */
  simple: SimpleDraft;
  edges: EdgeDraftRow[];
  points: PointDraftRow[];
  /** Area printed on the survey plan, in squared display units. Optional. */
  statedArea: string;
}

export type IssueField = 'bearing' | 'distance' | 'easting' | 'northing' | 'statedArea' | 'simple' | 'general';

export interface DraftIssue {
  rowId?: string;
  /** Field key for the friendly shape builder. */
  fieldKey?: string;
  field: IssueField;
  message: string;
}

export interface DraftEvaluation {
  geometry: PlotGeometry | null;
  issues: DraftIssue[];
  /** Field-level messages keyed by row id, for inline form feedback. */
  rowIssues: Record<string, Partial<Record<'bearing' | 'distance' | 'easting' | 'northing', string>>>;
  /** Field-level messages for the friendly shape builder, keyed by field name. */
  simpleIssues: Record<string, string>;
  shapeEstimate: ShapeEstimate;
  /** Short description of how the outline was built. */
  methodLabel: string;
  statedAreaM2: number | null;
  /** computed − stated (square metres). */
  areaDifferenceM2: number | null;
  areaDifferencePct: number | null;
}

let idCounter = 0;

function nextRowId(prefix: string): string {
  idCounter += 1;
  return `${prefix}-${Date.now().toString(36)}-${idCounter.toString(36)}`;
}

export function createEdgeRow(bearing = '', distance = ''): EdgeDraftRow {
  return { id: nextRowId('edge'), bearing, distance };
}

export function createPointRow(easting = '', northing = ''): PointDraftRow {
  return { id: nextRowId('pt'), easting, northing };
}

export function createEmptyDraft(): SurveyDraft {
  return {
    plotName: 'My plot',
    unit: 'm',
    mode: 'simple',
    simple: createSimpleDraft(),
    edges: [createEdgeRow(), createEdgeRow(), createEdgeRow(), createEdgeRow()],
    points: [createPointRow(), createPointRow(), createPointRow(), createPointRow()],
    statedArea: '',
  };
}

/** True when the owner has not typed anything yet (used to keep the landing state calm). */
export function isPristineDraft(draft: SurveyDraft): boolean {
  const edgesBlank = draft.edges.every((row) => row.bearing.trim() === '' && row.distance.trim() === '');
  const pointsBlank = draft.points.every((row) => row.easting.trim() === '' && row.northing.trim() === '');
  return (
    isSimpleDraftPristine(draft.simple) &&
    edgesBlank &&
    pointsBlank &&
    draft.statedArea.trim() === ''
  );
}

/**
 * Switch display units while keeping the physical plot the same:
 * lengths scale by 0.3048 (or its inverse), areas by its square.
 */
export function changeDraftUnit(draft: SurveyDraft, unit: LengthUnit): SurveyDraft {
  if (draft.unit === unit) return draft;
  const convertLength = (text: string): string => {
    const value = parseNumberInput(text);
    if (value === null) return text;
    return formatEditable(fromMetres(toMetres(value, draft.unit), unit));
  };
  const areaFactor =
    unit === 'ft' ? 1 / (METRES_PER_FOOT * METRES_PER_FOOT) : METRES_PER_FOOT * METRES_PER_FOOT;
  const convertArea = (text: string): string => {
    const value = parseNumberInput(text);
    if (value === null) return text;
    return formatEditable(value * areaFactor);
  };
  return {
    ...draft,
    unit,
    simple: changeSimpleDraftUnit(draft.simple, draft.unit, unit),
    edges: draft.edges.map((row) => ({ ...row, distance: convertLength(row.distance) })),
    points: draft.points.map((row) => ({
      ...row,
      easting: convertLength(row.easting),
      northing: convertLength(row.northing),
    })),
    statedArea: convertArea(draft.statedArea),
  };
}

export function evaluateSurveyDraft(draft: SurveyDraft): DraftEvaluation {
  const issues: DraftIssue[] = [];
  const rowIssues: DraftEvaluation['rowIssues'] = {};
  let simpleIssues: Record<string, string> = {};
  let shapeEstimate: ShapeEstimate = 'none';
  let methodLabel = '';

  const setRowIssue = (
    rowId: string,
    field: 'bearing' | 'distance' | 'easting' | 'northing',
    message: string,
  ): void => {
    const bucket = rowIssues[rowId] ?? (rowIssues[rowId] = {});
    bucket[field] = message;
    issues.push({ rowId, field, message });
  };

  let statedAreaM2: number | null = null;
  const usesQuadArea = draft.mode === 'simple' && draft.simple.shape === 'quad';
  if (!usesQuadArea) {
    const statedText = draft.statedArea.trim();
    if (statedText !== '') {
      const parsed = parseNumberInput(statedText);
      if (parsed === null || parsed <= 0) {
        issues.push({
          field: 'statedArea',
          message: 'The stated area should be a positive number — or leave it blank',
        });
      } else {
        statedAreaM2 = areaToSqMetres(parsed, draft.unit);
      }
    }
  }

  let geometry: PlotGeometry | null = null;

  if (draft.mode === 'simple') {
    const simpleEvaluation = evaluateSimpleDraft(draft.simple, draft.unit);
    geometry = simpleEvaluation.geometry;
    simpleIssues = simpleEvaluation.fieldIssues;
    shapeEstimate = simpleEvaluation.shapeEstimate;
    methodLabel = simpleEvaluation.methodLabel;
    for (const issue of simpleEvaluation.issues) {
      issues.push({ field: 'simple', fieldKey: issue.fieldKey, message: issue.message });
    }
    if (simpleEvaluation.requiredAreaM2 !== null) {
      statedAreaM2 = simpleEvaluation.requiredAreaM2;
    }
  } else if (draft.mode === 'edges') {
    methodLabel = 'Bearings & distances';
    const inputs: TraverseEdgeInput[] = [];
    let valid = true;
    if (draft.edges.length < 3) {
      issues.push({ field: 'general', message: 'A plot needs at least 3 sides' });
      valid = false;
    }
    for (const row of draft.edges) {
      const bearing = parseBearing(row.bearing);
      if (!bearing.ok) {
        setRowIssue(row.id, 'bearing', bearing.error);
        valid = false;
      }
      const distanceValue = parseNumberInput(row.distance);
      let distanceOk = false;
      if (distanceValue === null) {
        setRowIssue(row.id, 'distance', `Enter a distance in ${draft.unit === 'ft' ? 'feet' : 'metres'}`);
      } else if (distanceValue <= 0) {
        setRowIssue(row.id, 'distance', 'Distance must be greater than 0');
      } else {
        distanceOk = true;
      }
      if (bearing.ok && distanceOk && distanceValue !== null) {
        inputs.push({ bearing: bearing.value, distanceM: toMetres(distanceValue, draft.unit) });
      }
    }
    if (valid && inputs.length === draft.edges.length) {
      geometry = solveTraverse(inputs);
    }
  } else {
    methodLabel = 'Corner coordinates';
    const points: Vec2[] = [];
    let valid = true;
    if (draft.points.length < 3) {
      issues.push({ field: 'general', message: 'A plot needs at least 3 corners' });
      valid = false;
    }
    const axisLabel = draft.unit === 'ft' ? 'feet' : 'metres';
    for (const row of draft.points) {
      const easting = parseNumberInput(row.easting);
      const northing = parseNumberInput(row.northing);
      if (easting === null) {
        setRowIssue(row.id, 'easting', `Enter easting in ${axisLabel}`);
        valid = false;
      }
      if (northing === null) {
        setRowIssue(row.id, 'northing', `Enter northing in ${axisLabel}`);
        valid = false;
      }
      if (easting !== null && northing !== null) {
        points.push({ x: toMetres(easting, draft.unit), y: toMetres(northing, draft.unit) });
      }
    }
    if (valid && points.length === draft.points.length) {
      geometry = geometryFromCoordinates(points);
    }
  }

  let areaDifferenceM2: number | null = null;
  let areaDifferencePct: number | null = null;
  if (geometry && statedAreaM2 !== null && statedAreaM2 > 0) {
    areaDifferenceM2 = geometry.areaM2 - statedAreaM2;
    areaDifferencePct = (areaDifferenceM2 / statedAreaM2) * 100;
  }

  return {
    geometry,
    issues,
    rowIssues,
    simpleIssues,
    shapeEstimate,
    methodLabel,
    statedAreaM2,
    areaDifferenceM2,
    areaDifferencePct,
  };
}
