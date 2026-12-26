import { lazy, Suspense, useState } from 'react';
import {
  changeDraftUnit,
  isPristineDraft,
  type DraftEvaluation,
  type EntryMode,
  type SurveyDraft,
} from '../../domain/survey/draft';
import { DEMO_SURVEYS, type DemoSurvey } from '../../domain/survey/demo-surveys';
import { areaUnitLabel, type LengthUnit } from '../../domain/units/units';
import type { VisionItem } from '../../domain/vision/types';
import { ProjectFileControls, type ProjectImportOutcome, type UndoImportOutcome } from '../layouts/ProjectFileControls';
import { SavedLayoutsSection } from '../layouts/SavedLayouts';
import type { ImportUndoBackup, SavedLayout } from '../layouts/layout-storage';
import type { ProjectFile } from '../layouts/project-file';
import { SegmentedControl } from '../../ui/SegmentedControl';
import { EdgeEditor } from './EdgeEditor';
import { PointEditor } from './PointEditor';
import { PreviewCard } from './PreviewCard';
import { SimpleEntry } from './SimpleEntry';

const UNIT_OPTIONS: ReadonlyArray<{ value: LengthUnit; label: string }> = [
  { value: 'm', label: 'Metres' },
  { value: 'ft', label: 'Feet' },
];

const ADVANCED_MODE_OPTIONS: ReadonlyArray<{ value: 'edges' | 'points'; label: string }> = [
  { value: 'edges', label: 'Bearings & distances' },
  { value: 'points', label: 'Corner coordinates' },
];

// Keep the OCR reader and its dialog out of the initial bundle; it is fetched
// only when the owner opens photo import.
const ImportSheet = lazy(() =>
  import('../import/ImportSheet').then((module) => ({ default: module.ImportSheet })),
);

const HERO_POINTS = [
  'Pick a shape and type the sides',
  'Four sides + area? We estimate the outline',
  'Metres or feet',
  'Photo import is experimental',
  'Nothing leaves this device',
];

interface SurveyEntryScreenProps {
  draft: SurveyDraft;
  items: VisionItem[];
  evaluation: DraftEvaluation;
  layouts: SavedLayout[];
  importFlags: string[];
  onChange: (draft: SurveyDraft) => void;
  onLoadDemo: (demo: DemoSurvey) => void;
  onReset: () => void;
  onOpenWorkspace: () => void;
  onOpenLayout: (layout: SavedLayout) => void;
  onCompareSaved: (layout: SavedLayout) => void;
  onDeleteLayout: (id: string) => void;
  onImportApply: (draft: SurveyDraft, flags: string[]) => void;
  onDismissImportFlags: () => void;
  onProjectImported: (project: ProjectFile, fileName: string) => ProjectImportOutcome;
  undoImport: ImportUndoBackup | null;
  onUndoImport: () => UndoImportOutcome;
}

