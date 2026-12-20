import { parseBearing } from '../../domain/survey/bearing';
import { cornerLabel } from '../../domain/survey/labels';
import type { ReadingCandidate, ReadingCandidateKind } from '../../domain/survey/import/candidates';
import { parseNumberInput } from '../../domain/units/units';
import type { CorrectionField } from './corrections';

export interface SideRow {
  id: string;
}

export type AssignTarget =
  | { kind: 'side'; rowId: string; field: 'distance' | 'bearing' }
  | { kind: 'area' };

export function targetKey(target: AssignTarget): string {
  return target.kind === 'area' ? 'area' : `${target.rowId}:${target.field}`;
}

export function sameTarget(a: AssignTarget | null, b: AssignTarget | null): boolean {
  return a !== null && b !== null && targetKey(a) === targetKey(b);
}

export function correctionFieldFor(target: AssignTarget): CorrectionField {
  if (target.kind === 'area') return 'area';
  return target.field;
}

/** Bearings only go to bearings; every number can go to a distance or the stated area. */
export function isCompatible(candidate: ReadingCandidate, target: AssignTarget): boolean {
  const wantsBearing = target.kind === 'side' && target.field === 'bearing';
  return (candidate.kind === 'bearing') === wantsBearing;
}

export function targetExpectsLabel(target: AssignTarget): string {
  if (target.kind === 'area') return 'a number';
  return target.field === 'bearing' ? 'a bearing' : 'a distance';
}

export function candidateValueError(candidate: ReadingCandidate): string | null {
  if (candidate.kind === 'bearing') {
    const parsed = parseBearing(candidate.text);
    return parsed.ok ? null : parsed.error;
  }
  const value = parseNumberInput(candidate.text);
  if (value === null) return 'Enter a number.';
  if (value <= 0) return 'Use a number greater than zero.';
  return null;
}

export function kindLabel(kind: ReadingCandidateKind): string {
  switch (kind) {
    case 'bearing':
      return 'Bearing';
    case 'area':
      return 'Area';
    case 'unit':
      return 'Units';
    default:
      return 'Number';
  }
}

export function kindGlyph(kind: ReadingCandidateKind): string {
  switch (kind) {
    case 'bearing':
      return 'B';
    case 'area':
      return 'A';
    case 'unit':
      return 'U';
    default:
      return '#';
  }
}

export function kindLongLabel(kind: ReadingCandidateKind): string {
  switch (kind) {
    case 'bearing':
      return 'bearing';
    case 'area':
      return 'area';
    case 'unit':
      return 'unit note';
    default:
      return 'number (distance or area)';
  }
}

export function describeTarget(target: AssignTarget, rows: SideRow[]): string {
  if (target.kind === 'area') return 'stated area';
  const index = rows.findIndex((row) => row.id === target.rowId);
  if (index < 0) return target.field;
  const from = cornerLabel(index);
  const to = rows.length > 1 ? cornerLabel((index + 1) % rows.length) : from;
  return `side ${from}${to} ${target.field}`;
}
