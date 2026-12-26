import {
  MAX_ROOF_PITCH_DEG,
  MIN_ROOF_PITCH_DEG,
  ROOF_SWATCHES,
  ROOF_TYPES,
  WALL_SWATCHES,
  roofStylePatch,
  type BuildingStyle,
  type ResolvedBuildingStyle,
  type RidgeDirection,
  type RoofType,
} from '../../../domain/vision/building-style';
import { RoofGlyph } from './RoofGlyph';

const ROOF_LABELS: Record<RoofType, string> = {
  flat: 'Flat',
  gable: 'Gable',
  hip: 'Hip',
};

const RIDGE_OPTIONS: readonly { id: RidgeDirection; label: string }[] = [
  { id: 'long', label: 'Long side' },
  { id: 'short', label: 'Short side' },
];

interface BuildingStyleControlsProps {
  style: ResolvedBuildingStyle;
  onChange: (patch: Partial<BuildingStyle>) => void;
  disabled?: boolean;
  testIdPrefix: string;
}

export function BuildingStyleControls({
  style,
  onChange,
  disabled = false,
  testIdPrefix,
}: BuildingStyleControlsProps) {
  const wallName = WALL_SWATCHES.find((swatch) => swatch.id === style.wallColor)?.name ?? style.wallColor;
  const roofColorName =
    ROOF_SWATCHES.find((swatch) => swatch.id === style.roofColor)?.name ?? style.roofColor;
  const fieldClass = `field style-field ${disabled ? 'is-disabled' : ''}`.trim();

  return (
    <div className="building-style-controls" data-testid={`${testIdPrefix}-style-controls`}>
      <div className="field-label-row">
        <span className="style-label">Roof shape</span>
        <span className="mono style-value">{ROOF_LABELS[style.roof]}</span>
      </div>
      <div className="roof-buttons" role="group" aria-label="Roof shape">
        {ROOF_TYPES.map((roof) => (
          <button
            key={roof}
            type="button"
            className={`roof-button ${style.roof === roof ? 'is-active' : ''}`.trim()}
            aria-pressed={style.roof === roof}
            onClick={() => onChange(roofStylePatch(roof))}
            disabled={disabled}
            data-testid={`${testIdPrefix}-roof-${roof}`}
          >
            <RoofGlyph roof={roof} size={30} />
            <span>{ROOF_LABELS[roof]}</span>
          </button>
        ))}
      </div>

      {style.roof !== 'flat' && (
        <div className={fieldClass}>
          <div className="field-label-row">
            <span>Roof pitch</span>
            <span className="mono style-value">{style.pitchDeg}°</span>
          </div>
          <input
            type="range"
            min={MIN_ROOF_PITCH_DEG}
            max={MAX_ROOF_PITCH_DEG}
            step={1}
            value={style.pitchDeg}
            onChange={(event) => onChange({ pitchDeg: Number(event.target.value) })}
            aria-label="Roof pitch in degrees"
            data-testid={`${testIdPrefix}-pitch`}
            disabled={disabled}
          />
        </div>
      )}

      {style.roof === 'gable' && (
        <div className={fieldClass}>
          <div className="field-label-row">
            <span>Gable ridge</span>
            <span className="mono style-value">{style.ridge === 'long' ? 'Long side' : 'Short side'}</span>
          </div>
          <div className="segmented style-segmented" role="group" aria-label="Gable ridge direction">
            {RIDGE_OPTIONS.map((option) => (
              <button
                key={option.id}
                type="button"
                className={`segmented-option ${style.ridge === option.id ? 'is-active' : ''}`.trim()}
                aria-pressed={style.ridge === option.id}
                onClick={() => onChange({ ridge: option.id })}
                disabled={disabled}
                data-testid={`${testIdPrefix}-ridge-${option.id}`}
              >
                {option.label}
              </button>
            ))}
          </div>
        </div>
      )}

      <div className="swatch-group" role="group" aria-label="Wall colour">
        <div className="field-label-row">
          <span className="style-label">Walls</span>
          <span className="mono style-value">{wallName}</span>
        </div>
        <div className="swatch-grid">
          {WALL_SWATCHES.map((swatch) => (
            <button
              key={swatch.id}
              type="button"
              className={`swatch-button ${style.wallColor === swatch.id ? 'is-active' : ''}`.trim()}
              style={{ backgroundColor: swatch.hex, color: swatch.labelInk }}
              aria-pressed={style.wallColor === swatch.id}
              aria-label={`Wall colour: ${swatch.name}`}
              title={swatch.name}
              onClick={() => onChange({ wallColor: swatch.id })}
              disabled={disabled}
              data-testid={`${testIdPrefix}-wall-${swatch.id}`}
            >
              {swatch.name}
            </button>
          ))}
        </div>
      </div>

      <div className="swatch-group" role="group" aria-label="Roof colour">
        <div className="field-label-row">
          <span className="style-label">Roof colour</span>
          <span className="mono style-value">{roofColorName}</span>
        </div>
        <div className="swatch-grid swatch-grid--roof">
          {ROOF_SWATCHES.map((swatch) => (
            <button
              key={swatch.id}
              type="button"
              className={`swatch-button ${style.roofColor === swatch.id ? 'is-active' : ''}`.trim()}
              style={{ backgroundColor: swatch.hex, color: swatch.labelInk }}
              aria-pressed={style.roofColor === swatch.id}
              aria-label={`Roof colour: ${swatch.name}`}
              title={swatch.name}
              onClick={() => onChange({ roofColor: swatch.id })}
              disabled={disabled}
              data-testid={`${testIdPrefix}-roof-color-${swatch.id}`}
            >
              {swatch.name}
            </button>
          ))}
        </div>
      </div>

      <label className={`toggle style-windows-toggle ${disabled ? 'is-disabled' : ''}`.trim()}>
        <input
          type="checkbox"
          checked={style.windows}
          disabled={disabled}
          onChange={(event) => onChange({ windows: event.target.checked })}
          data-testid={`${testIdPrefix}-windows`}
        />
        <span>Windows and door</span>
      </label>
    </div>
  );
}
