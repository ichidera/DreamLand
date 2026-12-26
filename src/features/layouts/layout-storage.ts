import type { EdgeDraftRow, PointDraftRow, SurveyDraft } from '../../domain/survey/draft';
import { createSimpleDraft, type SimpleDraft } from '../../domain/survey/simple-draft';
import { uid } from '../../domain/shared/ids';
import type { VisionItem } from '../../domain/vision/types';
import { normalizeBuildingStyle } from '../../domain/vision/building-style';

export interface SavedLayout {
  id: string;
  name: string;
  savedAt: string;
  draft: SurveyDraft;
  items: VisionItem[];
}

export interface WorkingState {
  draft: SurveyDraft;
  items: VisionItem[];
}

const LAYOUTS_KEY = 'dreamland.layouts.v1';
const WORKING_KEY = 'dreamland.working.v1';
const MAX_SAVED_LAYOUTS = 40;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null;
}

function readJson<T>(key: string): T | null {
  try {
    if (typeof localStorage === 'undefined') return null;
    const raw = localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : null;
  } catch {
    return null;
  }
}

function writeJson(key: string, value: unknown): boolean {
  try {
    if (typeof localStorage === 'undefined') return false;
    localStorage.setItem(key, JSON.stringify(value));
    return true;
  } catch {
    return false;
  }
}

const SIMPLE_SHAPES: ReadonlySet<string> = new Set(['rectangle', 'quad', 'draw']);

function normalizeSimpleDraft(value: unknown): SimpleDraft | null {
  if (!isRecord(value)) return null;
  if (value.shape === undefined) {
    // Drafts saved before the friendly shape builder still load cleanly.
    return createSimpleDraft();
  }
  if (typeof value.shape !== 'string' || !SIMPLE_SHAPES.has(value.shape)) return null;
  if (typeof value.rectWidth !== 'string' || typeof value.rectDepth !== 'string') return null;
  if (
    !Array.isArray(value.quadSides) ||
    value.quadSides.length !== 4 ||
    !value.quadSides.every((side) => typeof side === 'string')
  ) {
    return null;
  }
  if (typeof value.quadArea !== 'string') return null;
  if (!isRecord(value.draw)) return null;
  const corners = value.draw.corners;
  const sides = value.draw.sides;
  if (
    !Array.isArray(corners) ||
    !corners.every(
      (corner) =>
        isRecord(corner) &&
        isFiniteNumber(corner.x) &&
        isFiniteNumber(corner.y),
    ) ||
    !Array.isArray(sides) ||
    !sides.every((side) => typeof side === 'string')
  ) {
    return null;
  }
  return {
    shape: value.shape as SimpleDraft['shape'],
    rectWidth: value.rectWidth,
    rectDepth: value.rectDepth,
    quadSides: [...value.quadSides] as [string, string, string, string],
    quadArea: value.quadArea,
    draw: {
      corners: corners.map((corner) => ({
        x: (corner as Record<string, unknown>).x as number,
        y: (corner as Record<string, unknown>).y as number,
      })),
      sides: [...sides] as string[],
    },
  };
}

export function normalizeDraft(value: unknown): SurveyDraft | null {
  if (!isRecord(value)) return null;
  const edgesOk =
    Array.isArray(value.edges) &&
    value.edges.every(
      (row) =>
        isRecord(row) &&
        typeof row.id === 'string' &&
        typeof row.bearing === 'string' &&
        typeof row.distance === 'string',
    );
  const pointsOk =
    Array.isArray(value.points) &&
    value.points.every(
      (row) =>
        isRecord(row) &&
        typeof row.id === 'string' &&
        typeof row.easting === 'string' &&
        typeof row.northing === 'string',
    );
  const simple = normalizeSimpleDraft(value.simple);
  if (
    !edgesOk ||
    !pointsOk ||
    !simple ||
    typeof value.plotName !== 'string' ||
    (value.unit !== 'm' && value.unit !== 'ft') ||
    (value.mode !== 'simple' && value.mode !== 'edges' && value.mode !== 'points') ||
    typeof value.statedArea !== 'string'
  ) {
    return null;
  }
  return {
    plotName: value.plotName,
    unit: value.unit,
    mode: value.mode,
    simple,
    edges: (value.edges as EdgeDraftRow[]).map((row) => ({ ...row })),
    points: (value.points as PointDraftRow[]).map((row) => ({ ...row })),
    statedArea: value.statedArea,
  };
}

const RECT_KINDS: ReadonlySet<string> = new Set(['building', 'road', 'path', 'pool', 'lawn', 'crop']);
const CIRCLE_KINDS: ReadonlySet<string> = new Set(['tree', 'plant']);

function isFiniteNumber(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value);
}

function optionalHeightOk(value: Record<string, unknown>): boolean {
  return value.heightM === undefined || (isFiniteNumber(value.heightM) && value.heightM > 0);
}

function optionalLockedOk(value: Record<string, unknown>): boolean {
  return value.locked === undefined || typeof value.locked === 'boolean';
}

