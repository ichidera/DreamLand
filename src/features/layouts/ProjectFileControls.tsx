import { useId, useRef, useState, type ChangeEvent } from 'react';
import { downloadBlob, slugify } from '../../ui/download';
import { ModalShell } from '../../ui/ModalShell';
import type { SavedLayout, WorkingState } from './layout-storage';
import {
  MAX_PROJECT_FILE_BYTES,
  parseProjectFile,
  serializeProjectFile,
  type ProjectFile,
} from './project-file';

interface ProjectFileControlsProps {
  working: WorkingState;
  layouts: SavedLayout[];
  onImported: (project: ProjectFile, fileName: string) => void;
  compact?: boolean;
}

interface PendingImport {
  project: ProjectFile;
  fileName: string;
}

type Status = { tone: 'ok' | 'error'; text: string };

export function ProjectFileControls({
  working,
  layouts,
  onImported,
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
    onImported(pending.project, fileName);
    setPending(null);
    setStatus({
      tone: 'ok',
      text: `Restored “${pending.project.working.draft.plotName.trim() || 'Untitled plot'}” from ${fileName}.`,
    });
  };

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
          className="sr-only"
          tabIndex={-1}
          aria-hidden="true"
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

      {pending && (
        <ModalShell
          onClose={() => setPending(null)}
          labelledBy={titleId}
          className="project-confirm"
          testId="project-import-confirm"
        >
          <header className="modal-head">
            <div>
              <p className="eyebrow">Import backup</p>
              <h2 id={titleId}>Replace the current plot?</h2>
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
            <p>
              Importing replaces the plot open on this device now. Saved layouts already on this device are kept, and
              layouts from the backup are added to them.
            </p>
          </div>
          <div className="project-confirm-actions">
            <button type="button" className="btn ghost" onClick={() => setPending(null)} data-testid="cancel-import">
              Cancel
            </button>
            <button type="button" className="btn primary" onClick={confirmImport} data-testid="confirm-import">
              Replace current plot and import
            </button>
          </div>
        </ModalShell>
      )}
    </section>
  );
}
