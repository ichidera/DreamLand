import { formatEditable, fromMetres, type LengthUnit } from '../../domain/units/units';
import {
  defaultCircleDiameterM,
  defaultFenceLengthM,
  defaultRectSize,
  ITEM_KINDS,
  ITEM_META,
  type ItemKind,
} from '../../domain/vision/types';
import { KindIcon } from '../../ui/KindIcon';

function sizeLabel(kind: ItemKind, unit: LengthUnit): string {
  const unitLabel = unit === 'ft' ? 'ft' : 'm';
  if (kind === 'fence') {
    return `${formatEditable(fromMetres(defaultFenceLengthM(unit), unit))} ${unitLabel} long`;
  }
  if (kind === 'tree' || kind === 'plant') {
    return `Ø ${formatEditable(fromMetres(defaultCircleDiameterM(kind, unit), unit))} ${unitLabel}`;
  }
  const { widthM, depthM } = defaultRectSize(kind, unit);
  return `${formatEditable(fromMetres(widthM, unit))} × ${formatEditable(fromMetres(depthM, unit))} ${unitLabel}`;
}

export function ItemPalette({ unit, onAdd }: { unit: LengthUnit; onAdd: (kind: ItemKind) => void }) {
  return (
    <section className="panel-section">
      <h3>Place on your land</h3>
      <p className="panel-sub">Click to add, then drag into position. Fences measure length, not area.</p>
      <div className="palette-grid">
        {ITEM_KINDS.map((kind) => {
          const meta = ITEM_META[kind];
          return (
            <button
              key={kind}
              type="button"
              className="palette-item"
              onClick={() => onAdd(kind)}
              data-testid={`palette-${kind}`}
              title={`Add a ${meta.name.toLowerCase()} — ${meta.hint.toLowerCase()}`}
            >
              <span className="palette-icon" style={{ background: meta.soft, color: meta.color }}>
                <KindIcon kind={kind} />
              </span>
              <span className="palette-text">
                <strong>{meta.name}</strong>
                <small>{sizeLabel(kind, unit)}</small>
              </span>
              <span className="palette-plus" aria-hidden="true">
                +
              </span>
            </button>
          );
        })}
      </div>
    </section>
  );
}
