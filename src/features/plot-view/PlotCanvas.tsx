import { useId, useMemo, useRef, type PointerEvent as ReactPointerEvent } from 'react';
import type { LengthUnit } from '../../domain/units/units';
import { computeFit, type FitSummary } from '../../domain/vision/fit';
import { roundPosition, type VisionItem } from '../../domain/vision/types';
import { useElementSize } from '../../ui/useElementSize';
import { NorthArrow } from './NorthArrow';
import { PlotScene } from './PlotScene';
import { ScaleBar } from './ScaleBar';
import { fitView, type ViewTransform } from './view';

const EMPTY_ITEMS: VisionItem[] = [];
const DRAG_THRESHOLD_PX = 3;

export interface PlotCanvasProps {
  geometry: Parameters<typeof computeFit>[0];
  items?: VisionItem[];
  fit?: FitSummary;
  unit: LengthUnit;
  showEdgeLabels?: boolean;
  selectedId?: string | null;
  onSelectItem?: (id: string | null) => void;
  onMoveItem?: (id: string, x: number, y: number) => void;
  padding?: number;
  className?: string;
}

interface DragState {
  id: string;
  pointerId: number;
  startClientX: number;
  startClientY: number;
  itemX: number;
  itemY: number;
  scale: number;
  moved: boolean;
}

/** Responsive, optionally interactive plot canvas. */
export function PlotCanvas({
  geometry,
  items,
  fit,
  unit,
  showEdgeLabels = true,
  selectedId = null,
  onSelectItem,
  onMoveItem,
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
  const transform: ViewTransform | null =
    width > 0 && height > 0 ? fitView(geometry.vertices, width, height, padding) : null;
  const interactive = Boolean(onSelectItem || onMoveItem);

  const handleItemPointerDown = (event: ReactPointerEvent<SVGGElement>, item: VisionItem) => {
    if (!onSelectItem && !onMoveItem) return;
    event.stopPropagation();
    onSelectItem?.(item.id);
    if (!onMoveItem || !transform) return;
    dragRef.current = {
      id: item.id,
      pointerId: event.pointerId,
      startClientX: event.clientX,
      startClientY: event.clientY,
      itemX: item.x,
      itemY: item.y,
      scale: transform.scale,
      moved: false,
    };
    try {
      svgRef.current?.setPointerCapture(event.pointerId);
    } catch {
      // Pointer capture is an enhancement; dragging still works without it.
    }
  };

  const handleBackgroundPointerDown = () => {
    onSelectItem?.(null);
  };

  const handlePointerMove = (event: ReactPointerEvent<SVGSVGElement>) => {
    const drag = dragRef.current;
    if (!drag || drag.pointerId !== event.pointerId || !onMoveItem) return;
    const dx = event.clientX - drag.startClientX;
    const dy = event.clientY - drag.startClientY;
    if (!drag.moved && Math.hypot(dx, dy) < DRAG_THRESHOLD_PX) return;
    drag.moved = true;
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

  return (
    <div ref={containerRef} className={`plot-canvas ${className}`.trim()}>
      {transform && (
        <svg
          ref={svgRef}
          width={width}
          height={height}
          viewBox={`0 0 ${width} ${height}`}
          role="img"
          aria-label="Plot drawn to scale, north up"
          onPointerDown={interactive ? handleBackgroundPointerDown : undefined}
          onPointerMove={onMoveItem ? handlePointerMove : undefined}
          onPointerUp={onMoveItem ? handlePointerEnd : undefined}
          onPointerCancel={onMoveItem ? handlePointerEnd : undefined}
          style={onMoveItem ? { touchAction: 'none' } : undefined}
        >
          <PlotScene
            geometry={geometry}
            items={safeItems}
            fit={effectiveFit}
            unit={unit}
            transform={transform}
            showEdgeLabels={showEdgeLabels}
            selectedId={selectedId}
            idPrefix={idPrefix}
            interactive={interactive && Boolean(onMoveItem)}
            onItemPointerDown={onMoveItem ? handleItemPointerDown : undefined}
          />
          <ScaleBar x={12} y={height - 12} scalePxPerMetre={transform.scale} unit={unit} />
          <NorthArrow x={width - 32} y={34} />
        </svg>
      )}
    </div>
  );
}
