import { createPointRow, type DraftEvaluation, type PointDraftRow } from '../../domain/survey/draft';
import { cornerLabel } from '../../domain/survey/labels';
import { lengthUnitLabel, type LengthUnit } from '../../domain/units/units';

interface PointEditorProps {
  rows: PointDraftRow[];
  rowIssues: DraftEvaluation['rowIssues'];
  unit: LengthUnit;
  onChange: (rows: PointDraftRow[]) => void;
}

export function PointEditor({ rows, rowIssues, unit, onChange }: PointEditorProps) {
  const updateRow = (id: string, patch: Partial<PointDraftRow>) => {
    onChange(rows.map((row) => (row.id === id ? { ...row, ...patch } : row)));
  };
  const addRow = () => onChange([...rows, createPointRow()]);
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
              <th scope="col">Corner</th>
              <th scope="col">Easting (X)</th>
              <th scope="col">Northing (Y)</th>
              <th scope="col">
                <span className="sr-only">Remove</span>
              </th>
            </tr>
          </thead>
          <tbody>
            {rows.map((row, index) => {
              const issues = rowIssues[row.id];
              const touched = row.easting.trim() !== '' || row.northing.trim() !== '';
              const eastingError = touched ? issues?.easting : undefined;
              const northingError = touched ? issues?.northing : undefined;
              return (
                <tr key={row.id}>
                  <td className="cell-side">
                    <span className="corner-chip corner-chip--single">{cornerLabel(index)}</span>
                  </td>
                  <td>
                    <input
                      className={`input mono ${eastingError ? 'has-error' : ''}`.trim()}
                      value={row.easting}
                      onChange={(event) => updateRow(row.id, { easting: event.target.value })}
                      placeholder={index === 0 ? '0.00' : ''}
                      inputMode="decimal"
                      aria-label={`Corner ${cornerLabel(index)} easting in ${unit === 'ft' ? 'feet' : 'metres'}`}
                      aria-invalid={Boolean(eastingError)}
                      data-testid={`easting-${index}`}
                      autoComplete="off"
                    />
                    {eastingError && <p className="field-error">{eastingError}</p>}
                  </td>
                  <td>
                    <input
                      className={`input mono ${northingError ? 'has-error' : ''}`.trim()}
                      value={row.northing}
                      onChange={(event) => updateRow(row.id, { northing: event.target.value })}
                      placeholder={index === 0 ? '0.00' : ''}
                      inputMode="decimal"
                      aria-label={`Corner ${cornerLabel(index)} northing in ${unit === 'ft' ? 'feet' : 'metres'}`}
                      aria-invalid={Boolean(northingError)}
                      data-testid={`northing-${index}`}
                      autoComplete="off"
                    />
                    {northingError && <p className="field-error">{northingError}</p>}
                  </td>
                  <td className="cell-remove">
                    <button
                      type="button"
                      className="icon-btn"
                      onClick={() => removeRow(row.id)}
                      disabled={rows.length <= 3}
                      aria-label={`Remove corner ${cornerLabel(index)}`}
                      title={rows.length <= 3 ? 'A plot needs at least 3 corners' : 'Remove corner'}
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
        <button type="button" className="btn ghost small" onClick={addRow} data-testid="add-point">
          + Add corner
        </button>
        <span className="table-hint">
          Eastings first, northings second, in {unit === 'ft' ? 'feet' : 'metres'} ({unitLabel}). Corner A becomes the
          origin; sides and bearings are derived.
        </span>
      </div>
    </div>
  );
}
