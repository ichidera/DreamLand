import type { ReadingCandidate } from '../../domain/survey/import/candidates';
import { cornerLabel } from '../../domain/survey/labels';
import type { LengthUnit } from '../../domain/units/units';
import { SegmentedControl } from '../../ui/SegmentedControl';
import {
  isCompatible,
  kindLabel,
  sameTarget,
  targetExpectsLabel,
  targetKey,
  type AssignTarget,
  type SideRow,
} from './assignment';

const UNIT_OPTIONS: ReadonlyArray<{ value: LengthUnit; label: string }> = [
  { value: 'm', label: 'Metres' },
  { value: 'ft', label: 'Feet' },
];

interface ImportTargetsProps {
  rows: SideRow[];
  assignmentByTarget: Map<string, ReadingCandidate>;
  selectedCandidate: ReadingCandidate | null;
  selectedError: string | null;
  armedTarget: AssignTarget | null;
  notice: string | null;
  unit: LengthUnit;
  unitTouched: boolean;
  plotName: string;
  onPlotNameChange: (name: string) => void;
  onTargetClick: (target: AssignTarget) => void;
  onClearTarget: (target: AssignTarget) => void;
  onCandidateTextChange: (text: string) => void;
  onClearSelection: () => void;
  onAddRow: () => void;
  onRemoveRow: (rowId: string) => void;
  onUnitChange: (unit: LengthUnit) => void;
}

function defaultHint(
  selectedCandidate: ReadingCandidate | null,
  armedTarget: AssignTarget | null,
  assignmentCount: number,
): string {
  if (selectedCandidate) {
    const kind = selectedCandidate.kind === 'bearing' ? 'bearing column' : 'distance or stated area';
    return `Tap the ${kind} where “${selectedCandidate.text}” belongs.`;
  }
  if (armedTarget) {
    return `Now draw a box around ${targetExpectsLabel(armedTarget)} on the photo (or tap it) to fill this field.`;
  }
  if (assignmentCount === 0) {
    return 'Draw a box around one number or bearing on the photo, then tap its field here — or pick a field first.';
  }
  return 'Keep assigning, or check any value by tapping it again. The form below stays editable after you continue.';
}

