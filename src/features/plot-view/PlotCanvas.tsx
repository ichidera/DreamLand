import { useId, useMemo, useRef, type PointerEvent as ReactPointerEvent } from 'react';
import type { LengthUnit } from '../../domain/units/units';
import { computeFit, type FitSummary } from '../../domain/vision/fit';
import {
  resizeHandlesFor,
  resizePatchFromDrag,
  type ResizeHandle,
} from '../../domain/vision/resize';
import {
  roundPosition,
  type VisionItem,
  type VisionItemPatch,
} from '../../domain/vision/types';
import { useElementSize } from '../../ui/useElementSize';
import { NorthArrow } from './NorthArrow';
import { PlotScene } from './PlotScene';
import { FONT_SANS, PLOT_COLORS } from './plot-style';
import { PerspectiveScene } from './projection/PerspectiveScene';
import {
  fitPerspectiveView,
  projectGround,
  unprojectGround,
  type PlotViewMode,
} from './projection/project';
import { ScaleBar } from './ScaleBar';
import { fitView, worldToScreen, type ViewTransform } from './view';

const EMPTY_ITEMS: VisionItem[] = [];
const DRAG_THRESHOLD_PX = 3;
const PERSPECTIVE_EXTRA_PADDING_PX = 26;
const HANDLE_HIT_RADIUS_PX = 14;
const HANDLE_OUTER_RADIUS_PX = 6.5;
const HANDLE_INNER_RADIUS_PX = 2;
const PERSPECTIVE_TAG_WIDTH_PX = 252;
const PERSPECTIVE_TAG_HEIGHT_PX = 26;
const PERSPECTIVE_TAG_OFFSET_X_PX = 12;
const PERSPECTIVE_TAG_OFFSET_Y_PX = 12;

export interface PlotCanvasProps {
  geometry: Parameters<typeof computeFit>[0];
  items?: VisionItem[];
  fit?: FitSummary;
  unit: LengthUnit;
  showEdgeLabels?: boolean;
  selectedId?: string | null;
  viewMode?: PlotViewMode;
  onSelectItem?: (id: string | null) => void;
  onMoveItem?: (id: string, x: number, y: number) => void;
  onUpdateItem?: (id: string, patch: VisionItemPatch) => void;
  padding?: number;
  className?: string;
}

