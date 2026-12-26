import type { ReadingCorrection, CorrectionField } from '../import/corrections';
import {
  CONTRIBUTION_DELETION_DAYS,
  CONTRIBUTION_IMAGE_RETENTION_DAYS,
  CONTRIBUTION_LABEL_RETENTION_MONTHS,
  CONTRIBUTION_LICENSE_TEXT,
  CONTRIBUTION_NOTICE_VERSION,
  CONTRIBUTION_PURPOSE,
  CONTRIBUTION_PURPOSE_ID,
  CONTRIBUTION_RETENTION_TEXT,
} from './content';

/**
 * Local-only contribution consent state.
 *
 * Nothing here performs a network request. The consent screen lets an owner
 * choose whether selected corrections may be used, previews exactly what would
 * be included, and builds a downloadable package the owner can send themselves.
 */
export const CONTRIBUTION_STATE_KEY = 'dreamland.contribution.v1';
export const CONTRIBUTION_FORMAT_VERSION = 1;

const CONTRIBUTION_ID_PREFIX = 'dlc-';
const CONTRIBUTION_ID_BYTES = 8;
const CONTRIBUTION_ID_PATTERN = /^dlc-[a-z0-9]{6,32}$/;

export interface ContributionSelection {
  values: boolean;
  crops: boolean;
}

export interface ContributionState {
  consent: boolean;
  consentVersion: string;
  purposeId: string;
  grantedAt: string | null;
  selection: ContributionSelection;
  permissionConfirmed: boolean;
  excludedCorrectionIds: string[];
  contributionId: string | null;
}

export interface LoadedContributionState {
  state: ContributionState;
  needsReconsent: boolean;
}

export type ContributionPackagedCorrection = {
  field?: CorrectionField;
  beforeText?: string;
  afterText?: string;
  units?: 'm' | 'ft';
  confidence?: number | null;
  appVersion?: string;
  cropDataUrl?: string;
};

export interface ContributionPackage {
  format: 'dreamland-contribution';
  formatVersion: typeof CONTRIBUTION_FORMAT_VERSION;
  contributionId: string;
  createdAt: string;
  purpose: string;
  purposeId: string;
  noticeVersion: string;
  selection: ContributionSelection;
  license: string;
  retention: {
    text: string;
    imageDays: number;
    labelMonths: number;
    deletionDays: number;
    trainedModelLimit: string;
  };
  privacy: {
    metadataStripped: string;
    notRequested: string[];
  };
  corrections: ContributionPackagedCorrection[];
}

export type ContributionBlockReason =
  | 'consent-off'
  | 'no-selection'
  | 'no-permission'
  | 'no-items';

export function defaultContributionState(): ContributionState {
  return {
    consent: false,
    consentVersion: CONTRIBUTION_NOTICE_VERSION,
    purposeId: CONTRIBUTION_PURPOSE_ID,
    grantedAt: null,
    selection: { values: false, crops: false },
    permissionConfirmed: false,
    excludedCorrectionIds: [],
    contributionId: null,
  };
}

