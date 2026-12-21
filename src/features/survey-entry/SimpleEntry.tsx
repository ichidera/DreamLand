import type { DraftEvaluation, SurveyDraft } from '../../domain/survey/draft';
import { cornerLabel } from '../../domain/survey/labels';
import {
  addDrawCorner,
  clearDrawDraft,
  MAX_DRAW_CORNERS,
  MIN_DRAW_CORNERS,
  removeLastDrawCorner,
  setDrawSideLength,
  setQuadSideLength,
  shapeEstimateNote,
  SIMPLE_SHAPE_OPTIONS,
  type SimpleDraft,
  type SimpleShape,
} from '../../domain/survey/simple-draft';
import {
  areaUnitLabel,
  lengthUnitLabel,
  type LengthUnit,
} from '../../domain/units/units';
import { DrawGrid } from './DrawGrid';

function ShapeGlyph({ shape }: { shape: SimpleShape }) {
  if (shape === 'rectangle') {
    return (
      <svg viewBox="0 0 32 32" width="26" height="26" fill="none" aria-hidden="true" focusable="false">
        <rect x="5" y="8" width="22" height="16" rx="2" stroke="currentColor" strokeWidth="1.8" />
        <path d="M5 12V8h4M27 20v4h-4" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
      </svg>
    );
  }
  if (shape === 'quad') {
    return (
      <svg viewBox="0 0 32 32" width="26" height="26" fill="none" aria-hidden="true" focusable="false">
        <path d="M6 20 L12 7 L26 11 L23 25 Z" stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round" />
        <circle cx="6" cy="20" r="1.8" fill="currentColor" />
        <circle cx="12" cy="7" r="1.8" fill="currentColor" />
        <circle cx="26" cy="11" r="1.8" fill="currentColor" />
        <circle cx="23" cy="25" r="1.8" fill="currentColor" />
      </svg>
    );
  }
  return (
    <svg viewBox="0 0 32 32" width="26" height="26" fill="none" aria-hidden="true" focusable="false">
      <path d="M5 6h22v22H5z" stroke="currentColor" strokeWidth="1.2" strokeOpacity="0.35" />
      <path d="M5 13h22M5 20h22M12 6v22M19 6v22" stroke="currentColor" strokeWidth="1" strokeOpacity="0.25" />
      <path d="M8 23 L13 11 L25 10 L23 22 Z" stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round" />
      <circle cx="8" cy="23" r="1.7" fill="currentColor" />
      <circle cx="13" cy="11" r="1.7" fill="currentColor" />
      <circle cx="25" cy="10" r="1.7" fill="currentColor" />
      <circle cx="23" cy="22" r="1.7" fill="currentColor" />
    </svg>
  );
}

function SimpleField({
  label,
  value,
  onChange,
  suffix,
  testId,
  error,
  ariaLabel,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  suffix: string;
  testId: string;
  error?: string;
  ariaLabel: string;
}) {
  return (
    <label className="field simple-field">
      <span>{label}</span>
      <div className={`input-suffix ${error ? 'has-error' : ''}`.trim()}>
        <input
          className={`input mono num ${error ? 'has-error' : ''}`.trim()}
          value={value}
          onChange={(event) => onChange(event.target.value)}
          placeholder="0"
          inputMode="decimal"
          aria-label={ariaLabel}
          aria-invalid={Boolean(error)}
          data-testid={testId}
          autoComplete="off"
        />
        <span className="input-unit">{suffix}</span>
      </div>
      {error && <p className="field-error">{error}</p>}
    </label>
  );
}

interface SimpleEntryProps {
  draft: SurveyDraft;
  evaluation: DraftEvaluation;
  onChange: (draft: SurveyDraft) => void;
}