export function ImportTargets({
  rows,
  assignmentByTarget,
  selectedCandidate,
  selectedError,
  armedTarget,
  notice,
  unit,
  unitTouched,
  plotName,
  onPlotNameChange,
  onTargetClick,
  onClearTarget,
  onCandidateTextChange,
  onClearSelection,
  onAddRow,
  onRemoveRow,
  onUnitChange,
}: ImportTargetsProps) {
  const assignmentCount = assignmentByTarget.size;
  const hint = notice ?? defaultHint(selectedCandidate, armedTarget, assignmentCount);

  const renderTarget = (target: AssignTarget, placeholder: string, testId: string, label: string) => {
    const assigned = assignmentByTarget.get(targetKey(target));
    const isArmed = sameTarget(armedTarget, target);
    const compatible = selectedCandidate ? isCompatible(selectedCandidate, target) : null;
    const holding = Boolean(selectedCandidate && assigned && assigned.id === selectedCandidate.id);
    const classes = [
      'assign-target',
      assigned ? 'is-assigned' : '',
      isArmed ? 'is-armed' : '',
      compatible === true ? 'can-take' : '',
      compatible === false ? 'cannot-take' : '',
      holding ? 'is-holding' : '',
    ]
      .filter(Boolean)
      .join(' ');
    const ariaState = assigned ? `set to ${assigned.text}` : 'empty';
    const ariaNext = isArmed
      ? 'Waiting for a reading from the photo.'
      : selectedCandidate
        ? compatible
          ? 'Tap to use the selected reading.'
          : 'This selected reading does not fit here.'
        : 'Tap to set.';
    return (
      <span className="assign-target-wrap">
        <button
          type="button"
          className={classes}
          onClick={() => onTargetClick(target)}
          aria-label={`${label}: ${ariaState}. ${ariaNext}`}
          data-testid={testId}
        >
          {assigned ? (
            <>
              <span className="assign-target-value mono">{assigned.text}</span>
              <span className="assign-target-kind">{kindLabel(assigned.kind)}</span>
            </>
          ) : (
            <span className="assign-target-empty">{isArmed ? 'Tap a reading…' : placeholder}</span>
          )}
        </button>
        {assigned && (
          <button
            type="button"
            className="assign-clear"
            onClick={(event) => {
              event.stopPropagation();
              onClearTarget(target);
            }}
            aria-label={`Clear ${label}`}
            title={`Clear ${label}`}
            data-testid={`${testId}-clear`}
          >
            ×
          </button>
        )}
      </span>
    );
  };

  return (
    <div className="import-assign">
      <div className="assign-head">
        <h3 id="import-assign-title">Tap to assign</h3>
        <p>You decide what each number is. Nothing is placed automatically.</p>
      </div>

      <p className={`assign-hint ${notice ? 'is-warning' : ''} ${selectedCandidate || armedTarget ? 'is-active' : ''}`.trim()} role="status" aria-live="polite">
        {hint}
      </p>

      {selectedCandidate && (
        <div className="candidate-editor" data-testid="candidate-editor">
          <div className="candidate-editor-head">
            <span className={`kind-tag kind-${selectedCandidate.kind}`}>{kindLabel(selectedCandidate.kind)}</span>
            <span className={`candidate-conf ${selectedCandidate.confidence < 55 ? 'is-low' : ''}`.trim()}>
              Read at {Math.round(selectedCandidate.confidence)}% confidence
              {selectedCandidate.confidence < 55 ? ' · low' : ''}
            </span>
            <button
              type="button"
              className="assign-clear candidate-editor-close"
              onClick={onClearSelection}
              aria-label="Stop editing this reading"
              title="Stop editing"
            >
              ×
            </button>
          </div>
          <label className="field">
            <span>Check or correct the value</span>
            <input
              className={`input mono ${selectedError ? 'has-error' : ''}`.trim()}
              value={selectedCandidate.text}
              onChange={(event) => onCandidateTextChange(event.target.value)}
              aria-invalid={Boolean(selectedError)}
              aria-describedby={selectedError ? 'candidate-value-error' : undefined}
              data-testid="candidate-value-input"
              autoComplete="off"
              spellCheck={false}
            />
          </label>
          {selectedError ? (
            <p className="field-error" id="candidate-value-error">
              {selectedError}
            </p>
          ) : (
            <p className="candidate-editor-note">
              {selectedCandidate.kind === 'bearing'
                ? `Selected box read “${selectedCandidate.rawText}”. Bearings only go in a bearing column.`
                : `Selected box read “${selectedCandidate.rawText}”. Numbers can fill a distance or the stated area.`}
            </p>
          )}
        </div>
      )}

      <div className="assign-table-wrap">
        <table className="assign-table">
          <thead>
            <tr>
              <th scope="col">Side</th>
              <th scope="col">
                Distance <small>({unit === 'ft' ? 'ft' : 'm'})</small>
              </th>
              <th scope="col">Bearing</th>
              <th scope="col">
                <span className="sr-only">Remove side</span>
              </th>
            </tr>
          </thead>
          <tbody>
            {rows.map((row, index) => {
              const from = cornerLabel(index);
              const to = rows.length > 1 ? cornerLabel((index + 1) % rows.length) : '';
              const label = `${from}${to}`;
              return (
                <tr key={row.id}>
                  <td>
                    <span className="corner-chip corner-chip--single">{label}</span>
                  </td>
                  <td>
                    {renderTarget(
                      { kind: 'side', rowId: row.id, field: 'distance' },
                      'Add distance',
                      `target-distance-${index}`,
                      `Side ${label} distance`,
                    )}
                  </td>
                  <td>
                    {renderTarget(
                      { kind: 'side', rowId: row.id, field: 'bearing' },
                      'Add bearing',
                      `target-bearing-${index}`,
                      `Side ${label} bearing`,
                    )}
                  </td>
                  <td className="cell-remove">
                    <button
                      type="button"
                      className="icon-btn"
                      onClick={() => onRemoveRow(row.id)}
                      disabled={rows.length <= 1}
                      aria-label={`Remove side ${label}`}
                      title={`Remove side ${label}`}
                      data-testid={`remove-side-${index}`}
                    >
                      ×
                    </button>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
        <div className="assign-table-foot">
          <button type="button" className="btn ghost small" onClick={onAddRow} data-testid="add-side">
            + Add a side
          </button>
          <span className="assign-table-count">
            {assignmentCount === 0
              ? 'No values assigned yet'
              : `${assignmentCount} value${assignmentCount === 1 ? '' : 's'} assigned`}
          </span>
        </div>
      </div>

      <div className="assign-extras">
        <div className="assign-area">
          <span className="control-label">Stated area on the plan</span>
          {renderTarget({ kind: 'area' }, 'Add stated area', 'target-area', 'Stated area')}
          <small>We check our computed area against this number.</small>
        </div>
        <div className="assign-unit">
          <span className="control-label">Units on the plan</span>
          <SegmentedControl
            options={UNIT_OPTIONS}
            value={unit}
            onChange={onUnitChange}
            ariaLabel="Units printed on the plan"
          />
          <small>
            {unitTouched
              ? 'Set from the plan’s unit labels — change it if that is wrong.'
              : 'Not obvious from the photo — pick the unit printed on the plan.'}
          </small>
        </div>
      </div>

      <label className="field import-plot-name">
        <span>Plot name</span>
        <input
          className="input"
          value={plotName}
          maxLength={80}
          onChange={(event) => onPlotNameChange(event.target.value)}
          placeholder="Name this plot"
          data-testid="import-plot-name"
          autoComplete="off"
        />
      </label>
    </div>
  );
}
