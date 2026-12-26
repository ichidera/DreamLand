import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { ReadingCorrection } from '../import/corrections';
import {
  CONTRIBUTION_IMAGE_RETENTION_DAYS,
  CONTRIBUTION_LABEL_RETENTION_MONTHS,
  CONTRIBUTION_PURPOSE,
  CONTRIBUTION_PURPOSE_ID,
} from './content';
import { LEGAL_CONTACT_EMAIL, LEGAL_CONTACT_MAILTO } from './contact';
import {
  CONTRIBUTION_FORMAT_VERSION,
  CONTRIBUTION_STATE_KEY,
  allowContribution,
  buildContributionPackage,
  clearContributionData,
  contributionChoiceError,
  contributionFileName,
  contributionPackageError,
  contributionPreviewJson,
  createContributionId,
  declineContribution,
  defaultContributionState,
  includedCorrections,
  loadContributionState,
  readContributionState,
  toggleExcludedCorrection,
  updateContributionPermission,
  updateContributionSelection,
  withdrawContributionConsent,
  writeContributionState,
  type ContributionState,
} from './contribution';

class MemoryStorage implements Storage {
  private readonly values = new Map<string, string>();
  failWrites = false;

  get length(): number {
    return this.values.size;
  }

  clear(): void {
    this.values.clear();
  }

  getItem(key: string): string | null {
    return this.values.get(key) ?? null;
  }

  key(index: number): string | null {
    return [...this.values.keys()][index] ?? null;
  }

  removeItem(key: string): void {
    if (this.failWrites) throw new Error('QuotaExceededError');
    this.values.delete(key);
  }

  setItem(key: string, value: string): void {
    if (this.failWrites) throw new Error('QuotaExceededError');
    this.values.set(key, value);
  }
}

let storage: MemoryStorage;
const originalLocalStorage = Object.getOwnPropertyDescriptor(globalThis, 'localStorage');

beforeEach(() => {
  storage = new MemoryStorage();
  Object.defineProperty(globalThis, 'localStorage', {
    value: storage,
    configurable: true,
    writable: true,
  });
});

afterEach(() => {
  if (originalLocalStorage) Object.defineProperty(globalThis, 'localStorage', originalLocalStorage);
  else Reflect.deleteProperty(globalThis, 'localStorage');
});

const CROP = 'data:image/jpeg;base64,/9j/4AAQSkZJRg==';

function correction(id: string, overrides: Partial<ReadingCorrection> = {}): ReadingCorrection {
  return {
    id,
    createdAt: '2026-12-26T10:00:00.000Z',
    appVersion: '0.5.0',
    field: 'distance',
    beforeText: '41.2',
    afterText: '47',
    units: 'm',
    confidence: 42,
    cropDataUrl: CROP,
    ...overrides,
  };
}

function readyState(overrides: Partial<ContributionState> = {}): ContributionState {
  return {
    ...defaultContributionState(),
    selection: { values: true, crops: false },
    permissionConfirmed: true,
    ...overrides,
  };
}

