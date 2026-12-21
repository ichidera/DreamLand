import { STARTER_LAYOUTS, type StarterLayoutId } from '../../domain/vision/starter-layouts';

interface StarterLayoutsPanelProps {
  onApply: (id: StarterLayoutId) => void;
  hasItems: boolean;
}

export function StarterLayoutsPanel({ onApply, hasItems }: StarterLayoutsPanelProps) {
  return (
    <section className="panel-section starter-panel" aria-label="Starter layouts">
      <h3>Start from a layout</h3>
      <p className="panel-sub">
        Pick a ready-made starting point and change anything you like. It replaces the items on the canvas;
        Undo brings your previous layout back.
      </p>
      <div className="starter-list">
        {STARTER_LAYOUTS.map((layout) => (
          <button
            key={layout.id}
            type="button"
            className="starter-button"
            onClick={() => onApply(layout.id)}
            data-testid={`starter-${layout.id}`}
          >
            <span className="starter-text">
              <strong>{layout.name}</strong>
              <small>{layout.description}</small>
              <span className="starter-includes">{layout.includes}</span>
            </span>
            <span className="starter-action" aria-hidden="true">
              {hasItems ? 'Use' : 'Start'}
            </span>
          </button>
        ))}
      </div>
    </section>
  );
}
