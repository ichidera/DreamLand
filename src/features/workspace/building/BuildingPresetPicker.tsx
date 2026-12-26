import type { LengthUnit } from '../../../domain/units/units';
import {
  BUILDING_PRESETS,
  BUILDING_PRESET_NOTE,
  formatPresetFloorArea,
  formatPresetRoof,
  formatPresetSize,
  formatStoreys,
  type BuildingPresetId,
} from '../../../domain/vision/building-presets';
import { RoofGlyph } from './RoofGlyph';

interface BuildingPresetPickerProps {
  unit: LengthUnit;
  onSelect: (id: BuildingPresetId) => void;
  disabled?: boolean;
  testIdPrefix: string;
  intent: 'add' | 'apply';
}

export function BuildingPresetPicker({
  unit,
  onSelect,
  disabled = false,
  testIdPrefix,
  intent,
}: BuildingPresetPickerProps) {
  return (
    <div className="preset-picker" data-testid={`${testIdPrefix}-picker`}>
      <div className="preset-grid">
        {BUILDING_PRESETS.map((preset) => {
          const size = formatPresetSize(preset, unit);
          const floorArea = formatPresetFloorArea(preset, unit);
          const storeys = formatStoreys(preset.storeys);
          const roof = formatPresetRoof(preset);
          return (
            <button
              key={preset.id}
              type="button"
              className="preset-card"
              onClick={() => onSelect(preset.id)}
              disabled={disabled}
              data-testid={`${testIdPrefix}-${preset.id}`}
              aria-label={`${intent === 'add' ? 'Add' : 'Apply'} preset: ${preset.name}, ${size}, ${storeys}, ${roof}`}
              title={`${preset.name} · ${size} · ${storeys} · ${floorArea} per floor · ${roof}. ${BUILDING_PRESET_NOTE}`}
            >
              <RoofGlyph roof={preset.roof} storeys={preset.storeys} size={34} />
              <span className="preset-text">
                <strong>{preset.name}</strong>
                <small>
                  {size} · {floorArea}/floor
                </small>
                <small>
                  {storeys} · {roof}
                </small>
              </span>
            </button>
          );
        })}
      </div>
      <p className="preset-note" data-testid={`${testIdPrefix}-note`}>
        {BUILDING_PRESET_NOTE}
      </p>
    </div>
  );
}
