import { useRef, useState, type KeyboardEvent, type MouseEvent } from 'react';
import type { Vec2 } from '../../domain/geometry/vec';
import { cornerLabel } from '../../domain/survey/labels';
import { DRAW_GRID_MAX_STEPS, MAX_DRAW_CORNERS } from '../../domain/survey/simple-draft';

const VIEW_SIZE = 360;
const GRID_PADDING = 24;
const GRID_SPAN = VIEW_SIZE - GRID_PADDING * 2;
const GRID_LINE_COUNT = DRAW_GRID_MAX_STEPS + 1;
const CORNER_RADIUS = 8;
const CURSOR_SIZE = 9;

function toSvg(point: Vec2): Vec2 {
  return {
    x: GRID_PADDING + (point.x / DRAW_GRID_MAX_STEPS) * GRID_SPAN,
    y: GRID_PADDING + ((DRAW_GRID_MAX_STEPS - point.y) / DRAW_GRID_MAX_STEPS) * GRID_SPAN,
  };
}

function clampStep(value: number): number {
  return Math.max(0, Math.min(DRAW_GRID_MAX_STEPS, Math.round(value)));
}

function pointFromPointer(svg: SVGSVGElement, clientX: number, clientY: number): Vec2 {
  const rect = svg.getBoundingClientRect();
  const x = ((clientX - rect.left) / rect.width) * VIEW_SIZE;
  const y = ((clientY - rect.top) / rect.height) * VIEW_SIZE;
  return {
    x: clampStep(((x - GRID_PADDING) / GRID_SPAN) * DRAW_GRID_MAX_STEPS),
    y: clampStep(((GRID_PADDING + GRID_SPAN - y) / GRID_SPAN) * DRAW_GRID_MAX_STEPS),
  };
}

interface DrawGridProps {
  corners: Vec2[];
  onAdd: (corner: Vec2) => void;
  onUndo: () => void;
  onClear: () => void;
}