export function SurveyEntryScreen({
  draft,
  items,
  evaluation,
  layouts,
  importFlags,
  onChange,
  onLoadDemo,
  onReset,
  onOpenWorkspace,
  onOpenLayout,
  onCompareSaved,
  onDeleteLayout,
  onImportApply,
  onDismissImportFlags,
  onProjectImported,
  undoImport,
  onUndoImport,
}: SurveyEntryScreenProps) {
  const [importOpen, setImportOpen] = useState(false);
  const hasGeometry = evaluation.geometry !== null;
  const pristine = isPristineDraft(draft);
  const statedError =
    draft.statedArea.trim() !== ''
      ? evaluation.issues.find((issue) => issue.field === 'statedArea')
      : undefined;
  const simpleMode = draft.mode === 'simple';
  const showSimpleAreaCheck = !(simpleMode && draft.simple.shape === 'quad');
  const advancedMode: 'edges' | 'points' = draft.mode === 'points' ? 'points' : 'edges';
  const entryMode: EntryMode = draft.mode;

  return (
    <main className="entry" id="main-content" tabIndex={-1}>
      <section className="hero">
        <p className="eyebrow">Step 1 · Bring in the plot</p>
        <h1>Start with your plot.</h1>
        <p className="hero-sub">
          Pick the shape you know best and type the sides — most owners start with a rectangle or with the four
          sides and area written on their plan. You can also sketch it on a grid, or switch to advanced details
          from a survey plan if you have them.
        </p>
        <ul className="hero-points">
          {HERO_POINTS.map((point) => (
            <li key={point}>{point}</li>
          ))}
        </ul>
      </section>

      <section className="photo-import-card" aria-label="Import from a photo">
        <div className="photo-import-text">
          <span className="photo-import-icon" aria-hidden="true">
            <svg width="26" height="26" viewBox="0 0 32 32" fill="none" focusable="false">
              <rect x="4" y="4" width="24" height="24" rx="3.5" stroke="currentColor" strokeWidth="1.8" />
              <path d="M10 21l5-6 3.5 3.5L21 16l3 5" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
              <circle cx="12.5" cy="11" r="2" stroke="currentColor" strokeWidth="1.8" />
              <path d="M22 2.5v5M19.5 5h5" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
            </svg>
          </span>
          <div>
            <div className="photo-import-heading">
              <h2>Have a photo of your survey plan?</h2>
              <span className="experimental-badge">Experimental</span>
            </div>
            <p>
              Photo import is experimental and not a dependable time-saver yet. You draw a box around one number or
              bearing, the reader looks only at that crop and still misses many distances and complete bearings, and
              you tap to assign and check every value. Everything runs in this browser and the photo is never
              uploaded.
            </p>
          </div>
        </div>
        <button
          type="button"
          className="photo-import-button"
          onClick={() => setImportOpen(true)}
          data-testid="open-import"
        >
          Open photo import <span aria-hidden="true">→</span>
        </button>
      </section>

      {importFlags.length > 0 && (
        <section className="import-flags" role="status" aria-live="polite" data-testid="import-flags">
          <div className="import-flags-head">
            <div>
              <p className="eyebrow">From your photo</p>
              <h2>Please check these before you trust the import</h2>
            </div>
            <button type="button" className="btn ghost small" onClick={onDismissImportFlags} data-testid="dismiss-import-flags">
              Got it
            </button>
          </div>
          <ul>
            {importFlags.map((flag, index) => (
              <li key={`${index}-${flag}`}>{flag}</li>
            ))}
          </ul>
        </section>
      )}

      <div className="entry-grid">
        <section className="card entry-card" aria-label="Plot shape and size">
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
            <div className="control-group entry-path-group">
              <span className="control-label">How would you like to start?</span>
              <div className="segmented" role="group" aria-label="Entry style">
                <button
                  type="button"
                  className={`segmented-option ${simpleMode ? 'is-active' : ''}`.trim()}
                  aria-pressed={simpleMode}
                  onClick={() => onChange({ ...draft, mode: 'simple' })}
                  data-testid="entry-simple"
                >
                  Pick a shape
                </button>
                <button
                  type="button"
                  className={`segmented-option ${!simpleMode ? 'is-active' : ''}`.trim()}
                  aria-pressed={!simpleMode}
                  onClick={() => onChange({ ...draft, mode: advancedMode })}
                  data-testid="entry-advanced"
                >
                  Advanced (survey plan)
                </button>
              </div>
            </div>
          </div>

          <div className="demo-strip">
            <span className="control-label">New here? Try a sample plot</span>
            <div className="demo-grid">
              {DEMO_SURVEYS.map((demo) => (
                <button
                  key={demo.id}
                  type="button"
                  className="demo-chip"
                  onClick={() => onLoadDemo(demo)}
                  data-testid={`demo-${demo.id}`}
                  title={`Load the "${demo.title}" sample`}
                >
                  <strong>{demo.title}</strong>
                  <small>{demo.description}</small>
                </button>
              ))}
            </div>
          </div>

          {entryMode === 'simple' ? (
            <SimpleEntry draft={draft} evaluation={evaluation} onChange={onChange} />
          ) : (
            <div className="advanced-entry">
              <div className="advanced-entry-head">
                <div>
                  <span className="control-label">Survey plan details</span>
                  <p className="field-hint">
                    Use these if your plan lists numbered bearings, or easting and northing corner coordinates.
                    Every number is checked as you type.
                  </p>
                </div>
                <SegmentedControl
                  options={ADVANCED_MODE_OPTIONS}
                  value={advancedMode}
                  onChange={(mode) => onChange({ ...draft, mode })}
                  ariaLabel="Advanced entry method"
                />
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
            </div>
          )}

          {showSimpleAreaCheck && (
            <div className="stated-area">
              <label className="field">
                <span>
                  Area written on your plan <em>(optional)</em>
                </span>
                <div className={`input-suffix ${statedError ? 'has-error' : ''}`.trim()}>
                  <input
                    className="input mono num"
                    value={draft.statedArea}
                    placeholder="e.g. 600"
                    inputMode="decimal"
                    onChange={(event) => onChange({ ...draft, statedArea: event.target.value })}
                    aria-label="Area written on your plan"
                    aria-invalid={Boolean(statedError)}
                    data-testid="stated-area"
                    autoComplete="off"
                  />
                  <span className="input-unit">{areaUnitLabel(draft.unit)}</span>
                </div>
              </label>
              <p className="field-hint">
                We will check our worked-out area against it. If they differ, we flag it rather than hide it.
              </p>
              {statedError && <p className="field-error">{statedError.message}</p>}
            </div>
          )}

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

      <ProjectFileControls
        working={{ draft, items }}
        layouts={layouts}
        undoImport={undoImport}
        onImported={onProjectImported}
        onUndoImport={onUndoImport}
      />

      {layouts.length > 0 && (
        <SavedLayoutsSection
          layouts={layouts}
          onOpen={onOpenLayout}
          onCompare={hasGeometry ? onCompareSaved : undefined}
          onDelete={onDeleteLayout}
        />
      )}

      {importOpen && (
        <Suspense
          fallback={
            <div className="import-overlay import-loading-overlay" role="status" aria-live="polite">
              <p className="import-loading-note">Opening the on-device photo reader…</p>
            </div>
          }
        >
          <ImportSheet
            onClose={() => setImportOpen(false)}
            onApply={(nextDraft, flags) => {
              setImportOpen(false);
              onImportApply(nextDraft, flags);
            }}
          />
        </Suspense>
      )}
    </main>
  );
}
