import { useEffect, useId, useMemo, useRef, useState, type PointerEvent as ReactPointerEvent } from 'react';
import type { Vec2 } from '../../domain/geometry/vec';
import { formatLength, type LengthUnit } from '../../domain/units/units';
import { computeFit, type FitSummary } from '../../domain/vision/fit';
import {
  resizeHandlesFor,
  resizePatchFromDrag,
  type ResizeHandle,
} from '../../domain/vision/resize';
import { snapItemMove, type SnapGuides } from '../../domain/vision/snap';
import {
  roundPosition,
  type VisionItem,
  type VisionItemPatch,
} from '../../domain/vision/types';
import { useCoarsePointer } from '../../ui/useCoarsePointer';
import { useElementSize } from '../../ui/useElementSize';
import { NorthArrow } from './NorthArrow';
import { PlotScene } from './PlotScene';
import { FONT_SANS, PLOT_COLORS } from './plot-style';
import { PerspectiveScene } from './projection/PerspectiveScene';
import {
  createOrbitCamera,
  DEFAULT_CAMERA_ANGLES,
  fitPerspectiveView,
  orbitAnglesByDrag,
  projectGround,
  unprojectGround,
  type CameraAngles,
  type PlotViewMode,
} from './projection/project';
import { ScaleBar } from './ScaleBar';
import {
  applyCanvasView,
  DEFAULT_CANVAS_VIEW,
  fitView,
  MAX_CANVAS_ZOOM,
  MIN_CANVAS_ZOOM,
  panCanvasView,
  screenToWorld,
  worldToScreen,
  zoomCanvasViewAt,
  ZOOM_STEP,
  type CanvasViewState,
  type ViewTransform,
} from './view';

const EMPTY_ITEMS: VisionItem[] = [];
const DRAG_THRESHOLD_PX = 3;
const PERSPECTIVE_EXTRA_PADDING_PX = 26;
const HANDLE_HIT_RADIUS_PX = 14;
const HANDLE_HIT_RADIUS_COARSE_PX = 24;
const HANDLE_OUTER_RADIUS_PX = 6.5;
const HANDLE_OUTER_RADIUS_COARSE_PX = 8.5;
const HANDLE_INNER_RADIUS_PX = 2;
const HANDLE_INNER_RADIUS_COARSE_PX = 2.6;
const SNAP_THRESHOLD_PX = 9;
const MEASURE_LABEL_CHAR_PX = 7;
const MEASURE_LABEL_PAD_X_PX = 9;
const MEASURE_LABEL_HEIGHT_PX = 22;
const MEASURE_POINT_RADIUS_PX = 5;
const PERSPECTIVE_TAG_WIDTH_PX = 252;
const PERSPECTIVE_TAG_HEIGHT_PX = 26;
const PERSPECTIVE_TAG_OFFSET_X_PX = 12;
const PERSPECTIVE_TAG_OFFSET_Y_PX = 12;
/** Wheel deltas are pixel-ish per notch; this keeps trackpads smooth and mice responsive. */
const WHEEL_ZOOM_SENSITIVITY = 0.0015;
const ZOOM_EPSILON = 1e-6;

export interface PlotCanvasProps {
  geometry: Parameters<typeof computeFit>[0];
  items?: VisionItem[];
  fit?: FitSummary;
  unit: LengthUnit;
  showEdgeLabels?: boolean;
  selectedId?: string | null;
  selectedIds?: string[];
  viewMode?: PlotViewMode;
  /** Orbit angles for the 3D illustration view. */
  cameraAngles?: CameraAngles;
  onCameraChange?: (angles: CameraAngles) => void;
  onSelectItem?: (id: string | null, options?: { additive?: boolean }) => void;
  onMoveItems?: (updates: Array<{ id: string; x: number; y: number }>) => void;
  onUpdateItem?: (id: string, patch: VisionItemPatch) => void;
  /** Flat-view snapping to plot edges/corners and other items, with alignment guides. */
  snapEnabled?: boolean;
  /** Two-point distance measuring mode; clicks on the plot add points instead of moving items. */
  measureMode?: boolean;
  /** Touch/keyboard friendly mode where tapping items toggles them in a multi-selection. */
  multiSelectMode?: boolean;
  onInteractionStart?: () => void;
  onInteractionEnd?: () => void;
  padding?: number;
  className?: string;
  /** Enable wheel/pinch zoom, background pan and the zoom controls. */
  zoomable?: boolean;
}

