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
  MIN_ITEM_HEIGHT_M,
  MIN_ITEM_SIZE_M,
  defaultHeightM,
  itemHeightM,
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
  disabled?: boolean;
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
  disabled = false,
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
          disabled={disabled}
        />
        {suffix && <span className="input-unit">{suffix}</span>}
      </div>
    </label>
  );
}

function RotationField({
  value,
  onChange,
  disabled = false,
}: {
  value: number;
  onChange: (rotationDeg: number) => void;
  disabled?: boolean;
}) {
  return (
    <div className={`field ${disabled ? 'is-disabled' : ''}`.trim()}>
      <div className="field-label-row">
        <span>Rotation</span>
        <span className="mono">{Math.round(value)}°</span>
      </div>
      <div className="rotation-row">
        <input
          type="range"
          min={-180}
          max={180}
          step={1}
          value={Math.max(-180, Math.min(180, value))}
          onChange={(event) => onChange(Number(event.target.value))}
          aria-label="Rotation in degrees"
          data-testid="inspector-rotation-slider"
          disabled={disabled}
        />
        <NumberField
          ariaLabel="Rotation in degrees"
          value={value}
          suffix="°"
          onChange={(next) => onChange(next)}
          compact
          testId="inspector-rotation"
          disabled={disabled}
        />
      </div>
    </div>
  );
}

interface ItemInspectorProps {
  item: VisionItem;
  unit: LengthUnit;
  onUpdate: (patch: VisionItemPatch) => void;
  onDuplicate: () => void;
  onRemove: () => void;
}

function shapeDescription(item: VisionItem): string {
  if (item.shape === 'line') return 'fence line · length only';
  if (item.shape === 'circle') return item.kind === 'tree' ? 'canopy circle' : 'plant circle';
  return 'rectangle';
}

export function ItemInspector({ item, unit, onUpdate, onDuplicate, onRemove }: ItemInspectorProps) {
  const meta = ITEM_META[item.kind];
  const unitLabel = lengthUnitLabel(unit);
  const minDisplay = fromMetres(MIN_ITEM_SIZE_M, unit);
  const minHeightDisplay = fromMetres(MIN_ITEM_HEIGHT_M, unit);
  const hasHeight = defaultHeightM(item.kind, unit) !== null;
  const heightLabel =
    item.kind === 'building' ? 'Height' : item.kind === 'tree' ? 'Tree height' : 'Plant height';
  const locked = Boolean(item.locked);

  return (
    <section className="panel-section inspector" aria-label={`${item.label} settings`} data-testid="inspector">
      <div className="inspector-head">
        <span className="kind-badge" style={{ background: meta.soft, color: meta.color }}>
          <KindIcon kind={item.kind} />
        </span>
        <div>
          <h3>Selected item</h3>
          <p className="panel-sub">
            {meta.name} · {shapeDescription(item)}
          </p>
        </div>
      </div>

      <label className="field">
        <span>Name</span>
        <input
          className="input"
          value={item.label}
          onChange={(event) => onUpdate({ label: event.target.value })}
          data-testid="inspector-label"
          autoComplete="off"
          aria-label="Item name"
        />
      </label>

      <label className="toggle inspector-lock">
        <input
          type="checkbox"
          checked={locked}
          onChange={(event) => onUpdate({ locked: event.target.checked })}
          data-testid="inspector-lock"
        />
        <span>Lock position and size</span>
      </label>
      {locked && (
        <p className="inspector-note" data-testid="inspector-locked-note">
          This item is locked. You can still rename, duplicate or remove it; unlock to drag or resize it.
        </p>
      )}

      {item.shape === 'rect' && (
        <>
          <div className="field-row">
            <NumberField
              label="Width"
              value={fromMetres(item.widthM, unit)}
              suffix={unitLabel}
              min={minDisplay}
              onChange={(value) => onUpdate({ widthM: toMetres(value, unit) })}
              testId="inspector-width"
              disabled={locked}
            />
            <NumberField
              label="Depth"
              value={fromMetres(item.depthM, unit)}
              suffix={unitLabel}
              min={minDisplay}
              onChange={(value) => onUpdate({ depthM: toMetres(value, unit) })}
              testId="inspector-depth"
              disabled={locked}
            />
          </div>
          {hasHeight && (
            <NumberField
              label={heightLabel}
              value={fromMetres(itemHeightM(item, unit), unit)}
              suffix={unitLabel}
              min={minHeightDisplay}
              onChange={(value) => onUpdate({ heightM: toMetres(value, unit) })}
              testId="inspector-height"
              disabled={locked}
            />
          )}
          <RotationField
            value={item.rotationDeg}
            onChange={(rotationDeg) => onUpdate({ rotationDeg })}
            disabled={locked}
          />
        </>
      )}

      {item.shape === 'circle' && (
        <>
          <NumberField
            label={item.kind === 'tree' ? 'Canopy diameter' : 'Plant diameter'}
            value={fromMetres(item.diameterM, unit)}
            suffix={unitLabel}
            min={minDisplay}
            onChange={(value) => onUpdate({ diameterM: toMetres(value, unit) })}
            testId="inspector-diameter"
            disabled={locked}
          />
          {hasHeight && (
            <NumberField
              label={heightLabel}
              value={fromMetres(itemHeightM(item, unit), unit)}
              suffix={unitLabel}
              min={minHeightDisplay}
              onChange={(value) => onUpdate({ heightM: toMetres(value, unit) })}
              testId="inspector-height"
              disabled={locked}
            />
          )}
        </>
      )}

      {item.shape === 'line' && (
        <>
          <NumberField
            label="Fence length"
            value={fromMetres(item.lengthM, unit)}
            suffix={unitLabel}
            min={minDisplay}
            onChange={(value) => onUpdate({ lengthM: toMetres(value, unit) })}
            testId="inspector-length"
            disabled={locked}
          />
          <RotationField
            value={item.rotationDeg}
            onChange={(rotationDeg) => onUpdate({ rotationDeg })}
            disabled={locked}
          />
          <p className="inspector-note">
            Fences report length and distance to the boundary only — they do not count as land used or overlap.
          </p>
        </>
      )}

      {hasHeight && item.shape !== 'line' && (
        <p className="inspector-note">
          Height is only used by the perspective illustration. Fit checks stay flat and to scale.
        </p>
      )}

      <div className="field-row">
        <NumberField
          label="East of A"
          value={fromMetres(item.x, unit)}
          suffix={unitLabel}
          onChange={(value) => onUpdate({ x: toMetres(value, unit) })}
          testId="inspector-x"
          disabled={locked}
        />
        <NumberField
          label="North of A"
          value={fromMetres(item.y, unit)}
          suffix={unitLabel}
          onChange={(value) => onUpdate({ y: toMetres(value, unit) })}
          testId="inspector-y"
          disabled={locked}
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
