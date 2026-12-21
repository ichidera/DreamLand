import {
  normalizeSavedLayout,
  normalizeWorkingState,
  type SavedLayout,
  type WorkingState,
} from './layout-storage';

export const PROJECT_FILE_FORMAT = 'dreamland-project';
export const PROJECT_FILE_VERSION = 1;
/** Generous ceiling for a small JSON backup; larger files are refused before parsing. */
export const MAX_PROJECT_FILE_BYTES = 5_000_000;

export interface ProjectFile {
  format: typeof PROJECT_FILE_FORMAT;
  version: typeof PROJECT_FILE_VERSION;
  exportedAt: string;
  working: WorkingState;
  layouts: SavedLayout[];
}

export type ProjectFileParseResult =
  | { ok: true; project: ProjectFile }
  | { ok: false; error: string };

export interface ProjectFileInput {
  working: WorkingState;
  layouts: SavedLayout[];
  exportedAt?: string;
}

/** Plain JSON backup of the current plot plus saved layouts; contains no secrets or paths. */
export function serializeProjectFile(input: ProjectFileInput): string {
  const project: ProjectFile = {
    format: PROJECT_FILE_FORMAT,
    version: PROJECT_FILE_VERSION,
    exportedAt: input.exportedAt ?? new Date().toISOString(),
    working: input.working,
    layouts: input.layouts,
  };
  return JSON.stringify(project, null, 2);
}

export function parseProjectFile(text: string): ProjectFileParseResult {
  if (text.length > MAX_PROJECT_FILE_BYTES) {
    return { ok: false, error: 'That file is too large to be a DreamLand project backup.' };
  }
  let data: unknown;
  try {
    data = JSON.parse(text);
  } catch {
    return { ok: false, error: 'That file is not valid JSON. Choose a DreamLand project backup (.json).' };
  }
  if (typeof data !== 'object' || data === null) {
    return { ok: false, error: 'That file does not look like a DreamLand project backup.' };
  }
  const record = data as Record<string, unknown>;
  if (record.format !== PROJECT_FILE_FORMAT) {
    return { ok: false, error: 'That file is not a DreamLand project backup.' };
  }
  if (record.version !== PROJECT_FILE_VERSION) {
    return {
      ok: false,
      error: `This backup uses format version ${String(record.version)}, which this version of DreamLand cannot open.`,
    };
  }
  const working = normalizeWorkingState(record.working);
  if (!working) {
    return { ok: false, error: 'The plot inside this backup is missing or damaged.' };
  }
  if (!Array.isArray(record.layouts)) {
    return { ok: false, error: 'The saved layouts list inside this backup is missing or damaged.' };
  }
  const layouts: SavedLayout[] = [];
  for (const raw of record.layouts) {
    const layout = normalizeSavedLayout(raw);
    if (!layout) {
      return { ok: false, error: 'One of the saved layouts inside this backup is damaged.' };
    }
    layouts.push(layout);
  }
  return {
    ok: true,
    project: {
      format: PROJECT_FILE_FORMAT,
      version: PROJECT_FILE_VERSION,
      exportedAt: typeof record.exportedAt === 'string' ? record.exportedAt : '',
      working,
      layouts,
    },
  };
}