describe('contribution consent storage', () => {
  it('is off by default with nothing selected or confirmed', () => {
    expect(loadContributionState()).toEqual({
      state: defaultContributionState(),
      needsReconsent: false,
    });
    expect(readContributionState()).toMatchObject({
      consent: false,
      selection: { values: false, crops: false },
      permissionConfirmed: false,
      contributionId: null,
    });
    expect(storage.getItem(CONTRIBUTION_STATE_KEY)).toBeNull();
  });

  it('round-trips choices in the documented local storage key', () => {
    const state = readyState({
      consent: true,
      grantedAt: '2026-12-26T10:05:00.000Z',
      contributionId: 'dlc-0123456789abcdef',
    });
    expect(writeContributionState(state)).toBe(true);
    expect(JSON.parse(storage.getItem(CONTRIBUTION_STATE_KEY) ?? '{}')).toMatchObject({
      consent: true,
      consentVersion: '1.0',
      purposeId: CONTRIBUTION_PURPOSE_ID,
    });
    expect(loadContributionState()).toEqual({ state, needsReconsent: false });
  });

  it('reports failed writes and deletes without throwing', () => {
    storage.failWrites = true;
    expect(writeContributionState(readyState())).toBe(false);
    expect(clearContributionData()).toBe(false);

    storage.failWrites = false;
    expect(writeContributionState(readyState())).toBe(true);
    expect(clearContributionData()).toBe(true);
    expect(storage.getItem(CONTRIBUTION_STATE_KEY)).toBeNull();
    expect(readContributionState()).toEqual(defaultContributionState());
  });

  it('resets consent and asks again when the notice purpose or version changes', () => {
    storage.setItem(
      CONTRIBUTION_STATE_KEY,
      JSON.stringify({
        ...readyState({ consent: true, grantedAt: '2026-01-01T00:00:00.000Z' }),
        consentVersion: '0.9',
        purposeId: CONTRIBUTION_PURPOSE_ID,
      }),
    );
    const oldVersion = loadContributionState();
    expect(oldVersion.needsReconsent).toBe(true);
    expect(oldVersion.state.consent).toBe(false);
    expect(oldVersion.state.selection).toEqual({ values: false, crops: false });
    expect(oldVersion.state.permissionConfirmed).toBe(false);

    storage.setItem(
      CONTRIBUTION_STATE_KEY,
      JSON.stringify({
        ...readyState({ consent: true, contributionId: 'dlc-aaaaaaaaaaaaaaaa' }),
        consentVersion: '1.0',
        purposeId: 'different-purpose-v2',
      }),
    );
    const changedPurpose = loadContributionState();
    expect(changedPurpose.needsReconsent).toBe(true);
    expect(changedPurpose.state.consent).toBe(false);
    // The random ID is kept so a prior withdrawal/delete request can still be matched.
    expect(changedPurpose.state.contributionId).toBe('dlc-aaaaaaaaaaaaaaaa');
  });

  it('ignores malformed stored records safely', () => {
    storage.setItem(CONTRIBUTION_STATE_KEY, '{not json');
    expect(readContributionState()).toEqual(defaultContributionState());

    storage.setItem(
      CONTRIBUTION_STATE_KEY,
      JSON.stringify({
        consent: true,
        consentVersion: '1.0',
        purposeId: CONTRIBUTION_PURPOSE_ID,
        selection: { values: false, crops: false },
        permissionConfirmed: false,
        contributionId: 'bad id!',
      }),
    );
    const loaded = loadContributionState();
    expect(loaded.needsReconsent).toBe(false);
    expect(loaded.state.consent).toBe(false);
    expect(loaded.state.contributionId).toBeNull();
  });

  it('reports unavailable storage without throwing', () => {
    Reflect.deleteProperty(globalThis, 'localStorage');
    expect(loadContributionState()).toEqual({ state: defaultContributionState(), needsReconsent: false });
    expect(writeContributionState(readyState())).toBe(false);
    expect(clearContributionData()).toBe(false);
  });
});

