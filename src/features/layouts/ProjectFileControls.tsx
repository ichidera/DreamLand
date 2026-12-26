import { useId, useRef, useState, type ChangeEvent } from 'react';
import { downloadBlob, slugify } from '../../ui/download';
import { ModalShell } from '../../ui/ModalShell';
import { IMPORT_BACKUP_FAILURE_MESSAGE } from '../../ui/storageMessages';
import {
  IMPORT_UNDO_RETENTION_HOURS,
  IMPORT_UNDO_RETENTION_MS,
  type ImportUndoBackup,
  type LayoutConflictRename,
  type SavedLayout,
  type WorkingState,
} from './layout-storage';
import {
  MAX_PROJECT_FILE_BYTES,
  parseProjectFile,
  serializeProjectFile,
  type ProjectFile,
} from './project-file';

export interface ProjectImportOptions {
  /** Proceed after the owner has seen that no local Undo copy can be saved. */
  acceptNoUndoBackup?: boolean;
}

export interface ProjectImportOutcome {
  ok: boolean;
  error?: string;
  /** The pre-import backup could not be written; ask before importing without it. */
  backupUnavailable?: boolean;
  /** The import replaced the plot without a local Undo copy. */
  backupSkipped?: boolean;
  renamedLayouts?: LayoutConflictRename[];
  /** Set when the import applied in memory but saving the merged layouts failed. */
  warning?: string;
}

export interface UndoImportOutcome {
  ok: boolean;
  error?: string;
  restoredPlotName?: string;
}

interface ProjectFileControlsProps {
  working: WorkingState;
  layouts: SavedLayout[];
  undoImport: ImportUndoBackup | null;
  onImported: (
    project: ProjectFile,
    fileName: string,
    options?: ProjectImportOptions,
  ) => ProjectImportOutcome;
  onUndoImport: () => UndoImportOutcome;
  compact?: boolean;
}

interface PendingImport {
  project: ProjectFile;
  fileName: string;
  backupUnavailable?: boolean;
  exportedCurrent?: boolean;
}

type Status = { tone: 'ok' | 'error'; text: string };

function formatUndoExpiry(backup: ImportUndoBackup): string {
  const savedAt = Date.parse(backup.savedAt);
  if (!Number.isFinite(savedAt)) return '';
  return new Date(savedAt + IMPORT_UNDO_RETENTION_MS).toLocaleString(undefined, {
    month: 'short',
    day: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  });
}

