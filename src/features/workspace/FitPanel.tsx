import { formatArea, formatLength, type LengthUnit } from '../../domain/units/units';
import type { FitSummary, ItemFit } from '../../domain/vision/fit';
import {
  ITEM_CATEGORIES,
  ITEM_CATEGORY_META,
  ITEM_META,
  isLineItem,
  type VisionItem,
} from '../../domain/vision/types';

interface FitPanelProps {
  fit: FitSummary;
  items: VisionItem[];
  unit: LengthUnit;
  selectedIds: string[];
  multiSelectMode?: boolean;
  onSelect: (id: string, options?: { additive?: boolean }) => void;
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

function sublineFor(
  itemFit: ItemFit,
  unit: LengthUnit,
  overlapNames: string[],
  isLine: boolean,
): string {
  let text: string;
  if (isLine && itemFit.lineLengthM !== null) {
    if (itemFit.placement === 'inside') {
      text = `${formatLength(itemFit.lineLengthM, unit)} long · ${formatLength(itemFit.clearanceM ?? 0, unit)} to boundary`;
    } else if (itemFit.placement === 'crossing') {
      text = `${Math.round(itemFit.fractionInside * 100)}% of the fence line inside`;
    } else {
      text = 'Entire fence line sits outside the plot';
    }
  } else if (itemFit.placement === 'inside') {
    text = `${formatArea(itemFit.insideAreaM2, unit)} · ${formatLength(itemFit.clearanceM ?? 0, unit)} to boundary`;
  } else if (itemFit.placement === 'crossing') {
    text = `${Math.round(itemFit.fractionInside * 100)}% inside · ${formatArea(itemFit.outsideAreaM2, unit)} outside`;
  } else {
    text = 'All of it sits outside the plot';
  }
  if (overlapNames.length > 0) text += ` · overlaps ${overlapNames.join(', ')}`;
  return text;
}

export function FitPanel({ fit, items, unit, selectedIds, multiSelectMode = false, onSelect }: FitPanelProps) {
  const labelsById = new Map(items.map((item) => [item.id, item.label]));
  const overlapAreaM2 = fit.overlapPairs.reduce((sum, pair) => sum + pair.areaM2, 0);
  const noIssues = items.length > 0 && fit.itemsOutside.length === 0 && fit.overlapPairs.length === 0;
  const hasFence = items.some(isLineItem);
  const presentCategories = ITEM_CATEGORIES.filter((category) => fit.categoryAreasM2[category] > 0);
  const showBreakdown = presentCategories.length > 0 || hasFence;

  return (
    <section className="panel-section fit-panel" aria-label="Fit check">
      <div className="fit-head">
        <div>
          <h3>Does it fit?</h3>
          <p className="panel-sub">Checked as you move things</p>
        </div>
        <div className="coverage-figure">
          <strong data-testid="coverage-pct">{formatCoverage(fit.coveragePct)}</strong>
          <span>covered</span>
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
          <dt>Free ground</dt>
          <dd data-testid="fit-open-area">{formatArea(fit.openSpaceAreaM2, unit)}</dd>
        </div>
      </dl>

      {showBreakdown && (
        <div className="fit-categories" data-testid="fit-categories">
          <p className="fit-categories-title">Land use by kind</p>
          <ul>
            {presentCategories.map((category) => {
              const meta = ITEM_CATEGORY_META[category];
              return (
                <li key={category} title={meta.hint}>
                  <span className="fit-category-dot" style={{ background: meta.color }} aria-hidden="true" />
                  <span>{meta.name}</span>
                  <strong>
                    {formatArea(
                      fit.categoryAreasM2[category],
                      unit,
                      fit.categoryAreasM2[category] < 10 ? 1 : 0,
                    )}
                  </strong>
                </li>
              );
            })}
          </ul>
          {hasFence && (
            <p className="fit-categories-note">
              Fences are line items: length and clearance only — not counted as land area.
            </p>
          )}
          {fit.overlapPairs.length > 0 && (
            <p className="fit-categories-note">
              Kinds can overlap; an overlap is counted under each kind above.
            </p>
          )}
        </div>
      )}

      {fit.itemsOutside.length > 0 && (
        <p className="fit-warning" data-testid="fit-outside-warning">
          <span aria-hidden="true">!</span>
          {fit.itemsOutside.length === 1
            ? '1 item is outside or crosses the boundary'
            : `${fit.itemsOutside.length} items are outside or cross the boundary`}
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
          <span aria-hidden="true">✓</span> Everything currently sits inside the boundary.
        </p>
      )}

      {items.length === 0 ? (
        <p className="fit-empty">
          Nothing placed yet. Add something from the left, try a starter layout, or use a quick-add button.
          These numbers update as you move things around.
        </p>
      ) : (
        <ul className="fit-list">
          {items.map((item) => {
            const itemFit = fit.items[item.id];
            if (!itemFit) return null;
            const meta = ITEM_META[item.kind];
            const status = statusFor(itemFit);
            const overlapNames = itemFit.overlappingWith.map((id) => labelsById.get(id) ?? 'another item');
            const isSelected = selectedIds.includes(item.id);
            return (
              <li key={item.id}>
                <button
                  type="button"
                  className={`fit-row ${isSelected ? 'is-selected' : ''}`.trim()}
                  onClick={(event) =>
                    onSelect(item.id, {
                      additive: multiSelectMode || event.shiftKey || event.ctrlKey || event.metaKey,
                    })
                  }
                  aria-pressed={isSelected}
                  data-testid={`fit-row-${item.id}`}
                >
                  <span className="fit-dot" style={{ background: meta.color }} aria-hidden="true" />
                  <span className="fit-text">
                    <strong>{item.locked ? `${item.label} (locked)` : item.label}</strong>
                    <small>{sublineFor(itemFit, unit, overlapNames, isLineItem(item))}</small>
                  </span>
                  <span className="fit-chips">
                    {item.locked && <span className="chip neutral">Locked</span>}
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