function storage(): Storage | null {
  try {
    return typeof localStorage === 'undefined' ? null : localStorage;
  } catch {
    return null;
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null;
}

function validContributionId(value: unknown): string | null {
  return typeof value === 'string' && CONTRIBUTION_ID_PATTERN.test(value) ? value : null;
}

function sanitizeState(raw: unknown): LoadedContributionState {
  if (!isRecord(raw)) return { state: defaultContributionState(), needsReconsent: false };
  const versionsCurrent =
    raw.consentVersion === CONTRIBUTION_NOTICE_VERSION &&
    raw.purposeId === CONTRIBUTION_PURPOSE_ID;
  const contributionId = validContributionId(raw.contributionId);
  if (!versionsCurrent) {
    return {
      state: { ...defaultContributionState(), contributionId },
      needsReconsent: raw.consent === true,
    };
  }
  const selectionRecord = isRecord(raw.selection) ? raw.selection : {};
  const selection: ContributionSelection = {
    values: selectionRecord.values === true,
    crops: selectionRecord.crops === true,
  };
  const permissionConfirmed = raw.permissionConfirmed === true;
  const hasSelection = selection.values || selection.crops;
  const consent = raw.consent === true && hasSelection && permissionConfirmed;
  return {
    state: {
      consent,
      consentVersion: CONTRIBUTION_NOTICE_VERSION,
      purposeId: CONTRIBUTION_PURPOSE_ID,
      grantedAt: consent && typeof raw.grantedAt === 'string' ? raw.grantedAt : null,
      selection,
      permissionConfirmed,
      excludedCorrectionIds: Array.isArray(raw.excludedCorrectionIds)
        ? [...new Set(raw.excludedCorrectionIds.filter((id): id is string => typeof id === 'string'))]
        : [],
      contributionId,
    },
    needsReconsent: false,
  };
}

export function loadContributionState(): LoadedContributionState {
  try {
    const area = storage();
    const raw = area?.getItem(CONTRIBUTION_STATE_KEY);
    if (!raw) return { state: defaultContributionState(), needsReconsent: false };
    return sanitizeState(JSON.parse(raw) as unknown);
  } catch {
    return { state: defaultContributionState(), needsReconsent: false };
  }
}

export function readContributionState(): ContributionState {
  return loadContributionState().state;
}

/** Persist choices locally. Returns false when browser storage refuses the write. */
export function writeContributionState(state: ContributionState): boolean {
  try {
    const area = storage();
    if (!area) return false;
    area.setItem(
      CONTRIBUTION_STATE_KEY,
      JSON.stringify({
        ...state,
        consentVersion: CONTRIBUTION_NOTICE_VERSION,
        purposeId: CONTRIBUTION_PURPOSE_ID,
      }),
    );
    return true;
  } catch {
    return false;
  }
}

/** Remove all contribution choices, selections and the local contribution ID. */
export function clearContributionData(): boolean {
  try {
    const area = storage();
    if (!area) return false;
    area.removeItem(CONTRIBUTION_STATE_KEY);
    return true;
  } catch {
    return false;
  }
}

export function createContributionId(): string {
  const bytes = new Uint8Array(CONTRIBUTION_ID_BYTES);
  if (typeof crypto !== 'undefined' && typeof crypto.getRandomValues === 'function') {
    crypto.getRandomValues(bytes);
  } else {
    for (let index = 0; index < bytes.length; index += 1) {
      bytes[index] = Math.floor(Math.random() * 256);
    }
  }
  const hex = Array.from(bytes, (byte) => byte.toString(16).padStart(2, '0')).join('');
  return `${CONTRIBUTION_ID_PREFIX}${hex}`;
}

function safeCropDataUrl(value: unknown): string | null {
  return typeof value === 'string' && value.startsWith('data:image/jpeg;base64,') ? value : null;
}

/** Crop allowlist shared by the consent preview and package builder. */
export function contributionCropDataUrl(correction: ReadingCorrection): string | null {
  return safeCropDataUrl(correction.cropDataUrl);
}

export function correctionHasSelectedData(
  correction: ReadingCorrection,
  state: ContributionState,
): boolean {
  if (state.selection.values) return true;
  return state.selection.crops && contributionCropDataUrl(correction) !== null;
}

export function includedCorrections(
  corrections: readonly ReadingCorrection[],
  state: ContributionState,
): ReadingCorrection[] {
  const excluded = new Set(state.excludedCorrectionIds);
  return corrections.filter(
    (correction) => !excluded.has(correction.id) && correctionHasSelectedData(correction, state),
  );
}

export function contributionChoiceError(
  state: ContributionState,
  corrections: readonly ReadingCorrection[],
): Exclude<ContributionBlockReason, 'consent-off'> | null {
  if (!state.selection.values && !state.selection.crops) return 'no-selection';
  if (!state.permissionConfirmed) return 'no-permission';
  if (includedCorrections(corrections, state).length === 0) return 'no-items';
  return null;
}

export function contributionPackageError(
  state: ContributionState,
  corrections: readonly ReadingCorrection[],
): ContributionBlockReason | null {
  if (!state.consent) return 'consent-off';
  return contributionChoiceError(state, corrections);
}

export type AllowContributionResult =
  | { ok: true; state: ContributionState }
  | { ok: false; reason: Exclude<ContributionBlockReason, 'consent-off'> };

export function allowContribution(
  state: ContributionState,
  corrections: readonly ReadingCorrection[],
  now: Date = new Date(),
): AllowContributionResult {
  const reason = contributionChoiceError(state, corrections);
  if (reason) return { ok: false, reason };
  return {
    ok: true,
    state: {
      ...state,
      consent: true,
      consentVersion: CONTRIBUTION_NOTICE_VERSION,
      purposeId: CONTRIBUTION_PURPOSE_ID,
      grantedAt: now.toISOString(),
      contributionId: state.contributionId ?? createContributionId(),
    },
  };
}

/** Keep the ID if one exists so an owner can still ask to delete a sent package. */
export function declineContribution(state: ContributionState): ContributionState {
  return {
    ...defaultContributionState(),
    contributionId: state.contributionId,
  };
}

export function withdrawContributionConsent(state: ContributionState): ContributionState {
  return { ...state, consent: false, grantedAt: null };
}

export function updateContributionSelection(
  state: ContributionState,
  selection: ContributionSelection,
): ContributionState {
  if (state.selection.values === selection.values && state.selection.crops === selection.crops) {
    return state;
  }
  // Changing what could be shared requires an explicit new "allow" choice.
  return { ...state, selection, consent: false, grantedAt: null };
}

export function updateContributionPermission(
  state: ContributionState,
  permissionConfirmed: boolean,
): ContributionState {
  if (state.permissionConfirmed === permissionConfirmed) return state;
  return { ...state, permissionConfirmed, consent: false, grantedAt: null };
}

export function toggleExcludedCorrection(state: ContributionState, correctionId: string): ContributionState {
  const excluded = state.excludedCorrectionIds.includes(correctionId)
    ? state.excludedCorrectionIds.filter((id) => id !== correctionId)
    : [...state.excludedCorrectionIds, correctionId].sort();
  return { ...state, excludedCorrectionIds: excluded, consent: false, grantedAt: null };
}

function packageCorrection(
  correction: ReadingCorrection,
  state: ContributionState,
): ContributionPackagedCorrection | null {
  const entry: ContributionPackagedCorrection = {};
  if (state.selection.values) {
    entry.field = correction.field;
    entry.beforeText = correction.beforeText;
    entry.afterText = correction.afterText;
    entry.units = correction.units;
    entry.confidence = typeof correction.confidence === 'number' && Number.isFinite(correction.confidence)
      ? correction.confidence
      : null;
    entry.appVersion = typeof correction.appVersion === 'string' ? correction.appVersion : '';
  }
  if (state.selection.crops) {
    const crop = safeCropDataUrl(correction.cropDataUrl);
    if (crop) entry.cropDataUrl = crop;
  }
  return Object.keys(entry).length > 0 ? entry : null;
}

/**
 * Build the exact downloadable package. Only allowlisted fields are copied;
 * local IDs, timestamps, file names and any unknown stored fields are excluded.
 */
export function buildContributionPackage(
  corrections: readonly ReadingCorrection[],
  state: ContributionState,
  createdAt: string = new Date().toISOString(),
): ContributionPackage | null {
  if (contributionPackageError(state, corrections) !== null) return null;
  if (!state.contributionId) return null;
  const entries = includedCorrections(corrections, state)
    .map((correction) => packageCorrection(correction, state))
    .filter((entry): entry is ContributionPackagedCorrection => entry !== null);
  if (entries.length === 0) return null;
  return {
    format: 'dreamland-contribution',
    formatVersion: CONTRIBUTION_FORMAT_VERSION,
    contributionId: state.contributionId,
    createdAt,
    purpose: CONTRIBUTION_PURPOSE,
    purposeId: CONTRIBUTION_PURPOSE_ID,
    noticeVersion: CONTRIBUTION_NOTICE_VERSION,
    selection: { ...state.selection },
    license: CONTRIBUTION_LICENSE_TEXT,
    retention: {
      text: CONTRIBUTION_RETENTION_TEXT,
      imageDays: CONTRIBUTION_IMAGE_RETENTION_DAYS,
      labelMonths: CONTRIBUTION_LABEL_RETENTION_MONTHS,
      deletionDays: CONTRIBUTION_DELETION_DAYS,
      trainedModelLimit:
        'Once data has trained or tuned a model, it cannot be taken back out of that model.',
    },
    privacy: {
      metadataStripped:
        'Crops are re-encoded JPEGs drawn on a canvas; EXIF, GPS and other image metadata are not included. The original photo and file name are not included.',
      notRequested: ['whole plan photos', 'layouts', 'how you use the app'],
    },
    corrections: entries,
  };
}

export function contributionPreviewJson(pkg: ContributionPackage): string {
  return JSON.stringify(
    pkg,
    (key, value: unknown) => {
      if (key === 'cropDataUrl' && typeof value === 'string') return '[small JPEG crop shown above]';
      return value;
    },
    2,
  );
}

export function contributionFileName(contributionId: string): string {
  const safe = contributionId.replace(/[^a-z0-9-]/gi, '');
  return `dreamland-contribution-${safe}.json`;
}
