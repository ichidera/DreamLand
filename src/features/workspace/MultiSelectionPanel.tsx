import type { LengthUnit } from '../../domain/units/units';
import type { BuildingPresetId } from '../../domain/vision/building-presets';
import { resolveBuildingStyle, type BuildingStyle } from '../../domain/vision/building-style';
import type { RectItem, VisionItem } from '../../domain/vision/types';
import { BuildingPresetPicker } from './building/BuildingPresetPicker';
import { BuildingStyleControls } from './building/BuildingStyleControls';

interface MultiSelectionPanelProps {
  items: VisionItem[];
  unit: LengthUnit;
  onUpdateStyle: (patch: Partial<BuildingStyle>) => void;
  onApplyBuildingPreset: (presetId: BuildingPresetId) => void;
  onDuplicate: () => void;
  onSetLocked: (locked: boolean) => void;
  onRemove: () => void;
  onClear: () => void;
}

export function MultiSelectionPanel({
  items,
  unit,
  onUpdateStyle,
  onApplyBuildingPreset,
  onDuplicate,
  onSetLocked,
  onRemove,
  onClear,
}: MultiSelectionPanelProps) {
  const lockedCount = items.filter((item) => item.locked).length;
  const unlockedCount = items.length - lockedCount;
  const buildings = items.filter(
    (item): item is RectItem => item.shape === 'rect' && item.kind === 'building',
  );
  const unlockedBuildings = buildings.filter((item) => !item.locked);
  const styleSource = unlockedBuildings[0] ?? buildings[0];
  const styleDisabled = unlockedBuildings.length === 0;
  const resolvedStyle = styleSource ? resolveBuildingStyle(styleSource.style) : null;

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
      {styleSource && resolvedStyle && (
        <div className="multi-style-section" data-testid="multi-style-section">
          <div className="panel-divider panel-divider--tight" />
          <h4 className="building-style-title">House style</h4>
          <p className="inspector-note" data-testid="multi-style-note">
            {styleDisabled
              ? 'The selected houses are locked. Unlock them to change roof, colour or preset.'
              : `Shown on the first selected house. Changes apply to ${unlockedBuildings.length} unlocked selected ${
                  unlockedBuildings.length === 1 ? 'house' : 'houses'
                }; locked houses and other items stay unchanged.`}
          </p>
          <BuildingStyleControls
            style={resolvedStyle}
            onChange={onUpdateStyle}
            disabled={styleDisabled}
            testIdPrefix="multi"
          />
          <h4 className="building-style-title building-style-title--presets">Size presets</h4>
          <BuildingPresetPicker
            unit={unit}
            onSelect={onApplyBuildingPreset}
            disabled={styleDisabled}
            testIdPrefix="multi-preset"
            intent="apply"
          />
        </div>
      )}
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
