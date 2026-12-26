import { useState, type FormEvent } from 'react';
import { STORAGE_WRITE_FAILURE_MESSAGE } from '../../ui/storageMessages';
import type { SavedLayout } from './layout-storage';

function formatSavedAt(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '';
  return date.toLocaleString(undefined, {
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

function LayoutRow({
  layout,
  onOpen,
  onCompare,
  onDelete,
}: {
  layout: SavedLayout;
  onOpen: (layout: SavedLayout) => void;
  onCompare?: (layout: SavedLayout) => void;
  onDelete: (id: string) => void;
}) {
  return (
    <li className="layout-row">
      <div className="layout-info">
        <strong>{layout.name}</strong>
        <small>
          {formatSavedAt(layout.savedAt)} · {layout.items.length} {layout.items.length === 1 ? 'item' : 'items'}
        </small>
      </div>
      <div className="layout-actions">
        <button type="button" className="btn small ghost" onClick={() => onOpen(layout)}>
          Open
        </button>
        {onCompare && (
          <button
            type="button"
            className="btn small ghost"
            onClick={() => onCompare(layout)}
            aria-label={`Compare ${layout.name} with current layout`}
          >
            Compare
          </button>
        )}
        <button
          type="button"
          className="btn small ghost danger"
          onClick={() => onDelete(layout.id)}
          aria-label={`Delete ${layout.name}`}
        >
          Delete
        </button>
      </div>
    </li>
  );
}

export function SavedLayoutsSection({
  layouts,
  onOpen,
  onCompare,
  onDelete,
}: {
  layouts: SavedLayout[];
  onOpen: (layout: SavedLayout) => void;
  onCompare?: (layout: SavedLayout) => void;
  onDelete: (id: string) => void;
}) {
  return (
    <section className="card saved-card" aria-label="Saved layouts">
      <header className="saved-head">
        <div>
          <p className="eyebrow">On this device</p>
          <h2>Saved layouts</h2>
        </div>
        <span className="pill">
          {layouts.length} {layouts.length === 1 ? 'layout' : 'layouts'}
        </span>
      </header>
      <ul className="layout-list">
        {layouts.map((layout) => (
          <LayoutRow
            key={layout.id}
            layout={layout}
            onOpen={onOpen}
            onCompare={onCompare}
            onDelete={onDelete}
          />
        ))}
      </ul>
    </section>
  );
}

interface SavedLayoutsPanelProps {
  layouts: SavedLayout[];
  onSave: (name: string) => boolean;
  onOpen: (layout: SavedLayout) => void;
  onCompare?: (layout: SavedLayout) => void;
  onDelete: (id: string) => void;
}

function uniqueLayoutName(layouts: SavedLayout[], preferred: string): string {
  const used = new Set(layouts.map((layout) => layout.name.trim().toLowerCase()));
  if (!used.has(preferred.toLowerCase())) return preferred;
  let suffix = 2;
  while (used.has(`${preferred} (${suffix})`.toLowerCase())) suffix += 1;
  return `${preferred} (${suffix})`;
}

export function SavedLayoutsPanel({
  layouts,
  onSave,
  onOpen,
  onCompare,
  onDelete,
}: SavedLayoutsPanelProps) {
  const [name, setName] = useState(`Option ${layouts.length + 1}`);
  const [status, setStatus] = useState<{ tone: 'ok' | 'error'; text: string } | null>(null);

  const saveAs = (nameToSave: string) => {
    const saved = onSave(nameToSave);
    if (saved) {
      setStatus({ tone: 'ok', text: `Saved “${nameToSave}” on this device.` });
      return true;
    }
    setStatus({ tone: 'error', text: STORAGE_WRITE_FAILURE_MESSAGE });
    return false;
  };

  const submit = (event: FormEvent) => {
    event.preventDefault();
    const cleanName = name.trim() || 'Untitled layout';
    if (saveAs(cleanName)) setName(`Option ${layouts.length + 2}`);
  };

  const copyAsOptionB = () => {
    const optionBName = uniqueLayoutName(layouts, 'Option B');
    if (saveAs(optionBName)) setName(optionBName);
  };

  return (
    <section className="panel-section saved-panel">
      <h3>Saved layouts</h3>
      <p className="panel-sub">Keep options side by side and come back to them later.</p>
      <form className="save-form" onSubmit={submit}>
        <input
          className="input"
          value={name}
          onChange={(event) => setName(event.target.value)}
          aria-label="Layout name"
          placeholder="Option name"
          data-testid="layout-name"
          autoComplete="off"
        />
        <button type="submit" className="btn primary small" data-testid="save-layout">
          Save
        </button>
      </form>
      <button
        type="button"
        className="btn ghost small option-b-button"
        onClick={copyAsOptionB}
        data-testid="save-option-b"
        title="Save a copy of what is on the canvas now so you can change it and compare"
      >
        Copy current as Option B
      </button>
      <p className="panel-note">Tip: save Option B, change the canvas, then press Compare on Option B to see the difference.</p>
      {status && (
        <p className={`save-status ${status.tone === 'ok' ? 'is-ok' : 'is-error'}`} role="status">
          {status.text}
        </p>
      )}
      {layouts.length > 0 && (
        <ul className="layout-list layout-list--compact">
          {layouts.map((layout) => (
            <LayoutRow
              key={layout.id}
              layout={layout}
              onOpen={onOpen}
              onCompare={onCompare}
              onDelete={onDelete}
            />
          ))}
        </ul>
      )}
    </section>
  );
}
