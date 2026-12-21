import {
  useEffect,
  useRef,
  useState,
  type PointerEvent as ReactPointerEvent,
  type RefObject,
  type SyntheticEvent,
} from 'react';
import type { NormalizedBox, ReadingCandidate } from '../../domain/survey/import/candidates';
import { kindGlyph, kindLabel, kindLongLabel, type AssignTarget } from './assignment';
import {
  clampFraction,
  clampImportZoom,
  DEFAULT_IMPORT_VIEW,
  displayBoxToSourceBox,
  fitImportImageSize,
  IMPORT_ZOOM_STEP,
  isUsableSelectionBox,
  MAX_IMPORT_ZOOM,
  MIN_IMPORT_ZOOM,
  panImportView,
  rotateImportRotation,
  selectionBoxFromPoints,
  sourceBoxToDisplayBox,
  tapSelectionBox,
  zoomImportViewAt,
  type ImportRotation,
  type ImportViewState,
} from './import-view';
import type { ReadProgress } from './reader/ocr';

export type ImportReadStatus = 'idle' | 'reading' | 'ready' | 'error';
export type ImportReadMode = 'crop' | 'whole' | null;

interface ImportImageStageProps {
  imageUrl: string;
  fileName: string;
  status: ImportReadStatus;
  readMode: ImportReadMode;
  candidates: ReadingCandidate[];
  assignments: Record<string, AssignTarget>;
  selectedCandidateId: string | null;
  progress: ReadProgress | null;
  imageRef: RefObject<HTMLImageElement | null>;
  onChipClick: (candidate: ReadingCandidate) => void;
  onReadCrop: (box: NormalizedBox) => void;
  onImageSize?: (size: { width: number; height: number }) => void;
}

interface Point {
  x: number;
  y: number;
}

interface DrawGesture {
  pointerId: number;
  start: Point;
  startClientX: number;
  startClientY: number;
}

interface PanGesture {
  pointerId: number;
  lastX: number;
  lastY: number;
}

interface PinchGesture {
  startDistance: number;
  startMidX: number;
  startMidY: number;
  startView: ImportViewState;
}

const WHEEL_ZOOM_SENSITIVITY = 0.0015;
const DRAG_TAP_THRESHOLD_PX = 6;
const PERCENT_MAX = 100;
const STAGE_FIT_PADDING_PX = 12;

function clampPercent(value: number, min = 4, max = 96): number {
  return Math.max(min, Math.min(max, value));
}

function pointerMidpoint(a: { clientX: number; clientY: number }, b: { clientX: number; clientY: number }): Point {
  return { x: (a.clientX + b.clientX) / 2, y: (a.clientY + b.clientY) / 2 };
}

function pointerDistance(a: { clientX: number; clientY: number }, b: { clientX: number; clientY: number }): number {
  return Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY);
}

function boxStyle(box: NormalizedBox) {
  return {
    left: `${box.x0 * PERCENT_MAX}%`,
    top: `${box.y0 * PERCENT_MAX}%`,
    width: `${(box.x1 - box.x0) * PERCENT_MAX}%`,
    height: `${(box.y1 - box.y0) * PERCENT_MAX}%`,
  };
}