function isItem(value: unknown): value is VisionItem {
  if (!isRecord(value)) return false;
  const baseOk =
    typeof value.id === 'string' &&
    typeof value.label === 'string' &&
    typeof value.kind === 'string' &&
    isFiniteNumber(value.x) &&
    isFiniteNumber(value.y) &&
    optionalLockedOk(value);
  if (!baseOk) return false;
  if (value.shape === 'circle') {
    return (
      typeof value.kind === 'string' &&
      CIRCLE_KINDS.has(value.kind) &&
      isFiniteNumber(value.diameterM) &&
      optionalHeightOk(value)
    );
  }
  if (value.shape === 'rect') {
    return (
      typeof value.kind === 'string' &&
      RECT_KINDS.has(value.kind) &&
      isFiniteNumber(value.widthM) &&
      isFiniteNumber(value.depthM) &&
      isFiniteNumber(value.rotationDeg) &&
      optionalHeightOk(value)
    );
  }
  if (value.shape === 'line') {
    return (
      value.kind === 'fence' &&
      isFiniteNumber(value.lengthM) &&
      isFiniteNumber(value.rotationDeg)
    );
  }
  return false;
}

export function normalizeItem(value: unknown): VisionItem | null {
  if (!isItem(value)) return null;
  const record = value as unknown as Record<string, unknown>;
  const base = {
    id: record.id as string,
    kind: record.kind as VisionItem['kind'],
    label: record.label as string,
    x: record.x as number,
    y: record.y as number,
    ...(record.locked !== undefined ? { locked: record.locked as boolean } : {}),
  };
  if (record.shape === 'circle') {
    return {
      ...base,
      kind: record.kind as 'tree' | 'plant',
      shape: 'circle',
      diameterM: record.diameterM as number,
      ...(record.heightM !== undefined ? { heightM: record.heightM as number } : {}),
    };
  }
  if (record.shape === 'line') {
    return {
      ...base,
      kind: 'fence',
      shape: 'line',
      lengthM: record.lengthM as number,
      rotationDeg: record.rotationDeg as number,
    };
  }
  const kind = record.kind as 'building' | 'road' | 'path' | 'pool' | 'lawn' | 'crop';
  const style = kind === 'building' ? normalizeBuildingStyle(record.style) : undefined;
  return {
    ...base,
    kind,
    shape: 'rect',
    widthM: record.widthM as number,
    depthM: record.depthM as number,
    rotationDeg: record.rotationDeg as number,
    ...(record.heightM !== undefined ? { heightM: record.heightM as number } : {}),
    ...(style ? { style } : {}),
  };
}

export function normalizeSavedLayout(value: unknown): SavedLayout | null {
  if (!isRecord(value)) return null;
  const draft = normalizeDraft(value.draft);
  if (
    typeof value.id !== 'string' ||
    typeof value.name !== 'string' ||
    typeof value.savedAt !== 'string' ||
    !draft ||
    !Array.isArray(value.items)
  ) {
    return null;
  }
  const items = value.items.map(normalizeItem);
  if (items.some((item) => item === null)) return null;
  return {
    id: value.id,
    name: value.name,
    savedAt: value.savedAt,
    draft,
    items: items as VisionItem[],
  };
}

function persistLayouts(layouts: SavedLayout[]): boolean {
  return writeJson(LAYOUTS_KEY, layouts.slice(0, MAX_SAVED_LAYOUTS));
}

export function listSavedLayouts(): SavedLayout[] {
  const data = readJson<unknown>(LAYOUTS_KEY);
  if (!Array.isArray(data)) return [];
  return data
    .map(normalizeSavedLayout)
    .filter((layout): layout is SavedLayout => layout !== null)
    .sort((a, b) => b.savedAt.localeCompare(a.savedAt));
}

export function saveLayoutRecord(input: {
  name: string;
  draft: SurveyDraft;
  items: VisionItem[];
}): SavedLayout | null {
  const layout: SavedLayout = {
    id: uid('layout'),
    name: input.name.trim() || 'Untitled layout',
    savedAt: new Date().toISOString(),
    draft: input.draft,
    items: input.items,
  };
  const next = [layout, ...listSavedLayouts()].slice(0, MAX_SAVED_LAYOUTS);
  return persistLayouts(next) ? layout : null;
}

export interface LayoutConflictRename {
  originalName: string;
  importedName: string;
}

export interface LayoutMergeResult {
  layouts: SavedLayout[];
  renamed: LayoutConflictRename[];
  persisted: boolean;
}

