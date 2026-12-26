import { useMemo, useState } from 'react';
import { readCorrections, type CorrectionField, type ReadingCorrection } from '../import/corrections';
import { CONTRIBUTION_STORAGE_FAILURE_MESSAGE } from '../../ui/storageMessages';
import {
  CONTRIBUTION_DELETION_DAYS,
  CONTRIBUTION_IMAGE_RETENTION_DAYS,
  CONTRIBUTION_LABEL_RETENTION_MONTHS,
  CONTRIBUTION_LICENSE_TEXT,
  CONTRIBUTION_PURPOSE,
  FEEDBACK_LINK_LABEL,
  FEEDBACK_URL,
  LEGAL_CONTACT_EMAIL_TODO,
  LEGAL_LAST_UPDATED_DATE,
  LEGAL_VERSION,
} from './content';
import {
  allowContribution,
  buildContributionPackage,
  clearContributionData,
  contributionCropDataUrl,
  contributionFileName,
  contributionPackageError,
  contributionPreviewJson,
  correctionHasSelectedData,
  declineContribution,
  defaultContributionState,
  includedCorrections,
  loadContributionState,
  toggleExcludedCorrection,
  updateContributionPermission,
  updateContributionSelection,
  withdrawContributionConsent,
  writeContributionState,
  type ContributionBlockReason,
  type ContributionSelection,
  type ContributionState,
} from './contribution';
import { legalPageUrl } from './links';

const REASON_COPY: Record<ContributionBlockReason, string> = {
  'consent-off': 'Turn on the consent switch or choose "Allow selected items" first.',
  'no-selection': 'Choose at least one kind of data to share first (corrected values, small crops, or both).',
  'no-permission':
    'Confirm that you own these plan photos or have permission to share the selected crops.',
  'no-items':
    'No saved corrections match this choice yet. Save a correction during photo import first, or choose another data type.',
};

const FIELD_LABELS: Record<CorrectionField, string> = {
  distance: 'Distance',
  bearing: 'Bearing',
  area: 'Area',
};

function confidenceLabel(confidence: number | null): string {
  return typeof confidence === 'number' && Number.isFinite(confidence)
    ? `${Math.round(confidence)}%`
    : 'not recorded';
}

function ContactEmailTodo({ testId }: { testId: string }) {
  return (
    <span className="legal-todo" data-testid={testId}>
      {LEGAL_CONTACT_EMAIL_TODO}
    </span>
  );
}

export interface ContributionScreenProps {
  /** Base URL, mainly for tests. Defaults to Vite's BASE_URL. */
  base?: string;
}

