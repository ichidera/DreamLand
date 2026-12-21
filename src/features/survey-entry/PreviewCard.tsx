import { isPristineDraft, type DraftEvaluation, type DraftIssue, type SurveyDraft } from '../../domain/survey/draft';
import { cornerLabel } from '../../domain/survey/labels';
import { simpleShapeEstimateNote } from '../../domain/survey/simple-draft';
import {
  formatArea,
  formatAreaCompanion,
  formatAreaDelta,
  formatLength,
  formatNumber,
  type LengthUnit,
} from '../../domain/units/units';
import { PlotCanvas } from '../plot-view/PlotCanvas';
import { Notice } from '../../ui/Notice';

const CLOSURE_GOOD_RATIO = 1000;
const AREA_MATCH_PCT = 0.5;
const MAX_LISTED_ISSUES = 4;

const GHOST_POINTS: Array<[number, number]> = [
  [38, 132],
  [52, 54],
  [138, 30],
  [226, 76],
  [196, 142],
  [98, 150],
];

function describeIssue(issue: DraftIssue, draft: SurveyDraft): string {
  if (issue.rowId) {
    if (draft.mode === 'edges') {
      const index = draft.edges.findIndex((row) => row.id === issue.rowId);
      if (index >= 0) {
        const from = cornerLabel(index);
        const to = cornerLabel((index + 1) % draft.edges.length);
        return `Side ${index + 1} (${from} → ${to}): ${issue.message}`;
      }
    } else {
      const index = draft.points.findIndex((row) => row.id === issue.rowId);
      if (index >= 0) return `Corner ${cornerLabel(index)}: ${issue.message}`;
    }
  }
  return issue.message;
}

function EmptyPreview() {
  return (
    <div className="preview-empty">
      <svg viewBox="0 0 264 172" className="ghost-plot" aria-hidden="true" focusable="false">
        <path
          d="M38 132 L52 54 L138 30 L226 76 L196 142 L98 150 Z"
          fill="#eef2e8"
          stroke="#9fb3a4"
          strokeWidth={2}
          strokeDasharray="7 6"
          strokeLinejoin="round"
        />
        {GHOST_POINTS.map(([x, y], index) => (
          <circle key={index} cx={x} cy={y} r={4.5} fill="#fbf9f4" stroke="#7f9787" strokeWidth={2} />
        ))}
      </svg>
      <h3>Nothing to draw yet</h3>
      <p>
        Pick a shape and type the side lengths — or try a sample plot. Your plot appears here, to scale, as soon as
        there is enough to draw.
      </p>
    </div>
  );
}

function IssuePreview({ draft, evaluation }: { draft: SurveyDraft; evaluation: DraftEvaluation }) {
  const listed = evaluation.issues.slice(0, MAX_LISTED_ISSUES);
  const remaining = evaluation.issues.length - listed.length;
  return (
    <div className="preview-issues" role="status">
      <svg viewBox="0 0 264 150" className="ghost-plot" aria-hidden="true" focusable="false">
        <path
          d="M38 116 L52 48 L138 28 L226 68 L196 124 L98 130 Z"
          fill="none"
          stroke="#c9c3b2"
          strokeWidth={2}
          strokeDasharray="4 7"
          strokeLinejoin="round"
        />
      </svg>
      <h3>Almost a plot</h3>
      <p className="preview-issues-sub">A few details still need a look:</p>
      <ul>
        {listed.map((issue, index) => (
          <li key={`${issue.rowId ?? 'general'}-${issue.field}-${index}`}>{describeIssue(issue, draft)}</li>
        ))}
      </ul>
      {remaining > 0 && <p className="preview-issues-more">+ {remaining} more</p>}
    </div>
  );
}