interface MoveDragState {
  kind: 'move';
  id: string;
  pointerId: number;
  startClientX: number;
  startClientY: number;
  itemX: number;
  itemY: number;
  scale: number;
  perspective: boolean;
  moved: boolean;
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

/** Responsive, optionally interactive plot canvas. */
export function PlotCanvas({
  geometry,
  items,
  fit,
  unit,
  showEdgeLabels = true,
  selectedId = null,
  viewMode = 'flat',
  onSelectItem,
  onMoveItem,
  onUpdateItem,
  padding = 64,
  className = '',
}: PlotCanvasProps) {
  const { ref: containerRef, width, height } = useElementSize<HTMLDivElement>();
  const svgRef = useRef<SVGSVGElement | null>(null);
  const dragRef = useRef<DragState | null>(null);
  const rawId = useId();
  const idPrefix = useMemo(() => `dl${rawId.replace(/[^a-zA-Z0-9]/g, '')}`, [rawId]);

  const safeItems = items ?? EMPTY_ITEMS;
  const effectiveFit = useMemo(
    () => fit ?? computeFit(geometry, safeItems),
    [fit, geometry, safeItems],
  );
  const isPerspective = viewMode === 'perspective';
  const transform: ViewTransform | null =
    width > 0 && height > 0
      ? isPerspective
        ? fitPerspectiveView(
            geometry.vertices,
            width,
            height,
            padding + PERSPECTIVE_EXTRA_PADDING_PX,
          )
        : fitView(geometry.vertices, width, height, padding)
      : null;
  const interactive = Boolean(onSelectItem || onMoveItem || onUpdateItem);
  const hasDragHandlers = Boolean(onMoveItem || onUpdateItem);
  const selectedItem = selectedId
    ? safeItems.find((item) => item.id === selectedId) ?? null
    : null;
  const handles =
    viewMode === 'flat' && selectedItem && transform && onUpdateItem
      ? resizeHandlesFor(selectedItem)
      : [];

  const capturePointer = (pointerId: number) => {
    try {
      svgRef.current?.setPointerCapture(pointerId);
    } catch {
      // Pointer capture is an enhancement; dragging still works without it.
    }
  };

  const handleItemPointerDown = (event: ReactPointerEvent<SVGGElement>, item: VisionItem) => {
    if (!onSelectItem && !onMoveItem) return;
    event.stopPropagation();
    onSelectItem?.(item.id);
    if (!onMoveItem || !transform) return;
    dragRef.current = {
      kind: 'move',
      id: item.id,
      pointerId: event.pointerId,
      startClientX: event.clientX,
      startClientY: event.clientY,
      itemX: item.x,
      itemY: item.y,
      scale: transform.scale,
      perspective: isPerspective,
      moved: false,
    };
    capturePointer(event.pointerId);
  };

  const handleResizePointerDown = (
    event: ReactPointerEvent<SVGGElement>,
    item: VisionItem,
    handle: ResizeHandle,
  ) => {
    if (!onUpdateItem || !transform || viewMode !== 'flat') return;
    event.stopPropagation();
    onSelectItem?.(item.id);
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

  const handleBackgroundPointerDown = () => {
    onSelectItem?.(null);
  };

  const handlePointerMove = (event: ReactPointerEvent<SVGSVGElement>) => {
    const drag = dragRef.current;
    if (!drag || drag.pointerId !== event.pointerId) return;
    const dx = event.clientX - drag.startClientX;
    const dy = event.clientY - drag.startClientY;
    if (!drag.moved && Math.hypot(dx, dy) < DRAG_THRESHOLD_PX) return;
    drag.moved = true;

    if (drag.kind === 'resize') {
      if (!onUpdateItem) return;
      const patch = resizePatchFromDrag(drag.startItem, drag.handle, {
        x: dx / drag.scale,
        y: -dy / drag.scale,
      });
      onUpdateItem(drag.id, patch);
      return;
    }

    if (!onMoveItem) return;
    if (drag.perspective) {
      const startProjected = projectGround({ x: drag.itemX, y: drag.itemY });
      const nextWorld = unprojectGround({
        x: startProjected.x + dx / drag.scale,
        y: startProjected.y - dy / drag.scale,
      });
      onMoveItem(drag.id, roundPosition(nextWorld.x), roundPosition(nextWorld.y));
      return;
    }
    onMoveItem(
      drag.id,
      roundPosition(drag.itemX + dx / drag.scale),
      roundPosition(drag.itemY - dy / drag.scale),
    );
  };

  const handlePointerEnd = (event: ReactPointerEvent<SVGSVGElement>) => {
    const drag = dragRef.current;
    if (!drag || drag.pointerId !== event.pointerId) return;
    dragRef.current = null;
    try {
      svgRef.current?.releasePointerCapture(event.pointerId);
    } catch {
      // Already released.
    }
  };

  const handlePointerCancel = (event: ReactPointerEvent<SVGSVGElement>) => {
    handlePointerEnd(event);
  };

  const perspectiveTagTop = height - PERSPECTIVE_TAG_HEIGHT_PX - PERSPECTIVE_TAG_OFFSET_Y_PX;

  return (
    <div ref={containerRef} className={`plot-canvas ${className}`.trim()}>
      {transform && (
        <svg
          ref={svgRef}
          width={width}
          height={height}
          viewBox={`0 0 ${width} ${height}`}
          role="img"
          aria-label={
            isPerspective
              ? 'Illustrated perspective view of the plot; switch to flat view for scale'
              : 'Plot drawn to scale, north up'
          }
          onPointerDown={interactive ? handleBackgroundPointerDown : undefined}
          onPointerMove={hasDragHandlers ? handlePointerMove : undefined}
          onPointerUp={hasDragHandlers ? handlePointerEnd : undefined}
          onPointerCancel={hasDragHandlers ? handlePointerCancel : undefined}
          style={hasDragHandlers ? { touchAction: 'none' } : undefined}
        >
          {isPerspective ? (
            <PerspectiveScene
              geometry={geometry}
              items={safeItems}
              fit={effectiveFit}
              unit={unit}
              transform={transform}
              selectedId={selectedId}
              interactive={interactive && Boolean(onMoveItem)}
              onItemPointerDown={onMoveItem ? handleItemPointerDown : undefined}
            />
          ) : (
            <PlotScene
              geometry={geometry}
              items={safeItems}
              fit={effectiveFit}
              unit={unit}
              transform={transform}
              showEdgeLabels={showEdgeLabels}
              selectedId={selectedId}
              idPrefix={idPrefix}
              interactive={interactive && Boolean(onMoveItem || onUpdateItem)}
              onItemPointerDown={onMoveItem ? handleItemPointerDown : undefined}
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
                Perspective illustration · not to scale
              </text>
            </g>
          ) : (
            <>
              <ScaleBar x={12} y={height - 12} scalePxPerMetre={transform.scale} unit={unit} />
              <NorthArrow x={width - 32} y={34} />
            </>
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
                <circle r={HANDLE_HIT_RADIUS_PX} fill="none" pointerEvents="all" />
                <circle
                  r={HANDLE_OUTER_RADIUS_PX}
                  fill="#fffdf8"
                  stroke="#1f5b45"
                  strokeWidth={2.2}
                />
                <circle r={HANDLE_INNER_RADIUS_PX} fill="#1f5b45" pointerEvents="none" />
              </g>
            );
          })}
        </svg>
      )}
    </div>
  );
}
