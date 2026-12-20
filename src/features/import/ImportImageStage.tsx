import type { RefObject } from 'react';
import type { ReadingCandidate } from '../../domain/survey/import/candidates';
import { kindGlyph, kindLabel, kindLongLabel, type AssignTarget } from './assignment';
import type { ReadProgress } from './reader/ocr';

interface ImportImageStageProps {
  imageUrl: string;
  fileName: string;
  status: 'idle' | 'reading' | 'ready' | 'error';
  candidates: ReadingCandidate[];
  assignments: Record<string, AssignTarget>;
  selectedCandidateId: string | null;
  progress: ReadProgress | null;
  imageRef: RefObject<HTMLImageElement | null>;
  onChipClick: (candidate: ReadingCandidate) => void;
}

function clampPercent(value: number, min = 4, max = 96): number {
  return Math.max(min, Math.min(max, value));
}

export function ImportImageStage({
  imageUrl,
  fileName,
  status,
  candidates,
  assignments,
  selectedCandidateId,
  progress,
  imageRef,
  onChipClick,
}: ImportImageStageProps) {
  const progressPercent =
    progress?.progress !== null && progress?.progress !== undefined
      ? Math.max(6, Math.min(100, Math.round(progress.progress * 100)))
      : null;

  return (
    <div className="import-stage" aria-label="Survey photo with readings highlighted">
      <div className="import-image-wrap">
        <img
          ref={imageRef}
          src={imageUrl}
          alt={`Survey plan preview: ${fileName}. Kept on this device.`}
          className="import-photo"
          draggable={false}
          data-testid="import-photo"
        />
        {status !== 'reading' && (
          <div className="import-chip-layer">
            {candidates.map((candidate) => {
              const assigned = Boolean(assignments[candidate.id]);
              const selected = candidate.id === selectedCandidateId;
              const midX = (candidate.bbox.x0 + candidate.bbox.x1) / 2;
              const showBelow = candidate.bbox.y1 < 0.86;
              const low = candidate.confidence < 55;
              const className = [
                'import-roi',
                `kind-${candidate.kind}`,
                selected ? 'is-selected' : '',
                assigned ? 'is-assigned' : '',
              ]
                .filter(Boolean)
                .join(' ');
              return (
                <span key={`roi-${candidate.id}`}>
                  <span
                    className={className}
                    aria-hidden="true"
                    style={{
                      left: `${candidate.bbox.x0 * 100}%`,
                      top: `${candidate.bbox.y0 * 100}%`,
                      width: `${Math.max(1.2, (candidate.bbox.x1 - candidate.bbox.x0) * 100)}%`,
                      height: `${Math.max(1.8, (candidate.bbox.y1 - candidate.bbox.y0) * 100)}%`,
                    }}
                  />
                  <button
                    type="button"
                    className={[
                      'import-chip',
                      `kind-${candidate.kind}`,
                      selected ? 'is-selected' : '',
                      assigned ? 'is-assigned' : '',
                      low ? 'is-low' : '',
                    ]
                      .filter(Boolean)
                      .join(' ')}
                    style={{
                      left: `${clampPercent(midX * 100)}%`,
                      top: `${(showBelow ? candidate.bbox.y1 : candidate.bbox.y0) * 100}%`,
                      transform: showBelow
                        ? 'translate(-50%, 5px)'
                        : 'translate(-50%, calc(-100% - 5px))',
                    }}
                    onClick={() => onChipClick(candidate)}
                    aria-pressed={selected}
                    aria-label={`${kindLabel(candidate.kind)} ${candidate.text}, read with ${Math.round(
                      candidate.confidence,
                    )}% confidence${assigned ? ', assigned' : ''}`}
                    title={`${kindLongLabel(candidate.kind)} · read as "${candidate.rawText}" · ${Math.round(
                      candidate.confidence,
                    )}% confidence`}
                    data-testid={`candidate-chip-${candidate.id}`}
                  >
                    <em aria-hidden="true">{kindGlyph(candidate.kind)}</em>
                    <span>{candidate.text}</span>
                    {assigned && (
                      <span className="chip-check" aria-hidden="true">
                        ✓
                      </span>
                    )}
                  </button>
                </span>
              );
            })}
          </div>
        )}
        {status === 'reading' && (
          <div className="import-scan" role="status" aria-live="polite">
            <div className="import-scan-card">
              <span className="import-spinner" aria-hidden="true" />
              <div className="import-scan-text">
                <strong>{progress?.message ?? 'Reading your photo…'}</strong>
                <div className="import-progress" aria-hidden="true">
                  <span
                    className={progressPercent === null ? 'is-indeterminate' : ''}
                    style={progressPercent === null ? undefined : { width: `${progressPercent}%` }}
                  />
                </div>
                <small>Runs in this browser · your photo is not uploaded</small>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