describe('contribution choices', () => {
  const corrections = [correction('corr-1')];

  it('requires a selection, permission and at least one matching item before allowing', () => {
    expect(contributionChoiceError(defaultContributionState(), corrections)).toBe('no-selection');
    expect(contributionChoiceError(readyState({ permissionConfirmed: false }), corrections)).toBe(
      'no-permission',
    );
    expect(
      contributionChoiceError(readyState({ selection: { values: true, crops: true } }), []),
    ).toBe('no-items');

    const empty = allowContribution(defaultContributionState(), corrections);
    expect(empty).toEqual({ ok: false, reason: 'no-selection' });
  });

  it('allows selected items with a local random ID and records when consent was given', () => {
    const allowed = allowContribution(readyState(), corrections, new Date('2026-12-26T10:05:00.000Z'));
    expect(allowed.ok).toBe(true);
    if (!allowed.ok) return;
    expect(allowed.state.consent).toBe(true);
    expect(allowed.state.grantedAt).toBe('2026-12-26T10:05:00.000Z');
    expect(allowed.state.contributionId).toMatch(/^dlc-[a-f0-9]{16}$/);
    expect(writeContributionState(allowed.state)).toBe(true);
    expect(loadContributionState().state.contributionId).toBe(allowed.state.contributionId);
  });

  it('keeps the same ID when consent is withdrawn and allows re-allowing it', () => {
    const allowed = allowContribution(readyState(), corrections);
    if (!allowed.ok) throw new Error('expected allow');
    const withdrawn = withdrawContributionConsent(allowed.state);
    expect(withdrawn.consent).toBe(false);
    expect(withdrawn.grantedAt).toBeNull();
    expect(withdrawn.contributionId).toBe(allowed.state.contributionId);
    expect(withdrawn.selection).toEqual({ values: true, crops: false });

    const again = allowContribution(withdrawn, corrections);
    if (!again.ok) throw new Error('expected re-allow');
    expect(again.state.contributionId).toBe(allowed.state.contributionId);
  });

  it('declining turns everything off, clears the pre-ticked choices and keeps an existing ID', () => {
    const declined = declineContribution(
      readyState({ consent: true, contributionId: 'dlc-0123456789abcdef' }),
    );
    expect(declined).toEqual({
      ...defaultContributionState(),
      contributionId: 'dlc-0123456789abcdef',
    });
  });

  it('changing scope requires a fresh allow choice', () => {
    const allowed = allowContribution(readyState({ selection: { values: true, crops: true } }), corrections);
    if (!allowed.ok) throw new Error('expected allow');
    const changed = updateContributionSelection(allowed.state, { values: true, crops: false });
    expect(changed.consent).toBe(false);
    expect(changed.grantedAt).toBeNull();
    expect(changed.selection).toEqual({ values: true, crops: false });

    const noChange = updateContributionSelection(changed, { values: true, crops: false });
    expect(noChange).toBe(changed);

    const reAllowed = allowContribution(changed, corrections);
    if (!reAllowed.ok) throw new Error('expected re-allow');
    const permissionOff = updateContributionPermission(reAllowed.state, false);
    expect(permissionOff.consent).toBe(false);
    expect(permissionOff.permissionConfirmed).toBe(false);

    const permissionSame = updateContributionPermission(permissionOff, false);
    expect(permissionSame).toBe(permissionOff);
  });

  it('removes individual items and skips items that lack the selected data type', () => {
    const list = [
      correction('corr-crop'),
      correction('corr-no-crop', { cropDataUrl: null }),
      correction('corr-other', {
        field: 'bearing',
        beforeText: 'N 10°',
        afterText: 'N 12°',
        cropDataUrl: null,
      }),
    ];
    const valuesOnly = readyState({ selection: { values: true, crops: false } });
    expect(includedCorrections(list, valuesOnly).map((item) => item.id)).toEqual([
      'corr-crop',
      'corr-no-crop',
      'corr-other',
    ]);

    const cropsOnly = readyState({ selection: { values: false, crops: true } });
    expect(includedCorrections(list, cropsOnly).map((item) => item.id)).toEqual(['corr-crop']);

    const removed = toggleExcludedCorrection(valuesOnly, 'corr-crop');
    expect(removed.excludedCorrectionIds).toEqual(['corr-crop']);
    expect(includedCorrections(list, removed).map((item) => item.id)).toEqual([
      'corr-no-crop',
      'corr-other',
    ]);
    const restored = toggleExcludedCorrection(removed, 'corr-crop');
    expect(restored.excludedCorrectionIds).toEqual([]);
    expect(includedCorrections(list, restored)).toHaveLength(3);

    const allowed = allowContribution(valuesOnly, list);
    if (!allowed.ok) throw new Error('expected allow');
    const excludedWhileOn = toggleExcludedCorrection(allowed.state, 'corr-other');
    expect(excludedWhileOn.consent).toBe(false);
    expect(excludedWhileOn.grantedAt).toBeNull();
  });
});

