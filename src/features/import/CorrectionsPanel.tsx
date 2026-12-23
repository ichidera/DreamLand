import { useEffect, useState } from 'react';
import {
  clearCorrections,
  correctionsExportJson,
  isCorrectionLogEnabled,
  readCorrections,
  setCorrectionLogEnabled,
} from './corrections';
import { STORAGE_WRITE_FAILURE_MESSAGE } from '../../ui/storageMessages';

interface CorrectionsPanelProps {
  /** Bumped by the import sheet when a correction is recorded, so the count refreshes. */
  revision: number;
}

function downloadJsonFile(filename: string, text: string): void {
  const blob = new Blob([text], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = filename;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 2000);
}

export function CorrectionsPanel({ revision }: CorrectionsPanelProps) {
  const [enabled, setEnabled] = useState<boolean>(() => isCorrectionLogEnabled());
  const [count, setCount] = useState<number>(() => readCorrections().length);
  const [storageError, setStorageError] = useState<string | null>(null);

  useEffect(() => {
    setCount(readCorrections().length);
    setEnabled(isCorrectionLogEnabled());
  }, [revision]);

  const handleToggle = (next: boolean) => {
    if (!setCorrectionLogEnabled(next)) {
      setStorageError(STORAGE_WRITE_FAILURE_MESSAGE);
      return;
    }
    setStorageError(null);
    setEnabled(next);
  };

  const handleExport = () => {
    const stamp = new Date().toISOString().replace(/[-:]/g, '').slice(0, 15);
    downloadJsonFile(`dreamland-reader-corrections-${stamp}.json`, correctionsExportJson());
  };

  const handleClear = () => {
    if (!window.confirm('Delete all saved reading corrections from this browser? This cannot be undone.')) return;
    if (!clearCorrections()) {
      setStorageError(STORAGE_WRITE_FAILURE_MESSAGE);
      return;
    }
    setStorageError(null);
    setCount(0);
  };

  return (
    <details className="corrections-panel" data-testid="corrections-panel">
      <summary>
        Reading corrections <em>(optional)</em>
        <span className="corrections-count" data-testid="corrections-count">
          {count === 0 ? 'none saved' : `${count} saved on this device`}
        </span>
      </summary>
      <div className="corrections-body">
        <label className="corrections-toggle">
          <input
            type="checkbox"
            checked={enabled}
            onChange={(event) => handleToggle(event.target.checked)}
            data-testid="corrections-toggle"
          />
          <span>
            <strong>Save my corrections on this device</strong>
            <small>
              Off by default. When on, DreamLand keeps the corrected value and a small crop around the number in this
              browser, so you can export a file to help evaluate the reader. Nothing is ever uploaded automatically.
            </small>
          </span>
        </label>
        <div className="corrections-actions">
          <button
            type="button"
            className="btn ghost small"
            onClick={handleExport}
            disabled={count === 0}
            data-testid="corrections-export"
          >
            Export corrections file
          </button>
          <button
            type="button"
            className="btn ghost small danger"
            onClick={handleClear}
            disabled={count === 0}
            data-testid="corrections-clear"
          >
            Delete saved corrections
          </button>
        </div>
        <p className="corrections-note">
          Saved files can contain private details from your plan photo. Review before sharing.
        </p>
        {storageError && (
          <p className="import-storage-error" role="alert" data-testid="corrections-storage-error">
            {storageError}
          </p>
        )}
      </div>
    </details>
  );
}