export function ProjectFileControls({
  working,
  layouts,
  undoImport,
  onImported,
  onUndoImport,
  compact = false,
}: ProjectFileControlsProps) {
  const titleId = useId();
  const inputRef = useRef<HTMLInputElement | null>(null);
  const [status, setStatus] = useState<Status | null>(null);
  const [pending, setPending] = useState<PendingImport | null>(null);

  const handleExport = () => {
    const text = serializeProjectFile({ working, layouts });
    const fileName = `${slugify(working.draft.plotName || 'plot')}-dreamland-project.json`;
    downloadBlob(new Blob([text], { type: 'application/json' }), fileName);
    setStatus({
      tone: 'ok',
      text: `Downloaded ${fileName} — keep it somewhere safe or open it on another device.`,
    });
  };

  const handleFileChosen = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;
    if (file.size > MAX_PROJECT_FILE_BYTES) {
      setStatus({ tone: 'error', text: 'That file is too large to be a DreamLand project backup.' });
      return;
    }
    try {
      const text = await file.text();
      const result = parseProjectFile(text);
      if (!result.ok) {
        setStatus({ tone: 'error', text: result.error });
        return;
      }
      setPending({ project: result.project, fileName: file.name });
      setStatus(null);
    } catch {
      setStatus({ tone: 'error', text: 'Could not read that file. Check that it is a DreamLand project backup.' });
    }
  };

  const confirmImport = () => {
    if (!pending) return;
    const fileName = pending.fileName;
    const plotName = pending.project.working.draft.plotName.trim() || 'Untitled plot';
    const outcome = onImported(
      pending.project,
      fileName,
      pending.backupUnavailable ? { acceptNoUndoBackup: true } : undefined,
    );
    if (!outcome.ok) {
      if (outcome.backupUnavailable) {
        setPending({ ...pending, backupUnavailable: true });
        return;
      }
      setPending(null);
      setStatus({ tone: 'error', text: outcome.error ?? 'The project could not be imported.' });
      return;
    }
    setPending(null);
    const renamed = outcome.renamedLayouts ?? [];
    const parts = [`Restored “${plotName}” from ${fileName}.`];
    if (outcome.backupSkipped) {
      parts.push('No local Undo copy was saved because browser storage is full or blocked.');
    }
    if (renamed.length > 0) {
      parts.push(
        `Kept both copies of ${renamed.length} conflicting saved ${renamed.length === 1 ? 'layout' : 'layouts'} — imported ${renamed.map((item) => `“${item.importedName}”`).join(', ')}.`,
      );
    }
    if (outcome.warning) {
      parts.push(
        `${outcome.backupSkipped ? 'Saving the combined saved layouts also failed.' : 'Saving the combined saved layouts failed.'} ${outcome.warning}`,
      );
      setStatus({ tone: 'error', text: parts.join(' ') });
      return;
    }
    setStatus({ tone: outcome.backupSkipped ? 'error' : 'ok', text: parts.join(' ') });
  };

  const handleExportBeforeImport = () => {
    handleExport();
    setPending((current) => (current ? { ...current, exportedCurrent: true } : current));
  };

  const handleUndoImport = () => {
    const outcome = onUndoImport();
    if (!outcome.ok) {
      setStatus({ tone: 'error', text: outcome.error ?? 'The previous plot could not be restored.' });
      return;
    }
    setStatus({
      tone: 'ok',
      text: `Restored “${outcome.restoredPlotName ?? 'previous plot'}”. Saved layouts added by the import stay in your saved list.`,
    });
  };

  const undoExpiry = undoImport ? formatUndoExpiry(undoImport) : '';
  const undoPlotName = undoImport ? undoImport.working.draft.plotName.trim() || 'Untitled plot' : '';
  const backupUnavailable = Boolean(pending?.backupUnavailable);

  return (
    <section
      className={`backup-card ${compact ? 'backup-card--compact' : ''}`.trim()}
      aria-label="Back up or move this project"
    >
      <div className="backup-copy">
        <h3>Back up or move this project</h3>
        <p>
          Save a project file with this plot and your saved layouts. Keep it somewhere safe, or import it on
          another device. Everything stays on your device — the file is only created when you ask.
        </p>
      </div>
      <div className="backup-actions">
        <button type="button" className="btn small primary" onClick={handleExport} data-testid="export-project">
          Export project file
        </button>
        <button
          type="button"
          className="btn small ghost"
          onClick={() => inputRef.current?.click()}
          data-testid="import-project-button"
        >
          Import project file
        </button>
        <input
          ref={inputRef}
          type="file"
          hidden
          aria-label="Choose a project file to import"
          tabIndex={-1}
          accept=".json,application/json"
          onChange={(event) => void handleFileChosen(event)}
          data-testid="import-project-input"
        />
      </div>
      {status && (
        <p className={`backup-status ${status.tone === 'ok' ? 'is-ok' : 'is-error'}`.trim()} role="status">
          {status.text}
        </p>
      )}

      {undoImport && (
        <div className="import-undo" data-testid="import-undo">
          <div className="import-undo-copy">
            <strong>Undo your latest import</strong>
            <p>
              “{undoPlotName}” was open just before your latest import. Undo import restores that plot for{' '}
              {IMPORT_UNDO_RETENTION_HOURS} hours{undoExpiry ? `, until ${undoExpiry}` : ''}. A newer import replaces this
              copy; saved layouts stay as they are.
            </p>
          </div>
          <button
            type="button"
            className="btn small ghost"
            onClick={handleUndoImport}
            aria-label={`Undo latest import — restore “${undoPlotName}”`}
            data-testid="undo-import"
          >
            Undo import
          </button>
        </div>
      )}

      {pending && (
        <ModalShell
          onClose={() => setPending(null)}
          labelledBy={titleId}
          className="project-confirm"
          testId="project-import-confirm"
        >
          <header className="modal-head">
            <div>
              <p className="eyebrow">{backupUnavailable ? 'Storage full' : 'Import backup'}</p>
              <h2 id={titleId}>
                {backupUnavailable ? 'Import without an Undo copy?' : 'Replace the current plot?'}
              </h2>
            </div>
            <button type="button" className="icon-btn" onClick={() => setPending(null)} aria-label="Cancel import">
              ×
            </button>
          </header>
          <div className="project-confirm-body">
            <p>
              <strong>{pending.fileName}</strong> contains “{pending.project.working.draft.plotName.trim() || 'Untitled plot'}”
              with {pending.project.working.items.length}{' '}
              {pending.project.working.items.length === 1 ? 'item' : 'items'} and{' '}
              {pending.project.layouts.length} saved {pending.project.layouts.length === 1 ? 'layout' : 'layouts'}.
            </p>
            {backupUnavailable ? (
              <>
                <p className="project-confirm-alert" role="alert" data-testid="import-backup-unavailable">
                  {IMPORT_BACKUP_FAILURE_MESSAGE}
                </p>
                <p>
                  Continuing replaces the plot open now. There will be no Undo import for this change. Export a
                  project file first if you might want the current plot back, or import without an Undo copy.
                </p>
                {pending.exportedCurrent && (
                  <p className="project-confirm-exported" role="status" data-testid="import-export-done">
                    Project file downloaded for the plot open now. You can import without an Undo copy, or cancel.
                  </p>
                )}
              </>
            ) : (
              <p>
                Importing replaces the plot open on this device now. The current plot is backed up first so you can
                undo the import for {IMPORT_UNDO_RETENTION_HOURS} hours. If browser storage is too full to save that copy,
                DreamLand asks before importing without it. Saved layouts already on this device are kept, and layouts
                from the backup are added. If an imported layout has the same ID as a different saved layout, both are
                kept and the imported copy gets a new name.
              </p>
            )}
          </div>
          <div className="project-confirm-actions">
            {backupUnavailable ? (
              <>
                <button
                  type="button"
                  className="btn ghost"
                  onClick={() => setPending(null)}
                  data-testid="cancel-import-no-undo"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  className="btn ghost"
                  onClick={handleExportBeforeImport}
                  data-testid="export-before-import"
                >
                  Export project file first
                </button>
                <button
                  type="button"
                  className="btn primary"
                  onClick={confirmImport}
                  data-testid="confirm-import-no-undo"
                >
                  Import without Undo copy
                </button>
              </>
            ) : (
              <>
                <button type="button" className="btn ghost" onClick={() => setPending(null)} data-testid="cancel-import">
                  Cancel
                </button>
                <button type="button" className="btn primary" onClick={confirmImport} data-testid="confirm-import">
                  Replace current plot and import
                </button>
              </>
            )}
          </div>
        </ModalShell>
      )}
    </section>
  );
}