describe('contribution package', () => {
  const list = [
    correction('corr-1'),
    correction('corr-2', {
      field: 'area',
      beforeText: '512.4',
      afterText: '540',
      confidence: null,
      cropDataUrl: null,
    }),
  ];

  it('does not build while consent is off or blocked', () => {
    expect(buildContributionPackage(list, readyState())).toBeNull();
    expect(contributionPackageError(readyState(), list)).toBe('consent-off');
  });

  it('includes the local random contribution ID generated on allow in every package', () => {
    const allowed = allowContribution(readyState(), list);
    if (!allowed.ok) throw new Error('expected allow');
    const pkg = buildContributionPackage(list, allowed.state);
    expect(pkg).not.toBeNull();
    if (!pkg) return;
    expect(pkg.contributionId).toBe(allowed.state.contributionId);
    expect(pkg.contributionId).toMatch(/^dlc-[a-f0-9]{16}$/);
    expect(buildContributionPackage(list, { ...allowed.state, contributionId: null })).toBeNull();
  });

  it('includes only allowlisted corrected-value fields and excludes local IDs/timestamps/crops', () => {
    const allowed = allowContribution(
      readyState({ selection: { values: true, crops: false } }),
      list,
      new Date('2026-12-26T11:00:00.000Z'),
    );
    if (!allowed.ok) throw new Error('expected allow');
    const pkg = buildContributionPackage(list, allowed.state, '2026-12-26T11:30:00.000Z');
    expect(pkg).not.toBeNull();
    if (!pkg) return;
    expect(pkg.format).toBe('dreamland-contribution');
    expect(pkg.formatVersion).toBe(CONTRIBUTION_FORMAT_VERSION);
    expect(pkg.contributionId).toBe(allowed.state.contributionId);
    expect(pkg.purpose).toBe(CONTRIBUTION_PURPOSE);
    expect(pkg.purposeId).toBe(CONTRIBUTION_PURPOSE_ID);
    expect(pkg.noticeVersion).toBe('1.0');
    expect(pkg.createdAt).toBe('2026-12-26T11:30:00.000Z');
    expect(pkg.selection).toEqual({ values: true, crops: false });
    expect(pkg.retention.imageDays).toBe(CONTRIBUTION_IMAGE_RETENTION_DAYS);
    expect(pkg.retention.labelMonths).toBe(CONTRIBUTION_LABEL_RETENTION_MONTHS);
    expect(pkg.retention.deletionDays).toBe(30);
    expect(pkg.privacy.notRequested).toEqual(['whole plan photos', 'layouts', 'how you use the app']);
    expect(pkg.corrections).toEqual([
      {
        field: 'distance',
        beforeText: '41.2',
        afterText: '47',
        units: 'm',
        confidence: 42,
        appVersion: '0.5.0',
      },
      {
        field: 'area',
        beforeText: '512.4',
        afterText: '540',
        units: 'm',
        confidence: null,
        appVersion: '0.5.0',
      },
    ]);
    const serialised = JSON.stringify(pkg);
    expect(serialised).not.toContain('corr-1');
    expect(serialised).not.toContain('2026-12-26T10:00:00.000Z');
    expect(serialised).not.toContain('cropDataUrl');
    expect(serialised).not.toContain('data:image/jpeg');
  });

  it('includes only small crops for a crops-only choice and skips items without a crop', () => {
    const allowed = allowContribution(
      readyState({ selection: { values: false, crops: true } }),
      list,
    );
    if (!allowed.ok) throw new Error('expected allow');
    const pkg = buildContributionPackage(list, allowed.state);
    expect(pkg).not.toBeNull();
    if (!pkg) return;
    expect(pkg.corrections).toEqual([{ cropDataUrl: CROP }]);
    expect(JSON.stringify(pkg)).not.toContain('41.2');
    expect(JSON.stringify(pkg)).not.toContain('beforeText');
  });

  it('includes both selected data kinds and respects removed items', () => {
    const both = readyState({ selection: { values: true, crops: true } });
    const withoutSecond = {
      ...both,
      excludedCorrectionIds: ['corr-2'],
    };
    const allowed = allowContribution(withoutSecond, list);
    if (!allowed.ok) throw new Error('expected allow');
    const pkg = buildContributionPackage(list, allowed.state);
    expect(pkg).not.toBeNull();
    if (!pkg) return;
    expect(pkg.corrections).toHaveLength(1);
    expect(pkg.corrections[0]).toEqual({
      field: 'distance',
      beforeText: '41.2',
      afterText: '47',
      units: 'm',
      confidence: 42,
      appVersion: '0.5.0',
      cropDataUrl: CROP,
    });
    expect(pkg.privacy.metadataStripped).toContain('EXIF, GPS');
    expect(pkg.license).toContain('You keep ownership');
    expect(pkg.license).toContain("improve the app's ability to read plan photos");
    expect(pkg.license).toContain('will not sell it');
    expect(pkg.license).toContain('share it with researchers');
  });

  it('builds a safe human preview without embedding base64 image data', () => {
    const allowed = allowContribution(readyState({ selection: { values: true, crops: true } }), list);
    if (!allowed.ok) throw new Error('expected allow');
    const pkg = buildContributionPackage(list, allowed.state);
    if (!pkg) throw new Error('expected package');
    const preview = contributionPreviewJson(pkg);
    expect(preview).toContain('[small JPEG crop shown above]');
    expect(preview).not.toContain(CROP);
    expect(preview).toContain('"format": "dreamland-contribution"');
  });

  it('creates safe download file names and a random 16-hex-character local ID', () => {
    const first = createContributionId();
    const second = createContributionId();
    expect(first).toMatch(/^dlc-[a-f0-9]{16}$/);
    expect(second).toMatch(/^dlc-[a-f0-9]{16}$/);
    expect(first).not.toBe(second);
    expect(contributionFileName('dlc-0123456789abcdef')).toBe(
      'dreamland-contribution-dlc-0123456789abcdef.json',
    );
    expect(contributionFileName('../../evil id')).toBe('dreamland-contribution-evilid.json');
  });

  it('uses the configured deletion and contribution email with a plain mailto link', () => {
    expect(LEGAL_CONTACT_EMAIL).toBe('ichideraibekwe@gmail.com');
    expect(LEGAL_CONTACT_MAILTO).toBe(`mailto:${LEGAL_CONTACT_EMAIL}`);
    expect(LEGAL_CONTACT_MAILTO).not.toContain('?');
  });
});