export function SimpleEntry({ draft, evaluation, onChange }: SimpleEntryProps) {
  const simple = draft.simple;
  const unit: LengthUnit = draft.unit;
  const unitLabel = lengthUnitLabel(unit);
  const areaLabel = areaUnitLabel(unit);
  const issues = evaluation.simpleIssues;
  const generalIssues = evaluation.issues
    .filter((issue) => issue.field === 'simple')
    .filter((issue) => !issue.fieldKey || !issues[issue.fieldKey])
    .map((issue) => issue.message);

  const update = (patch: Partial<SimpleDraft>) => {
    onChange({ ...draft, mode: 'simple', simple: { ...simple, ...patch } });
  };

  const updateDraw = (draw: SimpleDraft['draw']) => update({ draw });
  const note = shapeEstimateNote(
    simple.shape === 'quad' ? 'quad' : simple.shape === 'draw' ? 'sketch' : 'none',
  );

  return (
    <div className="simple-entry">
      <div className="shape-options" role="group" aria-label="Choose a plot shape">
        {SIMPLE_SHAPE_OPTIONS.map((option) => {
          const active = simple.shape === option.id;
          return (
            <button
              key={option.id}
              type="button"
              className={`shape-option ${active ? 'is-active' : ''}`.trim()}
              aria-pressed={active}
              onClick={() => update({ shape: option.id })}
              data-testid={`shape-${option.id}`}
            >
              <span className="shape-option-icon">
                <ShapeGlyph shape={option.id} />
              </span>
              <span className="shape-option-text">
                <strong>{option.name}</strong>
                <small>{option.hint}</small>
              </span>
            </button>
          );
        })}
      </div>

      {note && (
        <div className="estimate-callout" role="note" data-testid="shape-estimate-editor">
          <span aria-hidden="true">≈</span>
          <p>{note}</p>
        </div>
      )}

      {simple.shape === 'rectangle' && (
        <div className="simple-form">
          <p className="simple-lead">
            Type the two side lengths of your rectangular plot. Right angles are assumed; area and perimeter
            update as you type.
          </p>
          <div className="field-row">
            <SimpleField
              label="Length"
              value={simple.rectWidth}
              onChange={(rectWidth) => update({ rectWidth })}
              suffix={unitLabel}
              testId="rect-width"
              error={issues.rectWidth}
              ariaLabel={`Rectangle length in ${unit === 'ft' ? 'feet' : 'metres'}`}
            />
            <SimpleField
              label="Width"
              value={simple.rectDepth}
              onChange={(rectDepth) => update({ rectDepth })}
              suffix={unitLabel}
              testId="rect-depth"
              error={issues.rectDepth}
              ariaLabel={`Rectangle width in ${unit === 'ft' ? 'feet' : 'metres'}`}
            />
          </div>
          {generalIssues.map((message) => (
            <p className="field-error" key={message}>
              {message}
            </p>
          ))}
        </div>
      )}

      {simple.shape === 'quad' && (
        <div className="simple-form">
          <p className="simple-lead">
            For a plan that lists four sides and the area, with no bearings. Enter the sides in order around
            the plot, then the area written on the plan.
          </p>
          <div className="quad-side-grid">
            {simple.quadSides.map((side, index) => {
              const from = cornerLabel(index);
              const to = cornerLabel((index + 1) % 4);
              return (
                <SimpleField
                  key={index}
                  label={`Side ${from} → ${to}`}
                  value={side}
                  onChange={(value) => update({ quadSides: setQuadSideLength(simple, index, value).quadSides })}
                  suffix={unitLabel}
                  testId={`quad-side-${index}`}
                  error={issues[`quad-side-${index}`]}
                  ariaLabel={`Side ${from} to ${to} length in ${unit === 'ft' ? 'feet' : 'metres'}`}
                />
              );
            })}
          </div>
          <div className="quad-area-row">
            <SimpleField
              label="Area written on the plan"
              value={simple.quadArea}
              onChange={(quadArea) => update({ quadArea })}
              suffix={areaLabel}
              testId="quad-area"
              error={issues.quadArea}
              ariaLabel={`Area written on the plan in ${unit === 'ft' ? 'square feet' : 'square metres'}`}
            />
          </div>
          {generalIssues.map((message) => (
            <p className="field-error" key={message} data-testid="quad-error">
              {message}
            </p>
          ))}
          <p className="field-hint">
            Four sides and an area can describe more than one outline. DreamLand picks the first convex shape
            that matches your numbers, so treat the corners as an estimate.
          </p>
        </div>
      )}

      {simple.shape === 'draw' && (
        <div className="simple-form">
          <p className="simple-lead">
            Click or tap corners on the grid to sketch the general outline, then type the real length of each
            side from your plan. The preview fits the typed lengths to the sketch.
          </p>
          <DrawGrid
            corners={simple.draw.corners}
            onAdd={(corner) => updateDraw(addDrawCorner(simple.draw, corner))}
            onUndo={() => updateDraw(removeLastDrawCorner(simple.draw))}
            onClear={() => updateDraw(clearDrawDraft(simple.draw))}
          />
          {simple.draw.corners.length > 0 && simple.draw.corners.length < MIN_DRAW_CORNERS && (
            <p className="field-hint">
              Add {MIN_DRAW_CORNERS - simple.draw.corners.length} more corner
              {MIN_DRAW_CORNERS - simple.draw.corners.length === 1 ? '' : 's'} to make a plot.
            </p>
          )}
          {simple.draw.corners.length >= MIN_DRAW_CORNERS && (
            <div className="draw-sides" data-testid="draw-sides">
              <span className="control-label">Side lengths</span>
              <div className="draw-side-grid">
                {simple.draw.corners.map((_, index) => {
                  const from = cornerLabel(index);
                  const to = cornerLabel((index + 1) % simple.draw.corners.length);
                  return (
                    <SimpleField
                      key={index}
                      label={`${from} → ${to}`}
                      value={simple.draw.sides[index] ?? ''}
                      onChange={(value) =>
                        updateDraw(setDrawSideLength(simple.draw, index, value))
                      }
                      suffix={unitLabel}
                      testId={`draw-side-${index}`}
                      error={issues[`draw-side-${index}`]}
                      ariaLabel={`Side ${from} to ${to} length in ${unit === 'ft' ? 'feet' : 'metres'}`}
                    />
                  );
                })}
              </div>
            </div>
          )}
          {simple.draw.corners.length >= MAX_DRAW_CORNERS && (
            <p className="field-hint">That is the most corners this sketch grid takes. Undo one to change it.</p>
          )}
          {generalIssues.map((message) => (
            <p className="field-error" key={message} data-testid="draw-error">
              {message}
            </p>
          ))}
        </div>
      )}
    </div>
  );
}