interface MoveDragState {
  kind: 'move';
  primaryId: string;
  ids: string[];
  pointerId: number;
  startClientX: number;
  startClientY: number;
  primaryX: number;
  primaryY: number;
  startPositions: Record<string, { x: number; y: number }>;
  scale: number;
  perspective: boolean;
  moved: boolean;
  /** In Select many mode, tapping an already-selected item removes it again on pointer up. */
  toggleOnTap: boolean;
}

interface ResizeDragState {
  kind: 'resize';
  id: string;
  pointerId: number;
  startClientX: number;
  startClientY: number;
  startItem: VisionItem;
  handle: ResizeHandle;
  scale: number;
  moved: boolean;
}

type DragState = MoveDragState | ResizeDragState;

interface PanState {
  pointerId: number;
  lastX: number;
  lastY: number;
}

interface PinchState {
  pointerIds: [number, number];
  startDistance: number;
  startMidpoint: { x: number; y: number };
  startView: CanvasViewState;
}

interface OrbitState {
  pointerId: number;
  lastX: number;
  lastY: number;
  angles: CameraAngles;
}

interface PointerPoint {
  x: number;
  y: number;
}

/** Responsive, optionally interactive plot canvas. */
export function PlotCanvas({
  geometry,
  items,
  fit,
  unit,
  showEdgeLabels = true,
  selectedId = null,
  selectedIds,
  viewMode = 'flat',
  cameraAngles = DEFAULT_CAMERA_ANGLES,
  onCameraChange,
  onSelectItem,
  onMoveItems,
  onUpdateItem,
  snapEnabled = false,
  measureMode = false,
  multiSelectMode = false,
  onInteractionStart,
  onInteractionEnd,
  padding = 64,
  className = '',
  zoomable = false,
}: PlotCanvasProps) {
  const { ref: containerRef, width, height } = useElementSize<HTMLDivElement>();
  const svgRef = useRef<SVGSVGElement | null>(null);
  const dragRef = useRef<DragState | null>(null);
  const pointersRef = useRef<Map<number, PointerPoint>>(new Map());
  const panRef = useRef<PanState | null>(null);
  const pinchRef = useRef<PinchState | null>(null);
  const orbitRef = useRef<OrbitState | null>(null);
  const coarsePointer = useCoarsePointer();
  const [viewState, setViewState] = useState<CanvasViewState>(DEFAULT_CANVAS_VIEW);
  const [guides, setGuides] = useState<SnapGuides>({ x: null, y: null });
  const [measurePoints, setMeasurePoints] = useState<Vec2[]>([]);
  const rawId = useId();
  const idPrefix = useMemo(() => `dl${rawId.replace(/[^a-zA-Z0-9]/g, '')}`, [rawId]);

  const safeItems = items ?? EMPTY_ITEMS;
  const activeSelection = selectedIds ?? (selectedId ? [selectedId] : []);
  const selectionSet = useMemo(() => new Set(activeSelection), [activeSelection]);
  const effectiveFit = useMemo(
    () => fit ?? computeFit(geometry, safeItems),
    [fit, geometry, safeItems],
  );
  const isPerspective = viewMode === 'perspective';
  const camera = useMemo(
    () => createOrbitCamera(geometry.vertices, cameraAngles),
    [cameraAngles, geometry.vertices],
  );
  const baseTransform: ViewTransform | null = useMemo(
    () =>
      width > 0 && height > 0
        ? isPerspective
          ? fitPerspectiveView(
              geometry.vertices,
              camera,
              width,
              height,
              padding + PERSPECTIVE_EXTRA_PADDING_PX,
            )
          : fitView(geometry.vertices, width, height, padding)
        : null,
    [camera, geometry.vertices, height, isPerspective, padding, width],
  );
  const transform = useMemo(
    () =>
      baseTransform
        ? applyCanvasView(baseTransform, zoomable ? viewState : DEFAULT_CANVAS_VIEW)
        : null,
    [baseTransform, viewState, zoomable],
  );
  const interactive = Boolean(onSelectItem || onMoveItems || onUpdateItem);
  const hasDragHandlers = Boolean(onMoveItems || onUpdateItem);
  const hasPointerHandlers = hasDragHandlers || zoomable;
  const measuring = measureMode && !isPerspective;

  // A new plot shape or view switch starts from the fitted view again; renaming
  // the plot or changing unrelated draft text keeps the current zoom and pan.
  const geometryKey = useMemo(
    () => geometry.vertices.map((vertex) => `${vertex.x.toFixed(4)},${vertex.y.toFixed(4)}`).join(';'),
    [geometry.vertices],
  );
  useEffect(() => {
    setViewState(DEFAULT_CANVAS_VIEW);
  }, [geometryKey, viewMode]);
  useEffect(() => {
    setMeasurePoints([]);
  }, [geometryKey, measureMode]);

  useEffect(() => {
    const svg = svgRef.current;
    if (!zoomable || !baseTransform || !svg) return;
    const handleWheel = (event: WheelEvent) => {
      event.preventDefault();
      const rect = svg.getBoundingClientRect();
      const anchor = { x: event.clientX - rect.left, y: event.clientY - rect.top };
      const factor = Math.exp(-event.deltaY * WHEEL_ZOOM_SENSITIVITY);
      setViewState((previous) =>
        zoomCanvasViewAt(baseTransform, previous, previous.zoom * factor, anchor),
      );
    };
    svg.addEventListener('wheel', handleWheel, { passive: false });
    return () => svg.removeEventListener('wheel', handleWheel);
  }, [baseTransform, zoomable]);
  const selectedItem =
    activeSelection.length === 1 ? safeItems.find((item) => item.id === activeSelection[0]) ?? null : null;
  const handles =
    viewMode === 'flat' && !measuring && selectedItem && !selectedItem.locked && transform && onUpdateItem
      ? resizeHandlesFor(selectedItem)
      : [];
  const handleHitRadius = coarsePointer ? HANDLE_HIT_RADIUS_COARSE_PX : HANDLE_HIT_RADIUS_PX;

  const capturePointer = (pointerId: number) => {
    try {
      svgRef.current?.setPointerCapture(pointerId);
    } catch {
      // Pointer capture is an enhancement; dragging still works without it.
    }
  };

  const markInteractionStarted = (drag: DragState) => {
    if (drag.moved) return;
    drag.moved = true;
    onInteractionStart?.();
  };

  const handleItemPointerDown = (event: ReactPointerEvent<SVGGElement>, item: VisionItem) => {
    if (measuring) return;
    if (!onSelectItem && !onMoveItems) return;
    // A second finger never starts a competing item drag. Let it bubble to the
    // SVG, which either starts a two-finger pinch or ignores it.
    if (dragRef.current || pointersRef.current.size > 0) return;
    event.stopPropagation();
    const additive = event.shiftKey || event.ctrlKey || event.metaKey || multiSelectMode;
    const alreadySelected = selectionSet.has(item.id);
    const canDragSelectedInMulti =
      multiSelectMode && alreadySelected && !item.locked && Boolean(onMoveItems) && Boolean(transform);
    if (additive && !canDragSelectedInMulti) {
      onSelectItem?.(item.id, { additive: true });
      return;
    }
    if (!additive && !alreadySelected) {
      onSelectItem?.(item.id);
    }
    if (item.locked || !onMoveItems || !transform) return;
    const movingItems =
      alreadySelected && activeSelection.length > 1
        ? safeItems.filter((candidate) => selectionSet.has(candidate.id) && !candidate.locked)
        : [item];
    if (movingItems.length === 0) return;
    const startPositions: Record<string, { x: number; y: number }> = {};
    for (const moving of movingItems) {
      startPositions[moving.id] = { x: moving.x, y: moving.y };
    }
    dragRef.current = {
      kind: 'move',
      primaryId: item.id,
      ids: movingItems.map((moving) => moving.id),
      pointerId: event.pointerId,
      startClientX: event.clientX,
      startClientY: event.clientY,
      primaryX: item.x,
      primaryY: item.y,
      startPositions,
      scale: transform.scale,
      perspective: isPerspective,
      moved: false,
      toggleOnTap: additive && alreadySelected,
    };
    capturePointer(event.pointerId);
  };

  const handleResizePointerDown = (
    event: ReactPointerEvent<SVGGElement>,
    item: VisionItem,
    handle: ResizeHandle,
  ) => {
    if (!onUpdateItem || !transform || viewMode !== 'flat' || item.locked || measuring) return;
    if (dragRef.current || pointersRef.current.size > 0) return;
    event.stopPropagation();
    if (!selectionSet.has(item.id)) onSelectItem?.(item.id);
    dragRef.current = {
      kind: 'resize',
      id: item.id,
      pointerId: event.pointerId,
      startClientX: event.clientX,
      startClientY: event.clientY,
      startItem: item,
      handle,
      scale: transform.scale,
      moved: false,
    };
    capturePointer(event.pointerId);
  };

  const svgPoint = (clientX: number, clientY: number): PointerPoint => {
    const rect = svgRef.current?.getBoundingClientRect();
    return { x: clientX - (rect?.left ?? 0), y: clientY - (rect?.top ?? 0) };
  };

  const beginPinch = (
    firstPointerId: number,
    first: PointerPoint,
    secondPointerId: number,
    second: PointerPoint,
  ) => {
    panRef.current = null;
    orbitRef.current = null;
    pointersRef.current.set(firstPointerId, { x: first.x, y: first.y });
    pointersRef.current.set(secondPointerId, { x: second.x, y: second.y });
    capturePointer(firstPointerId);
    capturePointer(secondPointerId);
    pinchRef.current = {
      pointerIds: [firstPointerId, secondPointerId],
      startDistance: Math.hypot(second.x - first.x, second.y - first.y) || 1,
      startMidpoint: svgPoint((first.x + second.x) / 2, (first.y + second.y) / 2),
      startView: viewState,
    };
  };

  const handleBackgroundPointerDown = (event: ReactPointerEvent<SVGSVGElement>) => {
    if (measuring) {
      if (event.button !== 0 || !transform) return;
      const world = screenToWorld(transform, svgPoint(event.clientX, event.clientY));
      setMeasurePoints((previous) => (previous.length >= 2 ? [world] : [...previous, world]));
      return;
    }
    const activeDrag = dragRef.current;
    if (activeDrag && activeDrag.pointerId !== event.pointerId) {
      // A second finger during a still gesture turns it into pinch zoom
      // instead of letting item drag or pan/orbit fight for the same touch.
      if (activeDrag.kind === 'move' && !activeDrag.moved && zoomable && event.button === 0) {
        dragRef.current = null;
        beginPinch(
          activeDrag.pointerId,
          { x: activeDrag.startClientX, y: activeDrag.startClientY },
          event.pointerId,
          { x: event.clientX, y: event.clientY },
        );
      }
      return;
    }
    onSelectItem?.(null);
    if (!zoomable || event.button !== 0) return;
    const pointers = pointersRef.current;
    pointers.set(event.pointerId, { x: event.clientX, y: event.clientY });
    capturePointer(event.pointerId);
    if (pointers.size === 1) {
      pinchRef.current = null;
      if (isPerspective) {
        panRef.current = null;
        orbitRef.current = {
          pointerId: event.pointerId,
          lastX: event.clientX,
          lastY: event.clientY,
          angles: cameraAngles,
        };
      } else {
        orbitRef.current = null;
        panRef.current = {
          pointerId: event.pointerId,
          lastX: event.clientX,
          lastY: event.clientY,
        };
      }
      return;
    }
    if (pointers.size === 2) {
      const entries = [...pointers.entries()];
      const [firstId, first] = entries[0]!;
      const [secondId, second] = entries[1]!;
      beginPinch(firstId, first, secondId, second);
    }
  };

  const handlePointerMove = (event: ReactPointerEvent<SVGSVGElement>) => {
    const drag = dragRef.current;
    if (drag && drag.pointerId === event.pointerId) {
      const dx = event.clientX - drag.startClientX;
      const dy = event.clientY - drag.startClientY;
      if (!drag.moved && Math.hypot(dx, dy) < DRAG_THRESHOLD_PX) return;

      if (drag.kind === 'resize') {
        if (!onUpdateItem) return;
        markInteractionStarted(drag);
        const patch = resizePatchFromDrag(drag.startItem, drag.handle, {
          x: dx / drag.scale,
          y: -dy / drag.scale,
        });
        onUpdateItem(drag.id, patch);
        return;
      }

      if (!onMoveItems) return;
      markInteractionStarted(drag);
      let rawPrimary: Vec2;
      if (drag.perspective) {
        const startProjected = projectGround(camera, { x: drag.primaryX, y: drag.primaryY });
        const unprojected = unprojectGround(camera, {
          x: startProjected.x + dx / drag.scale,
          y: startProjected.y - dy / drag.scale,
        });
        rawPrimary = unprojected ?? { x: drag.primaryX, y: drag.primaryY };
      } else {
        rawPrimary = { x: drag.primaryX + dx / drag.scale, y: drag.primaryY - dy / drag.scale };
      }
      let worldDx = rawPrimary.x - drag.primaryX;
      let worldDy = rawPrimary.y - drag.primaryY;
      let nextGuides: SnapGuides = { x: null, y: null };
      if (snapEnabled && !drag.perspective) {
        const primaryItem = safeItems.find((item) => item.id === drag.primaryId);
        if (primaryItem) {
          const movingIds = new Set(drag.ids);
          const otherItems = safeItems.filter((item) => !movingIds.has(item.id));
          const snapped = snapItemMove(
            primaryItem,
            rawPrimary,
            otherItems,
            geometry.vertices,
            SNAP_THRESHOLD_PX / drag.scale,
          );
          worldDx += snapped.dx;
          worldDy += snapped.dy;
          nextGuides = snapped.guides;
        }
      }
      setGuides((previous) =>
        previous.x === nextGuides.x && previous.y === nextGuides.y ? previous : nextGuides,
      );
      onMoveItems(
        drag.ids.map((id) => {
          const start = drag.startPositions[id] ?? { x: drag.primaryX, y: drag.primaryY };
          return {
            id,
            x: roundPosition(start.x + worldDx),
            y: roundPosition(start.y + worldDy),
          };
        }),
      );
      return;
    }

    if (!zoomable || !baseTransform) return;
    const pointers = pointersRef.current;
    if (!pointers.has(event.pointerId)) return;
    pointers.set(event.pointerId, { x: event.clientX, y: event.clientY });

    const orbit = orbitRef.current;
    if (orbit && orbit.pointerId === event.pointerId && isPerspective) {
      const dx = event.clientX - orbit.lastX;
      const dy = event.clientY - orbit.lastY;
      orbit.lastX = event.clientX;
      orbit.lastY = event.clientY;
      if (dx !== 0 || dy !== 0) {
        const next = orbitAnglesByDrag(orbit.angles, dx, dy);
        orbit.angles = next;
        onCameraChange?.(next);
      }
      return;
    }

    const pinch = pinchRef.current;
    if (pinch && pointers.size >= 2) {
      const first = pointers.get(pinch.pointerIds[0]);
      const second = pointers.get(pinch.pointerIds[1]);
      if (!first || !second) return;
      const distance = Math.hypot(second.x - first.x, second.y - first.y) || 1;
      const midpoint = svgPoint((first.x + second.x) / 2, (first.y + second.y) / 2);
      const zoomed = zoomCanvasViewAt(
        baseTransform,
        pinch.startView,
        pinch.startView.zoom * (distance / pinch.startDistance),
        pinch.startMidpoint,
      );
      setViewState(
        panCanvasView(
          zoomed,
          midpoint.x - pinch.startMidpoint.x,
          midpoint.y - pinch.startMidpoint.y,
        ),
      );
      return;
    }

    const pan = panRef.current;
    if (!pan || pan.pointerId !== event.pointerId) return;
    const dx = event.clientX - pan.lastX;
    const dy = event.clientY - pan.lastY;
    pan.lastX = event.clientX;
    pan.lastY = event.clientY;
    if (dx !== 0 || dy !== 0) {
      setViewState((previous) => panCanvasView(previous, dx, dy));
    }
  };

  const releasePointer = (pointerId: number) => {
    try {
      svgRef.current?.releasePointerCapture(pointerId);
    } catch {
      // Already released.
    }
  };

  const handlePointerEnd = (event: ReactPointerEvent<SVGSVGElement>) => {
    const drag = dragRef.current;
    if (drag && drag.pointerId === event.pointerId) {
      dragRef.current = null;
      if (drag.moved) onInteractionEnd?.();
      else if (drag.kind === 'move' && drag.toggleOnTap) {
        onSelectItem?.(drag.primaryId, { additive: true });
      }
      setGuides({ x: null, y: null });
    }
    if (pointersRef.current.delete(event.pointerId)) {
      const remaining = [...pointersRef.current.entries()];
      if (remaining.length === 0) {
        panRef.current = null;
        pinchRef.current = null;
        orbitRef.current = null;
      } else if (remaining.length === 1) {
        const [pointerId, point] = remaining[0]!;
        pinchRef.current = null;
        if (isPerspective) {
          panRef.current = null;
          orbitRef.current = {
            pointerId,
            lastX: point.x,
            lastY: point.y,
            angles: cameraAngles,
          };
        } else {
          orbitRef.current = null;
          panRef.current = { pointerId, lastX: point.x, lastY: point.y };
        }
      } else {
        const entries = [...pointersRef.current.entries()];
        const [firstId, first] = entries[0]!;
        const [secondId, second] = entries[1]!;
        orbitRef.current = null;
        pinchRef.current = {
          pointerIds: [firstId, secondId],
          startDistance: Math.hypot(second.x - first.x, second.y - first.y) || 1,
          startMidpoint: svgPoint((first.x + second.x) / 2, (first.y + second.y) / 2),
          startView: viewState,
        };
      }
    }
    releasePointer(event.pointerId);
  };

  const handlePointerCancel = (event: ReactPointerEvent<SVGSVGElement>) => {
    handlePointerEnd(event);
  };

  const stepZoom = (factor: number) => {
    if (!baseTransform) return;
    const anchor = { x: width / 2, y: height / 2 };
    setViewState((previous) =>
      zoomCanvasViewAt(baseTransform, previous, previous.zoom * factor, anchor),
    );
  };

  const resetView = () => {
    setViewState(DEFAULT_CANVAS_VIEW);
    if (isPerspective) onCameraChange?.(DEFAULT_CAMERA_ANGLES);
  };
  const isDefaultCamera =
    !isPerspective ||
    (Math.abs(cameraAngles.yawDeg - DEFAULT_CAMERA_ANGLES.yawDeg) < ZOOM_EPSILON &&
      Math.abs(cameraAngles.pitchDeg - DEFAULT_CAMERA_ANGLES.pitchDeg) < ZOOM_EPSILON);
  const isDefaultView =
    Math.abs(viewState.zoom - 1) < ZOOM_EPSILON &&
    Math.abs(viewState.panX) < ZOOM_EPSILON &&
    Math.abs(viewState.panY) < ZOOM_EPSILON &&
    isDefaultCamera;

  const perspectiveTagTop = height - PERSPECTIVE_TAG_HEIGHT_PX - PERSPECTIVE_TAG_OFFSET_Y_PX;

  const measureTransform = transform ?? baseTransform;
  const firstMeasure =
    measureTransform && measurePoints[0] ? worldToScreen(measureTransform, measurePoints[0]) : null;
  const secondMeasure =
    measureTransform && measurePoints[1] ? worldToScreen(measureTransform, measurePoints[1]) : null;
  const measuredDistanceM =
    measurePoints.length === 2
      ? Math.hypot(measurePoints[1].x - measurePoints[0].x, measurePoints[1].y - measurePoints[0].y)
      : null;
  const measureLabel =
    measuredDistanceM !== null
      ? formatLength(measuredDistanceM, unit)
      : measurePoints.length === 1
        ? 'Click a second point'
        : '';
  const measureStatus = measuring
    ? measuredDistanceM !== null
      ? `Measured distance: ${formatLength(measuredDistanceM, unit)}.`
      : measurePoints.length === 1
        ? 'First point set. Click or tap a second point to measure the distance.'
        : 'Measure tool on. Click or tap the first point.'
    : '';

  return (
    <div ref={containerRef} className={`plot-canvas ${className}`.trim()} data-testid="plot-canvas">
      <span className="sr-only" role="status" aria-live="polite" data-testid="measure-status">
        {measureStatus}
      </span>
      {transform && (
        <svg
          ref={svgRef}
          width={width}
          height={height}
          viewBox={`0 0 ${width} ${height}`}
          role="img"
          aria-label={
            isPerspective
              ? '3D illustration of the plot; drag empty space to orbit; switch to flat view for scale'
              : measuring
                ? 'Plot drawn to scale, north up. Measure mode: click two points to see the distance between them.'
                : 'Plot drawn to scale, north up'
          }
          onPointerDown={interactive || measuring ? handleBackgroundPointerDown : undefined}
          onPointerMove={hasPointerHandlers ? handlePointerMove : undefined}
          onPointerUp={hasPointerHandlers ? handlePointerEnd : undefined}
          onPointerCancel={hasPointerHandlers ? handlePointerCancel : undefined}
          style={hasPointerHandlers || measuring ? { touchAction: 'none' } : undefined}
        >
          {isPerspective ? (
            <PerspectiveScene
              geometry={geometry}
              items={safeItems}
              fit={effectiveFit}
              unit={unit}
              transform={transform}
              camera={camera}
              selectedIds={activeSelection}
              interactive={interactive && Boolean(onMoveItems) && !measuring}
              onItemPointerDown={onMoveItems ? handleItemPointerDown : undefined}
            />
          ) : (
            <PlotScene
              geometry={geometry}
              items={safeItems}
              fit={effectiveFit}
              unit={unit}
              transform={transform}
              showEdgeLabels={showEdgeLabels}
              selectedIds={activeSelection}
              idPrefix={idPrefix}
              interactive={interactive && Boolean(onMoveItems || onUpdateItem) && !measuring}
              onItemPointerDown={onMoveItems ? handleItemPointerDown : undefined}
            />
          )}
          {isPerspective ? (
            <g
              pointerEvents="none"
              transform={`translate(${PERSPECTIVE_TAG_OFFSET_X_PX} ${perspectiveTagTop})`}
            >
              <rect
                width={PERSPECTIVE_TAG_WIDTH_PX}
                height={PERSPECTIVE_TAG_HEIGHT_PX}
                rx={8}
                fill={PLOT_COLORS.paper}
                fillOpacity={0.92}
                stroke="#d9d4c5"
              />
              <text
                x={13}
                y={17}
                fontFamily={FONT_SANS}
                fontSize={11}
                fontWeight={600}
                fill={PLOT_COLORS.ink}
              >
                3D view · Illustration, not to scale
              </text>
            </g>
          ) : (
            <>
              <ScaleBar x={12} y={height - 12} scalePxPerMetre={transform.scale} unit={unit} />
              <NorthArrow x={width - 32} y={34} />
            </>
          )}
          {!isPerspective && (guides.x !== null || guides.y !== null) && (
            <g pointerEvents="none" data-testid="snap-guides" aria-hidden="true">
              {guides.x !== null && (
                <line
                  x1={worldToScreen(transform, { x: guides.x, y: 0 }).x}
                  y1={0}
                  x2={worldToScreen(transform, { x: guides.x, y: 0 }).x}
                  y2={height}
                  stroke="#b9862b"
                  strokeWidth={1.3}
                  strokeDasharray="5 4"
                />
              )}
              {guides.y !== null && (
                <line
                  x1={0}
                  y1={worldToScreen(transform, { x: 0, y: guides.y }).y}
                  x2={width}
                  y2={worldToScreen(transform, { x: 0, y: guides.y }).y}
                  stroke="#b9862b"
                  strokeWidth={1.3}
                  strokeDasharray="5 4"
                />
              )}
            </g>
          )}
          {firstMeasure && (
            <g pointerEvents="none" data-testid="measure-overlay" aria-hidden="true">
              {secondMeasure && (
                <line
                  x1={firstMeasure.x}
                  y1={firstMeasure.y}
                  x2={secondMeasure.x}
                  y2={secondMeasure.y}
                  stroke="#a8502b"
                  strokeWidth={2.4}
                  strokeDasharray="7 4"
                  strokeLinecap="round"
                />
              )}
              <circle
                cx={firstMeasure.x}
                cy={firstMeasure.y}
                r={MEASURE_POINT_RADIUS_PX}
                fill="#fffdf8"
                stroke="#a8502b"
                strokeWidth={2.2}
              />
              {secondMeasure && (
                <>
                  <circle
                    cx={secondMeasure.x}
                    cy={secondMeasure.y}
                    r={MEASURE_POINT_RADIUS_PX}
                    fill="#fffdf8"
                    stroke="#a8502b"
                    strokeWidth={2.2}
                  />
                  {measureLabel && (() => {
                    const labelWidth = Math.max(48, measureLabel.length * MEASURE_LABEL_CHAR_PX + MEASURE_LABEL_PAD_X_PX * 2);
                    const midX = (firstMeasure.x + secondMeasure.x) / 2;
                    const midY = (firstMeasure.y + secondMeasure.y) / 2;
                    const boxX = Math.min(Math.max(midX - labelWidth / 2, 4), Math.max(4, width - labelWidth - 4));
                    const boxY = Math.max(4, midY - MEASURE_LABEL_HEIGHT_PX - 8);
                    return (
                      <g>
                        <rect
                          x={boxX}
                          y={boxY}
                          width={labelWidth}
                          height={MEASURE_LABEL_HEIGHT_PX}
                          rx={7}
                          fill="#fffdf8"
                          stroke="#a8502b"
                          strokeWidth={1.2}
                        />
                        <text
                          x={boxX + labelWidth / 2}
                          y={boxY + MEASURE_LABEL_HEIGHT_PX / 2}
                          dy="0.35em"
                          textAnchor="middle"
                          fontFamily={FONT_SANS}
                          fontSize={12}
                          fontWeight={700}
                          fill={PLOT_COLORS.ink}
                        >
                          {measureLabel}
                        </text>
                      </g>
                    );
                  })()}
                </>
              )}
            </g>
          )}
          {handles.map(({ key, handle, point }) => {
            const screen = worldToScreen(transform, point);
            return (
              <g
                key={key}
                data-testid={`resize-handle-${key}`}
                transform={`translate(${screen.x.toFixed(2)} ${screen.y.toFixed(2)})`}
                onPointerDown={
                  selectedItem
                    ? (event) => handleResizePointerDown(event, selectedItem, handle)
                    : undefined
                }
                style={{ cursor: 'crosshair' }}
              >
                <circle r={handleHitRadius} fill="none" pointerEvents="all" />
                <circle
                  r={coarsePointer ? HANDLE_OUTER_RADIUS_COARSE_PX : HANDLE_OUTER_RADIUS_PX}
                  fill="#fffdf8"
                  stroke="#1f5b45"
                  strokeWidth={2.2}
                />
                <circle
                  r={coarsePointer ? HANDLE_INNER_RADIUS_COARSE_PX : HANDLE_INNER_RADIUS_PX}
                  fill="#1f5b45"
                  pointerEvents="none"
                />
              </g>
            );
          })}
        </svg>
      )}
      {zoomable && transform && (
        <div className="canvas-zoom-controls" role="group" aria-label="Canvas zoom and pan">
          <button
            type="button"
            className="canvas-zoom-btn"
            onClick={() => stepZoom(1 / ZOOM_STEP)}
            disabled={viewState.zoom <= MIN_CANVAS_ZOOM + ZOOM_EPSILON}
            aria-label="Zoom out"
            data-testid="zoom-out"
          >
            −
          </button>
          <span className="canvas-zoom-level" data-testid="zoom-level" aria-live="polite">
            {Math.round(viewState.zoom * 100)}%
          </span>
          <button
            type="button"
            className="canvas-zoom-btn"
            onClick={() => stepZoom(ZOOM_STEP)}
            disabled={viewState.zoom >= MAX_CANVAS_ZOOM - ZOOM_EPSILON}
            aria-label="Zoom in"
            data-testid="zoom-in"
          >
            +
          </button>
          <button
            type="button"
            className="canvas-zoom-btn canvas-zoom-reset"
            onClick={resetView}
            disabled={isDefaultView}
            aria-label="Reset view"
            data-testid="zoom-reset"
          >
            Reset
          </button>
        </div>
      )}
    </div>
  );
}