/** Snap-to-grid sketch pad: pointer or keyboard can place corners; side lengths are typed below. */
export function DrawGrid({ corners, onAdd, onUndo, onClear }: DrawGridProps) {
  const svgRef = useRef<SVGSVGElement | null>(null);
  const [cursor, setCursor] = useState<Vec2>({
    x: Math.round(DRAW_GRID_MAX_STEPS / 2),
    y: Math.round(DRAW_GRID_MAX_STEPS / 2),
  });
  const full = corners.length >= MAX_DRAW_CORNERS;

  const handleClick = (event: MouseEvent<SVGSVGElement>) => {
    if (!svgRef.current || full) return;
    onAdd(pointFromPointer(svgRef.current, event.clientX, event.clientY));
  };

  const handleKeyDown = (event: KeyboardEvent<SVGSVGElement>) => {
    const step = event.shiftKey ? 2 : 1;
    if (event.key === 'ArrowLeft') {
      event.preventDefault();
      setCursor((point) => ({ ...point, x: Math.max(0, point.x - step) }));
    } else if (event.key === 'ArrowRight') {
      event.preventDefault();
      setCursor((point) => ({ ...point, x: Math.min(DRAW_GRID_MAX_STEPS, point.x + step) }));
    } else if (event.key === 'ArrowUp') {
      event.preventDefault();
      setCursor((point) => ({ ...point, y: Math.min(DRAW_GRID_MAX_STEPS, point.y + step) }));
    } else if (event.key === 'ArrowDown') {
      event.preventDefault();
      setCursor((point) => ({ ...point, y: Math.max(0, point.y - step) }));
    } else if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault();
      if (!full) onAdd(cursor);
    } else if (event.key === 'Backspace' || event.key === 'Delete') {
      event.preventDefault();
      onUndo();
    }
  };

  const svgCorners = corners.map(toSvg);
  const polygonPoints = svgCorners.map((point) => `${point.x.toFixed(2)},${point.y.toFixed(2)}`).join(' ');
  const cursorSvg = toSvg(cursor);

  return (
    <div className="draw-grid-block">
      <div className="draw-grid-head">
        <span className="control-label">Sketch the outline</span>
        <span className="draw-grid-count" data-testid="draw-corner-count">
          {corners.length}/{MAX_DRAW_CORNERS} corners
        </span>
      </div>
      <svg
        ref={svgRef}
        className="draw-grid"
        viewBox={`0 0 ${VIEW_SIZE} ${VIEW_SIZE}`}
        role="application"
        tabIndex={0}
        aria-label="Plot sketch grid. Click or tap to add a corner, or use arrow keys and press Enter. Backspace removes the last corner."
        onClick={handleClick}
        onKeyDown={handleKeyDown}
        data-testid="draw-grid"
      >
        <rect
          x={GRID_PADDING}
          y={GRID_PADDING}
          width={GRID_SPAN}
          height={GRID_SPAN}
          rx={8}
          fill="#fffdf8"
          stroke="#d8d2c2"
        />
        {Array.from({ length: GRID_LINE_COUNT }, (_, index) => {
          const offset = GRID_PADDING + (index / DRAW_GRID_MAX_STEPS) * GRID_SPAN;
          return (
            <g key={index} aria-hidden="true">
              <line
                x1={offset}
                y1={GRID_PADDING}
                x2={offset}
                y2={GRID_PADDING + GRID_SPAN}
                stroke={index === 0 || index === DRAW_GRID_MAX_STEPS ? '#c9c2b0' : '#ece6d8'}
                strokeWidth={index === 0 || index === DRAW_GRID_MAX_STEPS ? 1.4 : 1}
              />
              <line
                x1={GRID_PADDING}
                y1={offset}
                x2={GRID_PADDING + GRID_SPAN}
                y2={offset}
                stroke={index === 0 || index === DRAW_GRID_MAX_STEPS ? '#c9c2b0' : '#ece6d8'}
                strokeWidth={index === 0 || index === DRAW_GRID_MAX_STEPS ? 1.4 : 1}
              />
            </g>
          );
        })}
        <g aria-hidden="true">
          <path
            d={`M${GRID_PADDING + 10} ${GRID_PADDING + 22} L${GRID_PADDING + 10} ${GRID_PADDING + 8} M${GRID_PADDING + 5} ${GRID_PADDING + 13} L${GRID_PADDING + 10} ${GRID_PADDING + 8} L${GRID_PADDING + 15} ${GRID_PADDING + 13}`}
            fill="none"
            stroke="#68736c"
            strokeWidth={1.4}
            strokeLinecap="round"
            strokeLinejoin="round"
          />
          <text x={GRID_PADDING + 19} y={GRID_PADDING + 17} fontSize={9.5} fill="#68736c">
            north
          </text>
        </g>
        {corners.length >= 2 && (
          <polygon
            points={polygonPoints}
            fill={corners.length >= 3 ? 'rgba(31, 91, 69, 0.12)' : 'none'}
            stroke="#1f5b45"
            strokeWidth={2}
            strokeDasharray={corners.length >= 3 ? undefined : '5 5'}
            strokeLinejoin="round"
            pointerEvents="none"
          />
        )}
        {!full && (
          <g pointerEvents="none" aria-hidden="true">
            <circle cx={cursorSvg.x} cy={cursorSvg.y} r={CURSOR_SIZE} fill="none" stroke="#b9862b" strokeWidth={1.4} />
            <line x1={cursorSvg.x - 4} y1={cursorSvg.y} x2={cursorSvg.x + 4} y2={cursorSvg.y} stroke="#b9862b" strokeWidth={1.2} />
            <line x1={cursorSvg.x} y1={cursorSvg.y - 4} x2={cursorSvg.x} y2={cursorSvg.y + 4} stroke="#b9862b" strokeWidth={1.2} />
          </g>
        )}
        {svgCorners.map((point, index) => (
          <g key={`${corners[index]?.x}-${corners[index]?.y}-${index}`} pointerEvents="none">
            <circle cx={point.x} cy={point.y} r={CORNER_RADIUS} fill="#1f5b45" stroke="#fbf9f4" strokeWidth={2} />
            <text
              x={point.x}
              y={point.y}
              dy="0.36em"
              textAnchor="middle"
              fontSize={9}
              fontWeight={700}
              fill="#ffffff"
            >
              {cornerLabel(index)}
            </text>
          </g>
        ))}
      </svg>
      <div className="draw-grid-actions">
        <button
          type="button"
          className="btn ghost small"
          onClick={onUndo}
          disabled={corners.length === 0}
          data-testid="draw-undo-corner"
        >
          Undo corner
        </button>
        <button
          type="button"
          className="btn ghost small"
          onClick={onClear}
          disabled={corners.length === 0}
          data-testid="draw-clear-grid"
        >
          Clear grid
        </button>
        <span className="draw-grid-hint">Click or tap corners. Arrow keys + Enter also work.</span>
      </div>
    </div>
  );
}