/** Order-independent JSON so identical layout content is not mistaken for a conflict. */
function canonicalJson(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(canonicalJson).join(',')}]`;
  if (value !== null && typeof value === 'object') {
    const record = value as Record<string, unknown>;
    return `{${Object.keys(record)
      .sort()
      .map((key) => `${JSON.stringify(key)}:${canonicalJson(record[key])}`)
      .join(',')}}`;
  }
  return JSON.stringify(value);
}

function layoutContentKey(layout: SavedLayout): string {
  return canonicalJson({ name: layout.name, draft: layout.draft, items: layout.items });
}

function uniqueImportedName(baseName: string, usedNames: Set<string>): string {
  const clean = baseName.trim() || 'Untitled layout';
  const first = `${clean} (imported)`;
  if (!usedNames.has(first.toLowerCase())) return first;
  let suffix = 2;
  let candidate = `${clean} (imported ${suffix})`;
  while (usedNames.has(candidate.toLowerCase())) {
    suffix += 1;
    candidate = `${clean} (imported ${suffix})`;
  }
  return candidate;
}

/**
 * Merge imported layouts by id without discarding layouts already on this
 * device. A same-id layout with identical content is skipped; one with
 * different content is kept alongside the local copy under a fresh id and a
 * unique "(imported)" name.
 */
export function mergeSavedLayouts(incoming: SavedLayout[]): LayoutMergeResult {
  const byId = new Map(listSavedLayouts().map((layout) => [layout.id, layout]));
  const usedNames = new Set([...byId.values()].map((layout) => layout.name.trim().toLowerCase()));
  const renamed: LayoutConflictRename[] = [];
  let changed = false;
  for (const raw of incoming) {
    const normalized = normalizeSavedLayout(raw);
    if (!normalized) continue;
    const existing = byId.get(normalized.id);
    if (!existing) {
      byId.set(normalized.id, normalized);
      usedNames.add(normalized.name.trim().toLowerCase());
      changed = true;
      continue;
    }
    if (layoutContentKey(existing) === layoutContentKey(normalized)) continue;
    const importedName = uniqueImportedName(normalized.name, usedNames);
    const copy: SavedLayout = { ...normalized, id: uid('layout'), name: importedName };
    byId.set(copy.id, copy);
    usedNames.add(importedName.toLowerCase());
    renamed.push({ originalName: normalized.name, importedName });
    changed = true;
  }
  const layouts = [...byId.values()]
    .sort((a, b) => b.savedAt.localeCompare(a.savedAt))
    .slice(0, MAX_SAVED_LAYOUTS);
  const persisted = changed ? persistLayouts(layouts) : true;
  return { layouts, renamed, persisted };
}

export function deleteLayoutRecord(id: string): boolean {
  return persistLayouts(listSavedLayouts().filter((layout) => layout.id !== id));
}

export function normalizeWorkingState(value: unknown): WorkingState | null {
  if (!isRecord(value)) return null;
  const draft = normalizeDraft(value.draft);
  if (!draft || !Array.isArray(value.items)) return null;
  const items = value.items.map(normalizeItem);
  if (items.some((item) => item === null)) return null;
  return { draft, items: items as VisionItem[] };
}

export function readWorkingState(): WorkingState | null {
  return normalizeWorkingState(readJson<unknown>(WORKING_KEY));
}

export function writeWorkingState(state: WorkingState): boolean {
  return writeJson(WORKING_KEY, state);
}

const IMPORT_UNDO_KEY = 'dreamland.import-undo.v1';
export const IMPORT_UNDO_RETENTION_HOURS = 24;
export const IMPORT_UNDO_RETENTION_MS = IMPORT_UNDO_RETENTION_HOURS * 60 * 60 * 1000;

export interface ImportUndoBackup {
  savedAt: string;
  fileName: string;
  working: WorkingState;
}

function normalizeImportUndoBackup(value: unknown): ImportUndoBackup | null {
  if (!isRecord(value)) return null;
  if (typeof value.savedAt !== 'string' || typeof value.fileName !== 'string') return null;
  const savedAtMs = Date.parse(value.savedAt);
  if (!Number.isFinite(savedAtMs)) return null;
  const working = normalizeWorkingState(value.working);
  if (!working) return null;
  return { savedAt: new Date(savedAtMs).toISOString(), fileName: value.fileName, working };
}

export function importUndoRemainingMs(backup: ImportUndoBackup, now = Date.now()): number {
  const savedAtMs = Date.parse(backup.savedAt);
  if (!Number.isFinite(savedAtMs)) return 0;
  return Math.max(0, savedAtMs + IMPORT_UNDO_RETENTION_MS - now);
}

/**
 * Snapshot the open plot before an import replaces it. A newer import
 * replaces any earlier snapshot so Undo always restores the plot that was open
 * just before the latest import. Returns null if storage refuses the write.
 */
export function writeImportUndoBackup(
  working: WorkingState,
  fileName: string,
  now = Date.now(),
): ImportUndoBackup | null {
  const backup: ImportUndoBackup = {
    savedAt: new Date(now).toISOString(),
    fileName,
    working,
  };
  return writeJson(IMPORT_UNDO_KEY, backup) ? backup : null;
}

/** Returns the latest pre-import working plot while it is inside the retention window. */
export function readImportUndoBackup(now = Date.now()): ImportUndoBackup | null {
  const backup = normalizeImportUndoBackup(readJson<unknown>(IMPORT_UNDO_KEY));
  if (!backup) return null;
  if (importUndoRemainingMs(backup, now) <= 0) {
    clearImportUndoBackup();
    return null;
  }
  return backup;
}

export function clearImportUndoBackup(): boolean {
  try {
    if (typeof localStorage === 'undefined') return false;
    localStorage.removeItem(IMPORT_UNDO_KEY);
    return true;
  } catch {
    return false;
  }
}