function AreaCheck({ evaluation, unit }: { evaluation: DraftEvaluation; unit: LengthUnit }) {
  if (
    evaluation.statedAreaM2 === null ||
    evaluation.areaDifferenceM2 === null ||
    evaluation.areaDifferencePct === null
  ) {
    return null;
  }
  const difference = evaluation.areaDifferenceM2;
  const absPct = Math.abs(evaluation.areaDifferencePct);
  const matches = absPct <= AREA_MATCH_PCT;
  const agreesExactly = Math.abs(difference) < 1e-6;
  const direction = difference > 0 ? 'more' : 'less';
  return (
    <div className={`area-check ${matches ? 'is-good' : 'is-warn'}`} data-testid="area-check">
      <span className="area-check-icon" aria-hidden="true">
        {matches ? '✓' : '!'}
      </span>
      <div>
        <strong>{matches ? 'Matches the stated area' : 'Differs from the stated area'}</strong>
        <p>
          Plan states {formatArea(evaluation.statedAreaM2, unit)}
          {agreesExactly
            ? ' · computed area agrees.'
            : matches
              ? ` · computed ${formatAreaDelta(difference, unit)} (${absPct.toFixed(2)}%).`
              : ` · computed area is ${formatAreaDelta(difference, unit)} (${absPct.toFixed(2)}% ${direction} than stated). Check the plan before trusting the outline.`}
        </p>
      </div>
    </div>
  );
}

interface PreviewCardProps {
  draft: SurveyDraft;
  evaluation: DraftEvaluation;
}

export function PreviewCard({ draft, evaluation }: PreviewCardProps) {
  const geometry = evaluation.geometry;
  const unit = draft.unit;
  const pristine = isPristineDraft(draft);
  const shapeNote = draft.mode === 'simple' ? simpleShapeEstimateNote(draft.simple) : null;
  const simpleShape = draft.mode === 'simple' ? draft.simple.shape : null;
  const methodTitle =
    simpleShape === 'rectangle'
      ? 'Rectangle'
      : simpleShape === 'quad'
        ? 'Sides + area'
        : simpleShape === 'draw'
          ? 'Grid sketch'
          : 'Coordinates';
  const methodSub =
    simpleShape === 'rectangle'
      ? 'sides typed'
      : evaluation.shapeEstimate !== 'none'
        ? 'estimated outline'
        : 'sides derived';

  return (
    <section className="card preview-card" aria-label="Live plot preview">
      <header className="preview-head">
        <div>
          <p className="eyebrow">Live preview</p>
          <h2>Your plot, to scale</h2>
        </div>
        <span className="pill">
          {unit === 'ft' ? 'Feet' : 'Metres'} · north up
        </span>
      </header>

      {shapeNote && (
        <div className="estimate-banner" role="note" data-testid="shape-estimate-note">
          <span className="estimate-badge">Estimated</span>
          <p>{shapeNote}</p>
        </div>
      )}

      {geometry ? (
        <>
          <PlotCanvas geometry={geometry} items={[]} unit={unit} padding={72} className="preview-canvas" />
          <div className="stat-grid">
            <div className="stat">
              <span className="stat-label">Area</span>
              <strong className="stat-value" data-testid="preview-area">
                {formatArea(geometry.areaM2, unit)}
              </strong>
              <span className="stat-sub">{formatAreaCompanion(geometry.areaM2, unit)}</span>
            </div>
            <div className="stat">
              <span className="stat-label">Perimeter</span>
              <strong className="stat-value">{formatLength(geometry.perimeterM, unit)}</strong>
              <span className="stat-sub">
                {geometry.vertices.length} {geometry.vertices.length === 1 ? 'corner' : 'corners'}
              </span>
            </div>
            {geometry.closure ? (
              <div className="stat">
                <span className="stat-label">Sides line up</span>
                {geometry.closure.ratio === null ? (
                  <>
                    <strong className="stat-value tone-good" data-testid="preview-closure">
                      Exact
                    </strong>
                    <span className="stat-sub">Sides close cleanly</span>
                  </>
                ) : (
                  <>
                    <strong
                      className={`stat-value ${
                        geometry.closure.ratio >= CLOSURE_GOOD_RATIO ? 'tone-good' : 'tone-warn'
                      }`}
                      data-testid="preview-closure"
                    >
                      1 : {formatNumber(geometry.closure.ratio, 0)}
                    </strong>
                    <span className="stat-sub">{formatLength(geometry.closure.errorM, unit, 3)} gap</span>
                  </>
                )}
              </div>
            ) : (
              <div className="stat">
                <span className="stat-label">Method</span>
                <strong className="stat-value">{methodTitle}</strong>
                <span className="stat-sub">{methodSub}</span>
              </div>
            )}
          </div>
          <AreaCheck evaluation={evaluation} unit={unit} />
        </>
      ) : pristine ? (
        <EmptyPreview />
      ) : (
        <IssuePreview draft={draft} evaluation={evaluation} />
      )}

      <Notice />
    </section>
  );
}
