import { formatArea, formatLength, type LengthUnit } from '../../domain/units/units';
import type { FitSummary, ItemFit } from '../../domain/vision/fit';
import { ITEM_META, type VisionItem } from '../../domain/vision/types';

interface FitPanelProps {
  fit: FitSummary;
  items: VisionItem[];
  unit: LengthUnit;
  selectedId: string | null;
  onSelect: (id: string) => void;
}

function formatCoverage(pct: number): string {
  if (pct <= 0) return '0%';
  if (pct >= 99.95) return '100%';
  const rounded = pct >= 10 ? Math.round(pct) : Math.round(pct * 10) / 10;
  return `${rounded}%`;
}

function statusFor(itemFit: ItemFit): { label: string; tone: 'good' | 'warn' | 'bad' } {
  if (itemFit.placement === 'inside') return { label: 'Fits inside', tone: 'good' };
  if (itemFit.placement === 'crossing') return { label: 'Crosses boundary', tone: 'warn' };
  return { label: 'Outside plot', tone: 'bad' };
}

function sublineFor(itemFit: ItemFit, unit: LengthUnit, overlapNames: string[]): string {
  let text: string;
  if (itemFit.placement === 'inside') {
    text = `${formatArea(itemFit.insideAreaM2, unit)} · ${formatLength(itemFit.clearanceM ?? 0, unit)} to boundary`;
  } else if (itemFit.placement === 'crossing') {
    text = `${Math.round(itemFit.fractionInside * 100)}% inside · ${formatArea(itemFit.outsideAreaM2, unit)} outside`;
  } else {
    text = `Entire footprint sits outside the plot`;
  }
  if (overlapNames.length > 0) text += ` · overlaps ${overlapNames.join(', ')}`;
  return text;
}

export function FitPanel({ fit, items, unit, selectedId, onSelect }: FitPanelProps) {
  const labelsById = new Map(items.map((item) => [item.id, item.label]));
  const overlapAreaM2 = fit.overlapPairs.reduce((sum, pair) => sum + pair.areaM2, 0);
  const noIssues = items.length > 0 && fit.itemsOutside.length === 0 && fit.overlapPairs.length === 0;

  return (
    <section className="panel-section fit-panel" aria-label="Fit checks">
      <div className="fit-head">
        <div>
          <h3>How it fits</h3>
          <p className="panel-sub">Live check against the boundary</p>
        </div>
        <div className="coverage-figure">
          <strong data-testid="coverage-pct">{formatCoverage(fit.coveragePct)}</strong>
          <span>used</span>
        </div>
      </div>

      <div
        className="coverage-bar"
        role="img"
        aria-label={`${formatCoverage(fit.coveragePct)} of the plot covered`}
      >
        <span style={{ width: `${Math.max(0, Math.min(100, fit.coveragePct))}%` }} />
      </div>

      <dl className="fit-stats">
        <div>
          <dt>Plot area</dt>
          <dd data-testid="fit-plot-area">{formatArea(fit.plotAreaM2, unit)}</dd>
        </div>
        <div>
          <dt>Covered</dt>
          <dd data-testid="fit-used-area">{formatArea(fit.usedAreaM2, unit)}</dd>
        </div>
        <div>
          <dt>Open space</dt>
          <dd data-testid="fit-open-area">{formatArea(fit.openSpaceAreaM2, unit)}</dd>
        </div>
      </dl>

      {fit.itemsOutside.length > 0 && (
        <p className="fit-warning" data-testid="fit-outside-warning">
          <span aria-hidden="true">!</span>
          {fit.itemsOutside.length === 1
            ? '1 item sits outside or across the boundary'
            : `${fit.itemsOutside.length} items sit outside or across the boundary`}
        </p>
      )}
      {fit.overlapPairs.length > 0 && (
        <p className="fit-warning" data-testid="fit-overlap-warning">
          <span aria-hidden="true">!</span>
          {fit.overlapPairs.length === 1 ? '1 overlapping pair' : `${fit.overlapPairs.length} overlapping pairs`} ·{' '}
          {formatArea(overlapAreaM2, unit)} overlap
        </p>
      )}
      {noIssues && (
        <p className="fit-ok">
          <span aria-hidden="true">✓</span> Everything sits inside the boundary with room to spare.
        </p>
      )}

      {items.length === 0 ? (
        <p className="fit-empty">
          Nothing placed yet. Add a house, road, crop plot or tree from the left — these numbers update as you move
          things around.
        </p>
      ) : (
        <ul className="fit-list">
          {items.map((item) => {
            const itemFit = fit.items[item.id];
            if (!itemFit) return null;
            const meta = ITEM_META[item.kind];
            const status = statusFor(itemFit);
            const overlapNames = itemFit.overlappingWith.map((id) => labelsById.get(id) ?? 'another item');
            const isSelected = item.id === selectedId;
            return (
              <li key={item.id}>
                <button
                  type="button"
                  className={`fit-row ${isSelected ? 'is-selected' : ''}`.trim()}
                  onClick={() => onSelect(item.id)}
                  aria-pressed={isSelected}
                  data-testid={`fit-row-${item.id}`}
                >
                  <span className="fit-dot" style={{ background: meta.color }} aria-hidden="true" />
                  <span className="fit-text">
                    <strong>{item.label}</strong>
                    <small>{sublineFor(itemFit, unit, overlapNames)}</small>
                  </span>
                  <span className="fit-chips">
                    <span className={`chip ${status.tone}`}>{status.label}</span>
                    {overlapNames.length > 0 && <span className="chip warn">Overlap</span>}
                  </span>
                </button>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