export function ImportImageStage({
  imageUrl,
  fileName,
  status,
  readMode,
  candidates,
  assignments,
  selectedCandidateId,
  progress,
  imageRef,
  onChipClick,
  onReadCrop,
  onImageSize,
}: ImportImageStageProps) {
  const viewportRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLDivElement | null>(null);
  const [view, setView] = useState<ImportViewState>(DEFAULT_IMPORT_VIEW);
  const [tool, setTool] = useState<'select' | 'move'>('select');
  const [rotation, setRotation] = useState<ImportRotation>(0);
  const [selectionBox, setSelectionBox] = useState<NormalizedBox | null>(null);
  const [naturalSize, setNaturalSize] = useState<{ width: number; height: number } | null>(null);
  const [viewportSize, setViewportSize] = useState({ width: 0, height: 0 });
  const pointersRef = useRef<Map<number, { clientX: number; clientY: number }>>(new Map());
  const drawRef = useRef<DrawGesture | null>(null);
  const panRef = useRef<PanGesture | null>(null);
  const pinchRef = useRef<PinchGesture | null>(null);
  const wasReadingRef = useRef(false);

  const displaySize = naturalSize
    ? fitImportImageSize(
        naturalSize.width,
        naturalSize.height,
        Math.max(1, viewportSize.width - STAGE_FIT_PADDING_PX),
        Math.max(1, viewportSize.height - STAGE_FIT_PADDING_PX),
        rotation,
      )
    : null;

  const progressPercent =
    progress?.progress !== null && progress?.progress !== undefined
      ? Math.max(6, Math.min(PERCENT_MAX, Math.round(progress.progress * PERCENT_MAX)))
      : null;

  useEffect(() => {
    setView(DEFAULT_IMPORT_VIEW);
    setTool('select');
    setRotation(0);
    setSelectionBox(null);
    setNaturalSize(null);
    pointersRef.current.clear();
    drawRef.current = null;
    panRef.current = null;
    pinchRef.current = null;
    const image = imageRef.current;
    if (image?.complete && image.naturalWidth > 0) {
      const size = { width: image.naturalWidth, height: image.naturalHeight };
      setNaturalSize(size);
      onImageSize?.(size);
    }
  }, [imageUrl, imageRef, onImageSize]);

  useEffect(() => {
    const viewport = viewportRef.current;
    if (!viewport) return;
    const measure = () => {
      const width = Math.max(0, Math.floor(viewport.clientWidth));
      const height = Math.max(0, Math.floor(viewport.clientHeight));
      setViewportSize((previous) =>
        previous.width === width && previous.height === height ? previous : { width, height },
      );
    };
    measure();
    if (typeof ResizeObserver === 'undefined') {
      window.addEventListener('resize', measure);
      return () => window.removeEventListener('resize', measure);
    }
    const observer = new ResizeObserver(measure);
    observer.observe(viewport);
    return () => observer.disconnect();
  }, [imageUrl]);

  const handleImageLoad = (event: SyntheticEvent<HTMLImageElement>) => {
    const image = event.currentTarget;
    const size = { width: image.naturalWidth, height: image.naturalHeight };
    setNaturalSize(size);
    onImageSize?.(size);
  };

  useEffect(() => {
    if (status === 'reading') {
      wasReadingRef.current = true;
      return;
    }
    if (wasReadingRef.current) {
      wasReadingRef.current = false;
      setSelectionBox(null);
    }
  }, [status]);

  useEffect(() => {
    const viewport = viewportRef.current;
    if (!viewport) return;
    const handleWheel = (event: WheelEvent) => {
      event.preventDefault();
      const rect = viewport.getBoundingClientRect();
      const anchorX = event.clientX - rect.left - rect.width / 2;
      const anchorY = event.clientY - rect.top - rect.height / 2;
      const factor = Math.exp(-event.deltaY * WHEEL_ZOOM_SENSITIVITY);
      setView((previous) =>
        zoomImportViewAt(previous, clampImportZoom(previous.zoom * factor), anchorX, anchorY),
      );
    };
    viewport.addEventListener('wheel', handleWheel, { passive: false });
    return () => viewport.removeEventListener('wheel', handleWheel);
  }, []);

  const clientToNormalized = (clientX: number, clientY: number, clampOutside: boolean): Point | null => {
    const canvas = canvasRef.current;
    if (!canvas) return null;
    const rect = canvas.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return null;
    const rawX = (clientX - rect.left) / rect.width;
    const rawY = (clientY - rect.top) / rect.height;
    if (!clampOutside && (rawX < 0 || rawX > 1 || rawY < 0 || rawY > 1)) return null;
    return { x: clampFraction(rawX), y: clampFraction(rawY) };
  };

  const zoomFromToolbar = (direction: 1 | -1) => {
    setView((previous) => {
      const nextZoom = clampImportZoom(
        direction === 1 ? previous.zoom * IMPORT_ZOOM_STEP : previous.zoom / IMPORT_ZOOM_STEP,
      );
      return zoomImportViewAt(previous, nextZoom, 0, 0);
    });
  };

  const resetView = () => {
    setView(DEFAULT_IMPORT_VIEW);
    setRotation(0);
    setSelectionBox(null);
  };

  const rotateBy = (direction: 'left' | 'right') => {
    if (status === 'reading') return;
    setRotation((previous) => rotateImportRotation(previous, direction));
    setView(DEFAULT_IMPORT_VIEW);
    setSelectionBox(null);
  };

  const handlePointerDown = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (event.pointerType === 'mouse' && event.button !== 0) return;
    if ((event.target as HTMLElement).closest('button')) return;
    const viewport = viewportRef.current;
    if (!viewport) return;

    pointersRef.current.set(event.pointerId, { clientX: event.clientX, clientY: event.clientY });
    if (pointersRef.current.size === 2) {
      const [first, second] = [...pointersRef.current.values()];
      if (!first || !second) return;
      drawRef.current = null;
      panRef.current = null;
      setSelectionBox(null);
      const rect = viewport.getBoundingClientRect();
      const midpoint = pointerMidpoint(first, second);
      pinchRef.current = {
        startDistance: Math.max(1, pointerDistance(first, second)),
        startMidX: midpoint.x - rect.left - rect.width / 2,
        startMidY: midpoint.y - rect.top - rect.height / 2,
        startView: view,
      };
      try {
        viewport.setPointerCapture(event.pointerId);
      } catch {
        // Pointer capture is best-effort (synthetic pointer events may not support it).
      }
      return;
    }
    if (pointersRef.current.size > 2) return;

    if (tool === 'move') {
      panRef.current = { pointerId: event.pointerId, lastX: event.clientX, lastY: event.clientY };
      try {
        viewport.setPointerCapture(event.pointerId);
      } catch {
        // Ignore unsupported capture.
      }
      return;
    }

    if (status === 'reading') return;
    const point = clientToNormalized(event.clientX, event.clientY, false);
    if (!point) return;
    event.preventDefault();
    drawRef.current = {
      pointerId: event.pointerId,
      start: point,
      startClientX: event.clientX,
      startClientY: event.clientY,
    };
    setSelectionBox(selectionBoxFromPoints(point, point));
    try {
      viewport.setPointerCapture(event.pointerId);
    } catch {
      // Ignore unsupported capture.
    }
  };

  const handlePointerMove = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (pointersRef.current.has(event.pointerId)) {
      pointersRef.current.set(event.pointerId, { clientX: event.clientX, clientY: event.clientY });
    }

    const pinch = pinchRef.current;
    if (pinch && pointersRef.current.size >= 2) {
      const viewport = viewportRef.current;
      const [first, second] = [...pointersRef.current.values()];
      if (!viewport || !first || !second) return;
      const rect = viewport.getBoundingClientRect();
      const midpoint = pointerMidpoint(first, second);
      const midNowX = midpoint.x - rect.left - rect.width / 2;
      const midNowY = midpoint.y - rect.top - rect.height / 2;
      const nextZoom = clampImportZoom(
        pinch.startView.zoom * (pointerDistance(first, second) / pinch.startDistance),
      );
      const anchored = zoomImportViewAt(pinch.startView, nextZoom, pinch.startMidX, pinch.startMidY);
      setView({
        ...anchored,
        panX: anchored.panX + (midNowX - pinch.startMidX),
        panY: anchored.panY + (midNowY - pinch.startMidY),
      });
      event.preventDefault();
      return;
    }

    const pan = panRef.current;
    if (pan && pan.pointerId === event.pointerId) {
      const dx = event.clientX - pan.lastX;
      const dy = event.clientY - pan.lastY;
      pan.lastX = event.clientX;
      pan.lastY = event.clientY;
      setView((previous) => panImportView(previous, dx, dy));
      return;
    }

    const draw = drawRef.current;
    if (draw && draw.pointerId === event.pointerId) {
      const point = clientToNormalized(event.clientX, event.clientY, true);
      if (!point) return;
      setSelectionBox(selectionBoxFromPoints(draw.start, point));
    }
  };

  const finishPointer = (event: ReactPointerEvent<HTMLDivElement>, cancelled: boolean) => {
    pointersRef.current.delete(event.pointerId);
    const viewport = viewportRef.current;
    if (viewport) {
      try {
        if (viewport.hasPointerCapture(event.pointerId)) viewport.releasePointerCapture(event.pointerId);
      } catch {
        // Ignore unsupported capture.
      }
    }

    if (pinchRef.current) {
      if (pointersRef.current.size < 2) pinchRef.current = null;
      return;
    }

    const pan = panRef.current;
    if (pan && pan.pointerId === event.pointerId) {
      panRef.current = null;
      return;
    }

    const draw = drawRef.current;
    if (!draw || draw.pointerId !== event.pointerId) return;
    drawRef.current = null;
    if (cancelled) {
      setSelectionBox(null);
      return;
    }

    const movedPx = Math.hypot(event.clientX - draw.startClientX, event.clientY - draw.startClientY);
    const end = clientToNormalized(event.clientX, event.clientY, true);
    const image = imageRef.current;
    const sourceWidth = image?.naturalWidth ?? 1;
    const sourceHeight = image?.naturalHeight ?? 1;
    const swapsAxes = rotation === 90 || rotation === 270;
    const displaySourceWidth = swapsAxes ? sourceHeight : sourceWidth;
    const displaySourceHeight = swapsAxes ? sourceWidth : sourceHeight;
    let box: NormalizedBox;
    if (!end || movedPx < DRAG_TAP_THRESHOLD_PX) {
      box = tapSelectionBox(draw.start, displaySourceWidth, displaySourceHeight);
    } else {
      const dragged = selectionBoxFromPoints(draw.start, end);
      box = isUsableSelectionBox(dragged)
        ? dragged
        : tapSelectionBox(draw.start, displaySourceWidth, displaySourceHeight);
    }
    setSelectionBox(box);
    onReadCrop(displayBoxToSourceBox(box, rotation));
  };

  const atDefaultView = view.zoom === 1 && view.panX === 0 && view.panY === 0 && rotation === 0;

  return (
    <div className="import-stage" aria-label="Survey photo with readings highlighted">
      <div className="import-stage-toolbar">
        <p className="import-stage-instruction">
          {status === 'reading'
            ? readMode === 'crop'
              ? 'Reading only the boxed area…'
              : 'Trying to read the whole photo…'
            : 'Draw a box around one value, or tap it. Only that crop is read.'}
        </p>
        <div className="import-stage-tools">
          <div className="import-tool-toggle" role="group" aria-label="Photo pointer mode">
            <button
              type="button"
              className={tool === 'select' ? 'is-active' : ''}
              aria-pressed={tool === 'select'}
              onClick={() => setTool('select')}
              data-testid="import-select-tool"
            >
              Select value
            </button>
            <button
              type="button"
              className={tool === 'move' ? 'is-active' : ''}
              aria-pressed={tool === 'move'}
              onClick={() => setTool('move')}
              data-testid="import-pan-tool"
            >
              Move image
            </button>
          </div>
          <div className="import-rotate-controls" role="group" aria-label="Photo rotation">
            <button
              type="button"
              className="import-zoom-btn"
              onClick={() => rotateBy('left')}
              disabled={status === 'reading'}
              aria-label="Rotate photo 90 degrees left"
              title="Rotate photo 90° left"
              data-testid="import-rotate-left"
            >
              ↺
            </button>
            <button
              type="button"
              className="import-zoom-btn"
              onClick={() => rotateBy('right')}
              disabled={status === 'reading'}
              aria-label="Rotate photo 90 degrees right"
              title="Rotate photo 90° right"
              data-testid="import-rotate-right"
            >
              ↻
            </button>
          </div>
          <div className="import-zoom-controls" role="group" aria-label="Photo zoom">
            <button
              type="button"
              className="import-zoom-btn"
              onClick={() => zoomFromToolbar(-1)}
              disabled={view.zoom <= MIN_IMPORT_ZOOM}
              aria-label="Zoom photo out"
              title="Zoom out"
              data-testid="import-zoom-out"
            >
              −
            </button>
            <span className="import-zoom-level" data-testid="import-zoom-level">
              {Math.round(view.zoom * PERCENT_MAX)}%
            </span>
            <button
              type="button"
              className="import-zoom-btn"
              onClick={() => zoomFromToolbar(1)}
              disabled={view.zoom >= MAX_IMPORT_ZOOM}
              aria-label="Zoom photo in"
              title="Zoom in"
              data-testid="import-zoom-in"
            >
              +
            </button>
            <button
              type="button"
              className="import-zoom-reset"
              onClick={resetView}
              disabled={atDefaultView}
              aria-label="Reset photo zoom, position and rotation"
              data-testid="import-zoom-reset"
            >
              Reset
            </button>
          </div>
        </div>
      </div>

      <div
        ref={viewportRef}
        className={[
          'import-viewport',
          tool === 'move' ? 'tool-move' : 'tool-select',
          view.zoom > 1 ? 'is-zoomed' : '',
        ]
          .filter(Boolean)
          .join(' ')}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={(event) => finishPointer(event, false)}
        onPointerCancel={(event) => finishPointer(event, true)}
      >
        <div
          ref={canvasRef}
          className={`import-canvas ${displaySize ? 'has-size' : ''}`.trim()}
          style={{
            ...(displaySize ? { width: `${displaySize.width}px`, height: `${displaySize.height}px` } : {}),
            transform: `translate(${view.panX}px, ${view.panY}px) scale(${view.zoom})`,
          }}
        >
          <div className="import-photo-frame">
            <img
              ref={imageRef}
              src={imageUrl}
              alt={`Survey plan preview: ${fileName}. Kept on this device.`}
              className="import-photo"
              draggable={false}
              onLoad={handleImageLoad}
              style={
                displaySize
                  ? {
                      width: `${rotation === 90 || rotation === 270 ? displaySize.height : displaySize.width}px`,
                      height: `${rotation === 90 || rotation === 270 ? displaySize.width : displaySize.height}px`,
                      maxWidth: 'none',
                      maxHeight: 'none',
                      transform: `rotate(${rotation}deg)`,
                    }
                  : undefined
              }
              data-testid="import-photo"
            />
          </div>
          {status !== 'reading' && (
            <div className="import-chip-layer">
              {candidates.map((candidate) => {
                const assigned = Boolean(assignments[candidate.id]);
                const selected = candidate.id === selectedCandidateId;
                const displayBox = sourceBoxToDisplayBox(candidate.bbox, rotation);
                const midX = (displayBox.x0 + displayBox.x1) / 2;
                const showBelow = displayBox.y1 < 0.86;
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
                    <span className={className} aria-hidden="true" style={boxStyle(displayBox)} />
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
                        left: `${clampPercent(midX * PERCENT_MAX)}%`,
                        top: `${(showBelow ? displayBox.y1 : displayBox.y0) * PERCENT_MAX}%`,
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
          {selectionBox && (
            <div
              className={`import-selection ${status === 'reading' ? 'is-reading' : ''}`.trim()}
              style={boxStyle(selectionBox)}
              aria-hidden="true"
            >
              <span className="import-selection-tag">
                {status === 'reading' ? 'Reading this box…' : 'Selected box'}
              </span>
            </div>
          )}
        </div>

        {status === 'reading' && (
          <div
            className={`import-scan ${readMode === 'crop' ? 'is-crop' : ''}`.trim()}
            role="status"
            aria-live="polite"
          >
            <div className="import-scan-card">
              <span className="import-spinner" aria-hidden="true" />
              <div className="import-scan-text">
                <strong>{progress?.message ?? 'Reading on this device…'}</strong>
                <div className="import-progress" aria-hidden="true">
                  <span
                    className={progressPercent === null ? 'is-indeterminate' : ''}
                    style={progressPercent === null ? undefined : { width: `${progressPercent}%` }}
                  />
                </div>
                <small>
                  {readMode === 'crop'
                    ? 'Reading only the selected crop · nothing is uploaded'
                    : 'Runs in this browser · your photo is not uploaded'}
                </small>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