export function ContributionScreen({ base }: ContributionScreenProps) {
  const resolvedBase = base ?? (import.meta.env.BASE_URL || '/');
  const privacyHref = legalPageUrl(resolvedBase, 'privacy');
  const termsHref = legalPageUrl(resolvedBase, 'terms');

  const [initial] = useState(() => loadContributionState());
  const [state, setState] = useState<ContributionState>(initial.state);
  const [needsReconsent, setNeedsReconsent] = useState<boolean>(initial.needsReconsent);
  const [corrections] = useState<ReadingCorrection[]>(() => readCorrections());
  const [storageError, setStorageError] = useState<string | null>(null);
  const [validationError, setValidationError] = useState<string | null>(null);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [copyStatus, setCopyStatus] = useState<string | null>(null);

  const included = useMemo(() => includedCorrections(corrections, state), [corrections, state]);
  const includedIds = useMemo(() => new Set(included.map((item) => item.id)), [included]);
  const packageError = contributionPackageError(state, corrections);
  const packageFile = useMemo(
    () =>
      packageError === null
        ? buildContributionPackage(corrections, state, state.grantedAt ?? undefined)
        : null,
    [corrections, packageError, state],
  );
  const hasSelection = state.selection.values || state.selection.crops;

  const persist = (next: ContributionState, message: string): boolean => {
    if (!writeContributionState(next)) {
      setStorageError(CONTRIBUTION_STORAGE_FAILURE_MESSAGE);
      setValidationError(null);
      setStatusMessage(null);
      return false;
    }
    setState(next);
    setStorageError(null);
    setValidationError(null);
    setNeedsReconsent(false);
    setStatusMessage(message);
    return true;
  };

  const handleAllow = () => {
    const result = allowContribution(state, corrections);
    if (!result.ok) {
      setValidationError(REASON_COPY[result.reason]);
      setStatusMessage(null);
      return;
    }
    persist(
      result.state,
      'Consent is on for the selected items. DreamLand still does not send anything automatically — download the package and send it yourself if you want to.',
    );
  };

  const handleDecline = () => {
    persist(
      declineContribution(state),
      'Off — no thanks. Nothing will be shared, and the planner works exactly the same.',
    );
  };

  const handleSwitch = (nextOn: boolean) => {
    if (!nextOn) {
      persist(
        withdrawContributionConsent(state),
        'Consent withdrawn. DreamLand works exactly the same, and no new package can be made until you allow selected items again.',
      );
      return;
    }
    handleAllow();
  };

  const scopeChangeMessage = (changedWhileOn: boolean, what: string): string =>
    changedWhileOn
      ? `${what} changed, so consent is off until you choose "Allow selected items" again.`
      : `${what} updated.`;

  const handleCategoryChange = (patch: Partial<ContributionSelection>) => {
    const nextSelection = { ...state.selection, ...patch };
    const next = updateContributionSelection(state, nextSelection);
    if (next === state) return;
    persist(next, scopeChangeMessage(state.consent, 'What could be shared'));
  };

  const handlePermissionChange = (checked: boolean) => {
    const next = updateContributionPermission(state, checked);
    if (next === state) return;
    persist(next, scopeChangeMessage(state.consent, 'Permission confirmation'));
  };

  const handleToggleExcluded = (id: string) => {
    const wasConsentOn = state.consent;
    persist(
      toggleExcludedCorrection(state, id),
      scopeChangeMessage(wasConsentOn, 'The item list'),
    );
  };

  const handleCopyId = async () => {
    if (!state.contributionId) return;
    try {
      if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
        await navigator.clipboard.writeText(state.contributionId);
        setCopyStatus('Contribution ID copied.');
      } else {
        setCopyStatus('Clipboard is not available here. Select the ID and copy it manually.');
      }
    } catch {
      setCopyStatus('Could not copy automatically. Select the ID and copy it manually.');
    }
  };

  const handleDownload = () => {
    if (!packageFile) {
      setValidationError(REASON_COPY[packageError ?? 'consent-off']);
      return;
    }
    const text = JSON.stringify(packageFile, null, 2);
    const blob = new Blob([text], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.download = contributionFileName(packageFile.contributionId);
    document.body.appendChild(anchor);
    anchor.click();
    anchor.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 2000);
    setValidationError(null);
    setStatusMessage(
      `Contribution package downloaded with ${included.length} item${included.length === 1 ? '' : 's'}. DreamLand did not send it — nothing leaves your device unless you send the file yourself.`,
    );
  };

  const handleDelete = () => {
    const confirmed = window.confirm(
      'Delete your contribution choices, selection and contribution ID from this browser? This cannot be undone. A package you already downloaded or sent cannot be recalled by this button.',
    );
    if (!confirmed) return;
    if (!clearContributionData()) {
      setStorageError(CONTRIBUTION_STORAGE_FAILURE_MESSAGE);
      return;
    }
    setState(defaultContributionState());
    setNeedsReconsent(false);
    setStorageError(null);
    setValidationError(null);
    setCopyStatus(null);
    setStatusMessage(
      'Deleted your contribution choices, selection and contribution ID from this browser. Your saved corrections log and your plots are unchanged. If you sent a package already, quote your contribution ID in a deletion request using the deletion contact on this page.',
    );
  };

  const downloadDisabled = packageFile === null;
  const packageHint = packageFile
    ? `Ready: ${included.length} item${included.length === 1 ? '' : 's'} selected. Downloading makes a local file only; nothing is sent automatically.`
    : state.consent
      ? REASON_COPY[packageError ?? 'consent-off']
      : 'Allow your selected items above before downloading a package.';

  return (
    <article className="legal-doc legal-doc--wide legal-contribution" aria-labelledby="contribution-title">
      <p className="legal-eyebrow">Data contribution consent</p>
      <h1 id="contribution-title">Choose whether to help improve plan-photo reading.</h1>
      <p className="legal-meta">Version {LEGAL_VERSION} · Last updated {LEGAL_LAST_UPDATED_DATE} · Separate from the Terms of Use</p>

      <section className="legal-summary" aria-labelledby="contribution-summary-title" data-testid="contribution-summary">
        <h2 id="contribution-summary-title">What this means for you</h2>
        <p>
          This is a separate, optional choice. It is <strong>off by default</strong> and nothing is pre-ticked.
          Declining never changes how DreamLand works or how well it works.
        </p>
        <ul>
          <li>
            <strong>No upload endpoint is connected in this hosted version.</strong> DreamLand does not send your
            data anywhere or call a contributions server. This screen can prepare a JSON package on your device
            for you to review, download and send yourself if you choose.
          </li>
          <li>
            <strong>Specific purpose only.</strong> If you allow it, selected items are used only to{' '}
            {CONTRIBUTION_PURPOSE}. If DreamLand later wants another use, it must ask you again.
          </li>
          <li>
            <strong>Only small, selected items.</strong> Corrected values and/or small crops around numbers. Whole
            plan photos, layouts and information about how you use the app are not requested.
          </li>
          <li>
            <strong>You keep ownership.</strong> You give permission only for that purpose. No selling, no ads,
            and no sharing with researchers, publishing in a dataset or model, or training someone else's model
            without asking you separately.
          </li>
          <li>
            <strong>Review before sending.</strong> The preview below shows exactly what would be included. Remove
            any item you do not want to share. Only share plan photos you own or have permission to share.
          </li>
          <li>
            <strong>You can withdraw.</strong> Turn the visible switch off, or use <em>Delete what I've shared</em> to
            clear your local choices and contribution ID. See the{' '}
            <a href={privacyHref}>Privacy Policy</a> and <a href={termsHref}>Terms of Use</a>.
          </li>
        </ul>
      </section>

      <section className="contribution-card" aria-labelledby="contribution-choose-title">
        <p className="legal-step">Step 1</p>
        <h2 id="contribution-choose-title">Choose what you would share</h2>
        <p className="contribution-intro">
          Nothing is selected yet. Tick only what you want to include, and confirm you have the right to share it.
        </p>

        <label className="contribution-option">
          <input
            type="checkbox"
            checked={state.selection.values}
            onChange={(event) => handleCategoryChange({ values: event.target.checked })}
            data-testid="contribution-values"
          />
          <span>
            <strong>Corrected values (text)</strong>
            <small>
              The field type (distance, bearing or area), the text the reader produced before your correction,
              the corrected text you entered, units, confidence if recorded, and app version. No file name,
              plot name, date or local record ID is included.
            </small>
          </span>
        </label>

        <label className="contribution-option">
          <input
            type="checkbox"
            checked={state.selection.crops}
            onChange={(event) => handleCategoryChange({ crops: event.target.checked })}
            data-testid="contribution-crops"
          />
          <span>
            <strong>Small crops around the numbers (images)</strong>
            <small>
              The small JPEG crop already saved around each corrected number. Crops are drawn onto a canvas and
              re-encoded, which strips EXIF, GPS and other image metadata. The original photo and file name are
              never included.
            </small>
          </span>
        </label>

        <div className="contribution-not-requested">
          <p>
            <strong>Whole plan photos: not requested.</strong> A full plan can show owner names, plot numbers, QR
            codes, stamps and a location. This version does not ask for them. If you ever choose to send a crop,
            remember it can still show details around the number; blurring and removal are not perfect.
          </p>
          <p>
            <strong>Layouts and app usage: not requested.</strong> We do not ask for your layouts or for information
            about how you use DreamLand.
          </p>
        </div>

        <label className="contribution-option contribution-permission">
          <input
            type="checkbox"
            checked={state.permissionConfirmed}
            onChange={(event) => handlePermissionChange(event.target.checked)}
            data-testid="contribution-permission"
          />
          <span>
            <strong>I own these plan photos or have permission to share these crops</strong>
            <small>Do not send another person's plan or private details without their permission.</small>
          </span>
        </label>
      </section>

      <section className="contribution-card" aria-labelledby="contribution-preview-title" data-testid="contribution-preview">
        <p className="legal-step">Step 2</p>
        <h2 id="contribution-preview-title">Review exactly what would be shared</h2>
        <p className="contribution-intro">
          We do not call contributions "anonymous": a plot's shape, size and visible details can identify a
          property. When a package is received, we remove names and contact details that are visible before using it
          for labelling, but that is not perfect. Check every crop yourself and remove anything you do not want to
          share. Only share plans you own or have permission to share.
        </p>

        {!hasSelection ? (
          <p className="contribution-empty" data-testid="contribution-empty">
            {corrections.length === 0
              ? 'No saved corrections are in this browser yet. To have something to review, open photo import in the planner, turn on the optional corrections log, and save a correction.'
              : `You have ${corrections.length} saved correction${corrections.length === 1 ? '' : 's'} on this device. Choose at least one kind of data above to see exactly what would be included.`}
          </p>
        ) : corrections.length === 0 ? (
          <p className="contribution-empty" data-testid="contribution-empty">
            No saved corrections are in this browser yet. Nothing can be included until you save a correction in the
            photo import screen. The planner works exactly the same without contributing.
          </p>
        ) : (
          <>
            <p className="contribution-count" data-testid="contribution-count">
              {included.length === 0
                ? 'No saved correction matches this choice yet.'
                : `${included.length} of ${corrections.length} saved correction${corrections.length === 1 ? '' : 's'} would be included.`}
            </p>
            <ul className="contribution-items">
              {corrections.map((correction) => {
                const available = correctionHasSelectedData(correction, state);
                const excluded = state.excludedCorrectionIds.includes(correction.id);
                const isIncluded = includedIds.has(correction.id);
                const crop = contributionCropDataUrl(correction);
                const statusLabel = !available ? 'Skipped' : excluded ? 'Removed' : isIncluded ? 'Included' : 'Skipped';
                return (
                  <li
                    key={correction.id}
                    className={`contribution-item ${isIncluded ? 'is-included' : 'is-excluded'}`}
                    data-testid={`contribution-item-${correction.id}`}
                  >
                    <div className="contribution-item-head">
                      <strong>{FIELD_LABELS[correction.field] ?? correction.field} correction</strong>
                      <span className={`contribution-badge contribution-badge--${statusLabel.toLowerCase()}`}>
                        {statusLabel}
                      </span>
                    </div>
                    <p className="contribution-item-summary">
                      {correction.beforeText || '(empty)'} <span aria-hidden="true">→</span>{' '}
                      {correction.afterText || '(empty)'} {correction.units}
                    </p>
                    {state.selection.values && (
                      <dl className="contribution-fields">
                        <div>
                          <dt>Before</dt>
                          <dd>{correction.beforeText || '(empty)'}</dd>
                        </div>
                        <div>
                          <dt>After</dt>
                          <dd>{correction.afterText || '(empty)'}</dd>
                        </div>
                        <div>
                          <dt>Units</dt>
                          <dd>{correction.units}</dd>
                        </div>
                        <div>
                          <dt>Confidence</dt>
                          <dd>{confidenceLabel(correction.confidence)}</dd>
                        </div>
                        <div>
                          <dt>App version</dt>
                          <dd>{correction.appVersion || 'not recorded'}</dd>
                        </div>
                      </dl>
                    )}
                    {state.selection.crops &&
                      (crop ? (
                        <figure className="contribution-crop">
                          <img src={crop} alt="Small crop around the corrected number" />
                          <figcaption>Small JPEG crop — check for names, stamps or other details.</figcaption>
                        </figure>
                      ) : (
                        <p className="contribution-item-note">No crop was saved for this correction.</p>
                      ))}
                    {available && (
                      <button
                        type="button"
                        className="legal-button legal-button--quiet"
                        onClick={() => handleToggleExcluded(correction.id)}
                        data-testid={`contribution-remove-${correction.id}`}
                      >
                        {excluded ? 'Include again' : 'Remove from package'}
                      </button>
                    )}
                  </li>
                );
              })}
            </ul>
          </>
        )}

        <div className="contribution-package-info">
          <p>
            <strong>Purpose:</strong> {CONTRIBUTION_PURPOSE}.
          </p>
          <p>
            <strong>Who sees it:</strong> only the DreamLand maintainer, via the email provider used if you send
            the package. No researchers, other third parties or ads; we never sell it or use it to train someone
            else's model.
          </p>
          <p>
            <strong>Retention:</strong> raw crops and the email are deleted once used for labelling and in any event
            within {CONTRIBUTION_IMAGE_RETENTION_DAYS} days of receipt. Corrected values and labels are kept for up
            to {CONTRIBUTION_LABEL_RETENTION_MONTHS} months. Once data has trained or tuned a model, it cannot be
            taken back out of that model.
          </p>
          <p>
            <strong>Deletion requests:</strong> quote your contribution ID in any deletion request. We delete what we
            hold within {CONTRIBUTION_DELETION_DAYS} days, except where the model-training limit above applies.{' '}
            <ContactEmailTodo testId="contribution-deletion-contact-todo" />
          </p>
          <p>
            <strong>Permission you give:</strong> {CONTRIBUTION_LICENSE_TEXT}
          </p>
        </div>

        {packageFile ? (
          <details className="contribution-json-details">
            <summary>View exact package contents (JSON)</summary>
            <pre className="contribution-json" data-testid="contribution-json">
              {contributionPreviewJson(packageFile)}
            </pre>
          </details>
        ) : (
          <p className="contribution-json-hint">
            {packageError === null
              ? 'Your selection is ready. Allow selected items below to enable download and show the exact JSON package.'
              : 'Choose what to include, confirm permission, and allow the selected items below to enable a package.'}
          </p>
        )}
      </section>

      <section className="contribution-card" id="contribution-choice" aria-labelledby="contribution-choice-title">
        <p className="legal-step">Step 3</p>
        <h2 id="contribution-choice-title">Make or withdraw your choice</h2>

        {needsReconsent && (
          <p className="contribution-error" role="status" data-testid="contribution-reconsent">
            The contribution notice changed since your earlier choice, so consent was reset to off. Please review and
            choose again.
          </p>
        )}

        <div className="contribution-status-row">
          <div>
            <span
              className={`contribution-status-pill ${state.consent ? 'is-on' : 'is-off'}`}
              data-testid="contribution-status"
            >
              {state.consent ? 'Consent is on' : 'Consent is off'}
            </span>
            <p className="contribution-status-copy">
              {state.consent
                ? 'Your choice is saved in this browser only. DreamLand still sends nothing automatically.'
                : 'Off by default. Nothing is selected to share and the planner works exactly the same.'}
            </p>
          </div>
          <label className="legal-switch">
            <input
              type="checkbox"
              role="switch"
              checked={state.consent}
              onChange={(event) => handleSwitch(event.target.checked)}
              data-testid="contribution-switch"
            />
            <span className="legal-switch-track" aria-hidden="true" />
            <span className="legal-switch-label">
              Allow my selected items to be used for plan-photo reading
            </span>
          </label>
        </div>

        <div className="legal-choice-grid" role="group" aria-label="Contribution choice">
          <button
            type="button"
            className="legal-choice-button"
            onClick={handleDecline}
            data-testid="contribution-no"
          >
            No thanks — keep it off
          </button>
          <button
            type="button"
            className="legal-choice-button"
            onClick={handleAllow}
            data-testid="contribution-yes"
          >
            Allow selected items
          </button>
        </div>

        {validationError && (
          <p className="contribution-error" role="alert" data-testid="contribution-error">
            {validationError}
          </p>
        )}
        {storageError && (
          <p className="contribution-error" role="alert" data-testid="contribution-storage-error">
            {storageError}
          </p>
        )}
        {statusMessage && (
          <p className="contribution-status-message" role="status" data-testid="contribution-status-message">
            {statusMessage}
          </p>
        )}

        <div className="contribution-download-row">
          <button
            type="button"
            className="legal-button legal-button--primary"
            onClick={handleDownload}
            disabled={downloadDisabled}
            data-testid="contribution-download"
          >
            Download contribution package
          </button>
          <p className="contribution-download-hint" data-testid="contribution-download-hint">
            {packageHint}
          </p>
        </div>
        <p className="contribution-offline-note">
          <strong>Nothing is uploaded by DreamLand.</strong> The download is a local JSON file. If you choose to send
          it, email it as an attachment to the project contribution email alias and quote your contribution ID. Only
          send plans you own or have permission to share.{' '}
          <ContactEmailTodo testId="contribution-send-contact-todo" />
        </p>

        {state.contributionId && (
          <div className="contribution-id-box">
            <div>
              <strong>Your random contribution ID</strong>
              <p>
                Kept only in this browser. Quote this ID in any deletion request or withdrawal message. We use it
                only to match your request to that contribution.
              </p>
              <code data-testid="contribution-id">{state.contributionId}</code>
            </div>
            <button
              type="button"
              className="legal-button legal-button--quiet"
              onClick={() => void handleCopyId()}
              data-testid="contribution-copy-id"
            >
              Copy ID
            </button>
            {copyStatus && (
              <p className="contribution-copy-status" role="status">
                {copyStatus}
              </p>
            )}
          </div>
        )}

        <div className="contribution-withdraw-row">
          <div>
            <h3>Withdraw or delete</h3>
            <p>
              Turn the switch off to withdraw future consent at any time. <em>Delete what I've shared</em> also
              removes your contribution choices, selection and contribution ID from this browser. It cannot recall a
              file you already downloaded or emailed, and it does not delete your saved corrections log or plots.
            </p>
          </div>
          <button
            type="button"
            className="legal-button legal-button--danger"
            onClick={handleDelete}
            data-testid="contribution-delete"
          >
            Delete what I've shared
          </button>
        </div>
      </section>

      <section className="legal-contact-card" aria-labelledby="contribution-contact-title">
        <h2 id="contribution-contact-title">Questions, feedback or withdrawal requests</h2>
        <p>
          For general questions or feedback, use{' '}
          <a href={FEEDBACK_URL} target="_blank" rel="noopener noreferrer">
            {FEEDBACK_LINK_LABEL}
          </a>{' '}
          (opens the separate feedback site in a new tab). For withdrawal or deletion requests, use the subject
          “Withdraw contribution”, quote your contribution ID, and use the deletion email alias.{' '}
          <ContactEmailTodo testId="contribution-contact-todo" />
        </p>
        <p>
          Read the <a href={privacyHref}>Privacy Policy</a> and <a href={termsHref}>Terms of Use</a> for the full
          details, including your rights.
        </p>
      </section>
    </article>
  );
}
