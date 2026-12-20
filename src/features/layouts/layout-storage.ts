import type { SurveyDraft } from '../../domain/survey/draft';
import { uid } from '../../domain/shared/ids';
import type { VisionItem } from '../../domain/vision/types';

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

function isDraft(value: unknown): value is SurveyDraft {
  if (!isRecord(value)) return false;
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
  return (
    edgesOk &&
    pointsOk &&
    typeof value.plotName === 'string' &&
    (value.unit === 'm' || value.unit === 'ft') &&
    (value.mode === 'edges' || value.mode === 'points') &&
    typeof value.statedArea === 'string'
  );
}

const RECT_KINDS: ReadonlySet<string> = new Set(['building', 'road', 'path', 'pool', 'lawn', 'crop']);
const CIRCLE_KINDS: ReadonlySet<string> = new Set(['tree', 'plant']);

function isFiniteNumber(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value);
}

function optionalHeightOk(value: Record<string, unknown>): boolean {
  return value.heightM === undefined || (isFiniteNumber(value.heightM) && value.heightM > 0);
}

function isItem(value: unknown): value is VisionItem {
  if (!isRecord(value)) return false;
  const baseOk =
    typeof value.id === 'string' &&
    typeof value.label === 'string' &&
    typeof value.kind === 'string' &&
    isFiniteNumber(value.x) &&
    isFiniteNumber(value.y);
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

function isSavedLayout(value: unknown): value is SavedLayout {
  return (
    isRecord(value) &&
    typeof value.id === 'string' &&
    typeof value.name === 'string' &&
    typeof value.savedAt === 'string' &&
    isDraft(value.draft) &&
    Array.isArray(value.items) &&
    value.items.every(isItem)
  );
}

export function listSavedLayouts(): SavedLayout[] {
  const data = readJson<unknown>(LAYOUTS_KEY);
  if (!Array.isArray(data)) return [];
  return data
    .filter(isSavedLayout)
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
  return writeJson(LAYOUTS_KEY, next) ? layout : null;
}

export function deleteLayoutRecord(id: string): void {
  writeJson(
    LAYOUTS_KEY,
    listSavedLayouts().filter((layout) => layout.id !== id),
  );
}

export function readWorkingState(): WorkingState | null {
  const data = readJson<unknown>(WORKING_KEY);
  if (!isRecord(data) || !isDraft(data.draft)) return null;
  const items = Array.isArray(data.items) ? data.items.filter(isItem) : [];
  return { draft: data.draft, items };
}

export function writeWorkingState(state: WorkingState): void {
  writeJson(WORKING_KEY, state);
}
