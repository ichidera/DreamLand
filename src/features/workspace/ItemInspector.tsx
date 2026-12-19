import { useEffect, useState } from 'react';
import {
  formatEditable,
  fromMetres,
  lengthUnitLabel,
  parseNumberInput,
  toMetres,
  type LengthUnit,
} from '../../domain/units/units';
import {
  ITEM_META,
  MIN_ITEM_SIZE_M,
  type VisionItem,
  type VisionItemPatch,
} from '../../domain/vision/types';
import { KindIcon } from '../../ui/KindIcon';

interface NumberFieldProps {
  label?: string;
  ariaLabel?: string;
  value: number;
  onChange: (value: number) => void;
  suffix?: string;
  min?: number;
  max?: number;
  compact?: boolean;
  testId?: string;
}

function NumberField({
  label,
  ariaLabel,
  value,
  onChange,
  suffix,
  min,
  max,
  compact = false,
  testId,
}: NumberFieldProps) {
  const [text, setText] = useState(() => formatEditable(value));

  useEffect(() => {
    setText(formatEditable(value));
  }, [value]);

  const handleChange = (raw: string) => {
    setText(raw);
    const parsed = parseNumberInput(raw);
    if (parsed === null) return;
    let next = parsed;
    if (min !== undefined && next < min) next = min;
    if (max !== undefined && next > max) next = max;
    onChange(next);
  };

  return (
    <label className={`field ${compact ? 'field--compact' : ''}`.trim()}>
      {label && <span>{label}</span>}
      <div className="input-suffix">
        <input
          className="input mono num"
          value={text}
          inputMode="decimal"
          aria-label={ariaLabel ?? label}
          onChange={(event) => handleChange(event.target.value)}
          onBlur={() => setText(formatEditable(value))}
          data-testid={testId}
          autoComplete="off"
        />
        {suffix && <span className="input-unit">{suffix}</span>}
      </div>
    </label>
  );
}

interface ItemInspectorProps {
  item: VisionItem;
  unit: LengthUnit;
  onUpdate: (patch: VisionItemPatch) => void;
  onDuplicate: () => void;
  onRemove: () => void;
}

export function ItemInspector({ item, unit, onUpdate, onDuplicate, onRemove }: ItemInspectorProps) {
  const meta = ITEM_META[item.kind];
  const unitLabel = lengthUnitLabel(unit);
  const minDisplay = fromMetres(MIN_ITEM_SIZE_M, unit);

  return (
    <section className="panel-section inspector" aria-label={`${item.label} settings`} data-testid="inspector">
      <div className="inspector-head">
        <span className="kind-badge" style={{ background: meta.soft, color: meta.color }}>
          <KindIcon kind={item.kind} />
        </span>
        <div>
          <h3>Selected item</h3>
          <p className="panel-sub">
            {meta.name} · {item.shape === 'rect' ? 'rectangle' : 'canopy circle'}
          </p>
        </div>
      </div>

      <label className="field">
        <span>Label</span>
        <input
          className="input"
          value={item.label}
          onChange={(event) => onUpdate({ label: event.target.value })}
          data-testid="inspector-label"
          autoComplete="off"
        />
      </label>

      {item.shape === 'rect' ? (
        <>
          <div className="field-row">
            <NumberField
              label="Width"
              value={fromMetres(item.widthM, unit)}
              suffix={unitLabel}
              min={minDisplay}
              onChange={(value) => onUpdate({ widthM: toMetres(value, unit) })}
              testId="inspector-width"
            />
            <NumberField
              label="Depth"
              value={fromMetres(item.depthM, unit)}
              suffix={unitLabel}
              min={minDisplay}
              onChange={(value) => onUpdate({ depthM: toMetres(value, unit) })}
              testId="inspector-depth"
            />
          </div>
          <div className="field">
            <div className="field-label-row">
              <span>Rotation</span>
              <span className="mono">{Math.round(item.rotationDeg)}°</span>
            </div>
            <div className="rotation-row">
              <input
                type="range"
                min={-180}
                max={180}
                step={1}
                value={Math.max(-180, Math.min(180, item.rotationDeg))}
                onChange={(event) => onUpdate({ rotationDeg: Number(event.target.value) })}
                aria-label="Rotation in degrees"
                data-testid="inspector-rotation-slider"
              />
              <NumberField
                ariaLabel="Rotation in degrees"
                value={item.rotationDeg}
                suffix="°"
                onChange={(value) => onUpdate({ rotationDeg: value })}
                compact
                testId="inspector-rotation"
              />
            </div>
          </div>
        </>
      ) : (
        <NumberField
          label="Canopy diameter"
          value={fromMetres(item.diameterM, unit)}
          suffix={unitLabel}
          min={minDisplay}
          onChange={(value) => onUpdate({ diameterM: toMetres(value, unit) })}
          testId="inspector-diameter"
        />
      )}

      <div className="field-row">
        <NumberField
          label="East of A"
          value={fromMetres(item.x, unit)}
          suffix={unitLabel}
          onChange={(value) => onUpdate({ x: toMetres(value, unit) })}
          testId="inspector-x"
        />
        <NumberField
          label="North of A"
          value={fromMetres(item.y, unit)}
          suffix={unitLabel}
          onChange={(value) => onUpdate({ y: toMetres(value, unit) })}
          testId="inspector-y"
        />
      </div>

      <div className="inspector-actions">
        <button type="button" className="btn ghost small" onClick={onDuplicate}>
          Duplicate
        </button>
        <button type="button" className="btn ghost small danger" onClick={onRemove} data-testid="inspector-remove">
          Remove
        </button>
      </div>
    </section>
  );
}
