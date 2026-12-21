import type { VisionItem } from '../../domain/vision/types';

interface MultiSelectionPanelProps {
  items: VisionItem[];
  onDuplicate: () => void;
  onSetLocked: (locked: boolean) => void;
  onRemove: () => void;
  onClear: () => void;
}

export function MultiSelectionPanel({
  items,
  onDuplicate,
  onSetLocked,
  onRemove,
  onClear,
}: MultiSelectionPanelProps) {
  const lockedCount = items.filter((item) => item.locked).length;
  const unlockedCount = items.length - lockedCount;

  return (
    <section className="panel-section inspector multi-inspector" aria-label="Selected items" data-testid="multi-inspector">
      <div className="inspector-head">
        <div>
          <h3>{items.length} items selected</h3>
          <p className="panel-sub">Drag any selected item to move them together.</p>
        </div>
      </div>
      <ul className="multi-list">
        {items.map((item) => (
          <li key={item.id}>
            <span>{item.label}</span>
            {item.locked && <span className="chip neutral">Locked</span>}
          </li>
        ))}
      </ul>
      <div className="inspector-actions inspector-actions--wrap">
        <button type="button" className="btn ghost small" onClick={onDuplicate} data-testid="multi-duplicate">
          Duplicate all
        </button>
        {unlockedCount > 0 && (
          <button type="button" className="btn ghost small" onClick={() => onSetLocked(true)} data-testid="multi-lock">
            Lock all
          </button>
        )}
        {lockedCount > 0 && (
          <button
            type="button"
            className="btn ghost small"
            onClick={() => onSetLocked(false)}
            data-testid="multi-unlock"
          >
            Unlock all
          </button>
        )}
        <button type="button" className="btn ghost small danger" onClick={onRemove} data-testid="multi-remove">
          Remove all
        </button>
        <button type="button" className="btn ghost small" onClick={onClear} data-testid="multi-clear">
          Clear selection
        </button>
      </div>
      <p className="inspector-note">Tip: use the Select many button above the canvas to tap several items on a phone.</p>
    </section>
  );
}
