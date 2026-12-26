import { formatEditable, fromMetres, type LengthUnit } from '../../domain/units/units';
import type { BuildingPresetId } from '../../domain/vision/building-presets';
import { QUICK_ADD_PRESETS, type QuickAddId } from '../../domain/vision/starter-layouts';
import {
  defaultCircleDiameterM,
  defaultFenceLengthM,
  defaultRectSize,
  ITEM_KINDS,
  ITEM_META,
  type ItemKind,
} from '../../domain/vision/types';
import { KindIcon } from '../../ui/KindIcon';
import { BuildingPresetPicker } from './building/BuildingPresetPicker';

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

export function ItemPalette({
  unit,
  onAdd,
  onQuickAdd,
  onAddBuildingPreset,
}: {
  unit: LengthUnit;
  onAdd: (kind: ItemKind) => void;
  onQuickAdd: (id: QuickAddId) => void;
  onAddBuildingPreset: (id: BuildingPresetId) => void;
}) {
  return (
    <section className="panel-section">
      <h3>Add things to your land</h3>
      <p className="panel-sub">
        Tap to add, then drag into place. Fences show length only, not land area.
      </p>

      <h4 className="palette-subhead">Quick add a group</h4>
      <div className="quick-add-grid">
        {QUICK_ADD_PRESETS.map((preset) => (
          <button
            key={preset.id}
            type="button"
            className="quick-add-button"
            onClick={() => onQuickAdd(preset.id)}
            data-testid={`quick-add-${preset.id}`}
            title={preset.description}
          >
            <strong>{preset.label}</strong>
            <small>{preset.description}</small>
          </button>
        ))}
      </div>

      <h4 className="palette-subhead">House presets</h4>
      <BuildingPresetPicker
        unit={unit}
        onSelect={onAddBuildingPreset}
        testIdPrefix="palette-preset"
        intent="add"
      />

      <h4 className="palette-subhead">One item at a time</h4>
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
