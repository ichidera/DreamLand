import { createEdgeRow, type DraftEvaluation, type EdgeDraftRow } from '../../domain/survey/draft';
import { cornerLabel } from '../../domain/survey/labels';
import { lengthUnitLabel, type LengthUnit } from '../../domain/units/units';

interface EdgeEditorProps {
  rows: EdgeDraftRow[];
  rowIssues: DraftEvaluation['rowIssues'];
  unit: LengthUnit;
  onChange: (rows: EdgeDraftRow[]) => void;
}

export function EdgeEditor({ rows, rowIssues, unit, onChange }: EdgeEditorProps) {
  const updateRow = (id: string, patch: Partial<EdgeDraftRow>) => {
    onChange(rows.map((row) => (row.id === id ? { ...row, ...patch } : row)));
  };
  const addRow = () => onChange([...rows, createEdgeRow()]);
  const removeRow = (id: string) => {
    if (rows.length > 3) onChange(rows.filter((row) => row.id !== id));
  };
  const unitLabel = lengthUnitLabel(unit);

  return (
    <div className="table-block">
      <div className="table-wrap">
        <table className="data-table">
          <thead>
            <tr>
              <th scope="col">Side</th>
              <th scope="col">Bearing</th>
              <th scope="col">Distance</th>
              <th scope="col">
                <span className="sr-only">Remove</span>
              </th>
            </tr>
          </thead>
          <tbody>
            {rows.map((row, index) => {
              const fromLabel = cornerLabel(index);
              const toLabel = cornerLabel((index + 1) % rows.length);
              const issues = rowIssues[row.id];
              const touched = row.bearing.trim() !== '' || row.distance.trim() !== '';
              const bearingError = touched ? issues?.bearing : undefined;
              const distanceError = touched ? issues?.distance : undefined;
              return (
                <tr key={row.id}>
                  <td className="cell-side">
                    <span className="corner-chip" title={`Corner ${fromLabel} to corner ${toLabel}`}>
                      {fromLabel} → {toLabel}
                    </span>
                  </td>
                  <td>
                    <input
                      className={`input mono ${bearingError ? 'has-error' : ''}`.trim()}
                      value={row.bearing}
                      onChange={(event) => updateRow(row.id, { bearing: event.target.value })}
                      placeholder={index === 0 ? '89°12\'45"' : ''}
                      aria-label={`Side ${index + 1} bearing`}
                      aria-invalid={Boolean(bearingError)}
                      data-testid={`bearing-${index}`}
                      autoComplete="off"
                      spellCheck={false}
                    />
                    {bearingError && <p className="field-error">{bearingError}</p>}
                  </td>
                  <td>
                    <div className={`input-suffix ${distanceError ? 'has-error' : ''}`.trim()}>
                      <input
                        className="input mono num"
                        value={row.distance}
                        onChange={(event) => updateRow(row.id, { distance: event.target.value })}
                        placeholder={index === 0 ? '50.00' : ''}
                        inputMode="decimal"
                        aria-label={`Side ${index + 1} distance in ${unit === 'ft' ? 'feet' : 'metres'}`}
                        aria-invalid={Boolean(distanceError)}
                        data-testid={`distance-${index}`}
                        autoComplete="off"
                      />
                      <span className="input-unit">{unitLabel}</span>
                    </div>
                    {distanceError && <p className="field-error">{distanceError}</p>}
                  </td>
                  <td className="cell-remove">
                    <button
                      type="button"
                      className="icon-btn"
                      onClick={() => removeRow(row.id)}
                      disabled={rows.length <= 3}
                      aria-label={`Remove side ${index + 1}`}
                      title={rows.length <= 3 ? 'A plot needs at least 3 sides' : 'Remove side'}
                    >
                      ×
                    </button>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      <div className="table-footer">
        <button type="button" className="btn ghost small" onClick={addRow} data-testid="add-edge">
          + Add side
        </button>
        <span className="table-hint">
          Whole-circle (89°12'45") or quadrant (N45°30'E) bearings both work.
        </span>
      </div>
    </div>
  );
}
