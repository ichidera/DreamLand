import {
  changeDraftUnit,
  isPristineDraft,
  type DraftEvaluation,
  type EntryMode,
  type SurveyDraft,
} from '../../domain/survey/draft';
import { DEMO_SURVEYS, type DemoSurvey } from '../../domain/survey/demo-surveys';
import { areaUnitLabel, type LengthUnit } from '../../domain/units/units';
import { SavedLayoutsSection } from '../layouts/SavedLayouts';
import type { SavedLayout } from '../layouts/layout-storage';
import { SegmentedControl } from '../../ui/SegmentedControl';
import { EdgeEditor } from './EdgeEditor';
import { PointEditor } from './PointEditor';
import { PreviewCard } from './PreviewCard';

const UNIT_OPTIONS: ReadonlyArray<{ value: LengthUnit; label: string }> = [
  { value: 'm', label: 'Metres' },
  { value: 'ft', label: 'Feet' },
];

const MODE_OPTIONS: ReadonlyArray<{ value: EntryMode; label: string }> = [
  { value: 'edges', label: 'Bearings & distances' },
  { value: 'points', label: 'Corner coordinates' },
];

const HERO_POINTS = [
  'Whole-circle & quadrant bearings',
  'Metres or feet',
  'Nothing leaves this device',
];

interface SurveyEntryScreenProps {
  draft: SurveyDraft;
  evaluation: DraftEvaluation;
  layouts: SavedLayout[];
  onChange: (draft: SurveyDraft) => void;
  onLoadDemo: (demo: DemoSurvey) => void;
  onReset: () => void;
  onOpenWorkspace: () => void;
  onOpenLayout: (layout: SavedLayout) => void;
  onDeleteLayout: (id: string) => void;
}

export function SurveyEntryScreen({
  draft,
  evaluation,
  layouts,
  onChange,
  onLoadDemo,
  onReset,
  onOpenWorkspace,
  onOpenLayout,
  onDeleteLayout,
}: SurveyEntryScreenProps) {
  const hasGeometry = evaluation.geometry !== null;
  const pristine = isPristineDraft(draft);
  const statedError = draft.statedArea.trim() !== '' ? evaluation.issues.find((issue) => issue.field === 'statedArea') : undefined;

  return (
    <main className="entry">
      <section className="hero">
        <p className="eyebrow">Step 1 · Bring in the plot</p>
        <h1>Start with your survey plan.</h1>
        <p className="hero-sub">
          Type the bearings and distances printed on your plan — or its corner coordinates. DreamLand draws the land
          to scale and checks the survey maths as you go.
        </p>
        <ul className="hero-points">
          {HERO_POINTS.map((point) => (
            <li key={point}>{point}</li>
          ))}
        </ul>
      </section>

      <div className="entry-grid">
        <section className="card entry-card" aria-label="Plot data">
          <div className="entry-controls">
            <div className="control-group">
              <span className="control-label">Units</span>
              <SegmentedControl
                options={UNIT_OPTIONS}
                value={draft.unit}
                onChange={(unit) => onChange(changeDraftUnit(draft, unit))}
                ariaLabel="Length unit"
              />
            </div>
            <div className="control-group">
              <span className="control-label">Enter by</span>
              <SegmentedControl
                options={MODE_OPTIONS}
                value={draft.mode}
                onChange={(mode) => onChange({ ...draft, mode })}
                ariaLabel="Entry method"
              />
            </div>
          </div>

          <div className="demo-strip">
            <span className="control-label">Or load a demo plot</span>
            <div className="demo-grid">
              {DEMO_SURVEYS.map((demo) => (
                <button
                  key={demo.id}
                  type="button"
                  className="demo-chip"
                  onClick={() => onLoadDemo(demo)}
                  data-testid={`demo-${demo.id}`}
                  title={`Load the "${demo.title}" demo data`}
                >
                  <strong>{demo.title}</strong>
                  <small>{demo.description}</small>
                </button>
              ))}
            </div>
          </div>

          {draft.mode === 'edges' ? (
            <EdgeEditor
              rows={draft.edges}
              rowIssues={evaluation.rowIssues}
              unit={draft.unit}
              onChange={(edges) => onChange({ ...draft, edges })}
            />
          ) : (
            <PointEditor
              rows={draft.points}
              rowIssues={evaluation.rowIssues}
              unit={draft.unit}
              onChange={(points) => onChange({ ...draft, points })}
            />
          )}

          <div className="stated-area">
            <label className="field">
              <span>
                Stated area on the plan <em>(optional)</em>
              </span>
              <div className={`input-suffix ${statedError ? 'has-error' : ''}`.trim()}>
                <input
                  className="input mono num"
                  value={draft.statedArea}
                  placeholder="e.g. 600"
                  inputMode="decimal"
                  onChange={(event) => onChange({ ...draft, statedArea: event.target.value })}
                  aria-label="Stated area on the plan"
                  aria-invalid={Boolean(statedError)}
                  data-testid="stated-area"
                  autoComplete="off"
                />
                <span className="input-unit">{areaUnitLabel(draft.unit)}</span>
              </div>
            </label>
            <p className="field-hint">
              We'll check our computed area against it. Mismatches get flagged, not hidden.
            </p>
            {statedError && <p className="field-error">{statedError.message}</p>}
          </div>

          <div className="entry-actions">
            <button
              type="button"
              className="btn primary"
              disabled={!hasGeometry}
              onClick={onOpenWorkspace}
              data-testid="open-workspace"
            >
              Open in workspace <span aria-hidden="true">→</span>
            </button>
            <button type="button" className="btn ghost" onClick={onReset} data-testid="reset-draft">
              Start over
            </button>
            {!hasGeometry && !pristine && (
              <span className="entry-action-hint">Fix the highlighted fields to continue.</span>
            )}
          </div>
        </section>

        <PreviewCard draft={draft} evaluation={evaluation} />
      </div>

      {layouts.length > 0 && (
        <SavedLayoutsSection layouts={layouts} onOpen={onOpenLayout} onDelete={onDeleteLayout} />
      )}
    </main>
  );
}
