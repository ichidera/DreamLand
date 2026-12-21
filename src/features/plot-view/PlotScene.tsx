import type { PointerEvent as ReactPointerEvent } from 'react';
import { polygonCentroid, signedPolygonArea } from '../../domain/geometry/polygon';
import type { Vec2 } from '../../domain/geometry/vec';
import { cornerLabel } from '../../domain/survey/labels';
import type { PlotGeometry } from '../../domain/survey/traverse';
import { formatLength, type LengthUnit } from '../../domain/units/units';
import type { FitSummary } from '../../domain/vision/fit';
import { fenceEndpoints, footprintPolygon } from '../../domain/vision/footprint';
import { ITEM_META, type VisionItem } from '../../domain/vision/types';
import { FONT_MONO, FONT_SANS, PLOT_COLORS } from './plot-style';
import { worldToScreen, type ViewTransform } from './view';

export interface PlotSceneProps {
  geometry: PlotGeometry;
  items: VisionItem[];
  fit: FitSummary;
  unit: LengthUnit;
  transform: ViewTransform;
  showEdgeLabels: boolean;
  selectedId?: string | null;
  selectedIds?: string[];
  /** Prefix for SVG ids (clip paths, patterns) so several scenes can share a page. */
  idPrefix: string;
  interactive?: boolean;
  onItemPointerDown?: (event: ReactPointerEvent<SVGGElement>, item: VisionItem) => void;
}

const EDGE_LABEL_OFFSET_PX = 30;
const CORNER_BADGE_OFFSET_PX = 15;
const MIN_LABEL_FOOTPRINT_PX = 26;
const FENCE_TICK_SPACING_M = 2.5;
const FENCE_TICK_HALF_PX = 3.2;
const FENCE_MAX_TICKS = 34;
const FENCE_HIT_STROKE_PX = 14;
const FENCE_WARNING_STROKE_PX = 5;
const FENCE_LABEL_OFFSET_PX = 10;

function closedPath(points: Vec2[]): string {
  if (points.length === 0) return '';
  const body = points.map((p, index) => `${index === 0 ? 'M' : 'L'}${p.x.toFixed(2)} ${p.y.toFixed(2)}`).join(' ');
  return `${body} Z`;
}

function screenBounds(points: Vec2[]): { minX: number; minY: number; maxX: number; maxY: number } {
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const p of points) {
    if (p.x < minX) minX = p.x;
    if (p.x > maxX) maxX = p.x;
    if (p.y < minY) minY = p.y;
    if (p.y > maxY) maxY = p.y;
  }
  return { minX, minY, maxX, maxY };
}

/**
 * Pure SVG scene in screen pixels — shared by the live canvas, the entry preview
 * and the exported image sheet.
 */
export function PlotScene({
  geometry,
  items,
  fit,
  unit,
  transform,
  showEdgeLabels,
  selectedId,
  selectedIds,
  idPrefix,
  interactive = false,
  onItemPointerDown,
}: PlotSceneProps) {
  const clipId = `${idPrefix}-clip`;
  const hatchId = `${idPrefix}-hatch`;

  const screenVertices = geometry.vertices.map((vertex) => worldToScreen(transform, vertex));
  const plotPath = closedPath(screenVertices);
  const centroidScreen = worldToScreen(transform, polygonCentroid(geometry.vertices));
  // World CCW (positive signed area) ↔ outward normal in screen space is (−dy, dx).
  const orientation = signedPolygonArea(geometry.vertices) >= 0 ? 1 : -1;

  const activeSelection = selectedIds ?? (selectedId ? [selectedId] : []);
  const selectionSet = new Set(activeSelection);
  const selectedItems = items.filter((item) => selectionSet.has(item.id));
  const selectedAreaIds = new Set(selectedItems.filter((item) => item.shape !== 'line').map((item) => item.id));
  // Selected area items draw last; fence selection rings are drawn as an overlay below.
  const orderedItems =
    selectedAreaIds.size > 0
      ? [...items.filter((item) => !selectedAreaIds.has(item.id)), ...items.filter((item) => selectedAreaIds.has(item.id))]
      : items;

  return (
    <g>
      <defs>
        <clipPath id={clipId}>
          <path d={plotPath} />
        </clipPath>
        <pattern id={hatchId} width={8} height={8} patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
          <rect width={8} height={8} fill={PLOT_COLORS.dangerSoft} />
          <rect width={3.2} height={8} fill="#d98e72" />
        </pattern>
      </defs>

      {/* Plot interior */}
      <path d={plotPath} fill={PLOT_COLORS.plotFill} stroke="none" />

      {/* Vision items */}
      {orderedItems.map((item) => {
        const meta = ITEM_META[item.kind];
        const itemFit = fit.items[item.id];
        const placement = itemFit?.placement ?? 'inside';
        const isSelected = selectionSet.has(item.id);
        const canDrag = interactive && Boolean(onItemPointerDown);
        const pointerProps = {
          'data-item': item.id,
          onPointerDown: canDrag ? (event: ReactPointerEvent<SVGGElement>) => onItemPointerDown?.(event, item) : undefined,
          style: canDrag ? { cursor: item.locked ? 'pointer' : 'grab' } : undefined,
        };

        if (item.shape === 'line') {
          const [worldStart, worldEnd] = fenceEndpoints(item);
          const a = worldToScreen(transform, worldStart);
          const b = worldToScreen(transform, worldEnd);
          const dx = b.x - a.x;
          const dy = b.y - a.y;
          const lengthPx = Math.hypot(dx, dy) || 1;
          const nx = -dy / lengthPx;
          const ny = dx / lengthPx;
          const tickCount = Math.max(
            2,
            Math.min(FENCE_MAX_TICKS, Math.round(item.lengthM / FENCE_TICK_SPACING_M) + 1),
          );
          const ticks = Array.from({ length: tickCount }, (_, index) => {
            const t = tickCount === 1 ? 0.5 : index / (tickCount - 1);
            const cx = a.x + dx * t;
            const cy = a.y + dy * t;
            return (
              <line
                key={`tick-${index}`}
                x1={cx - nx * FENCE_TICK_HALF_PX}
                y1={cy - ny * FENCE_TICK_HALF_PX}
                x2={cx + nx * FENCE_TICK_HALF_PX}
                y2={cy + ny * FENCE_TICK_HALF_PX}
                stroke={meta.color}
                strokeWidth={1.4}
                strokeLinecap="round"
              />
            );
          });
          const labelX = (a.x + b.x) / 2;
          const labelY = (a.y + b.y) / 2 - FENCE_LABEL_OFFSET_PX;
          const labelVisible = isSelected || lengthPx >= MIN_LABEL_FOOTPRINT_PX;
          return (
            <g key={item.id} {...pointerProps}>
              <title>{`${item.label} · ${meta.name}`}</title>
              {placement !== 'inside' && (
                <line
                  x1={a.x}
                  y1={a.y}
                  x2={b.x}
                  y2={b.y}
                  stroke={PLOT_COLORS.danger}
                  strokeWidth={FENCE_WARNING_STROKE_PX}
                  strokeDasharray="5 4"
                  strokeLinecap="round"
                />
              )}
              <g>
                {ticks}
                <line
                  x1={a.x}
                  y1={a.y}
                  x2={b.x}
                  y2={b.y}
                  stroke={meta.color}
                  strokeWidth={2.2}
                  strokeLinecap="round"
                />
              </g>
              {labelVisible && (
                <text
                  x={labelX}
                  y={labelY}
                  dy="0.35em"
                  textAnchor="middle"
                  fontFamily={FONT_SANS}
                  fontSize={11.5}
                  fontWeight={600}
                  fill={PLOT_COLORS.ink}
                  stroke="#ffffff"
                  strokeWidth={3.5}
                  strokeLinejoin="round"
                  paintOrder="stroke"
                  pointerEvents="none"
                >
                  {item.label}
                </text>
              )}
              <line
                x1={a.x}
                y1={a.y}
                x2={b.x}
                y2={b.y}
                stroke="transparent"
                strokeWidth={FENCE_HIT_STROKE_PX}
                strokeLinecap="round"
              />
            </g>
          );
        }

        const footprint = footprintPolygon(item).map((point) => worldToScreen(transform, point));
        const footprintPath = closedPath(footprint);
        const labelPos = worldToScreen(transform, { x: item.x, y: item.y });
        const bounds = screenBounds(footprint);
        const labelVisible =
          Math.max(bounds.maxX - bounds.minX, bounds.maxY - bounds.minY) >= MIN_LABEL_FOOTPRINT_PX || isSelected;

        return (
          <g key={item.id} {...pointerProps}>
            <title>{`${item.label} · ${meta.name}`}</title>
            {interactive && (
              <path
                d={footprintPath}
                fill="transparent"
                stroke="transparent"
                strokeWidth={18}
                strokeLinejoin="round"
                pointerEvents="all"
              />
            )}
            {placement !== 'inside' && (
              <path
                d={footprintPath}
                fill={`url(#${hatchId})`}
                stroke={PLOT_COLORS.danger}
                strokeWidth={1.5}
                strokeDasharray="5 4"
                strokeLinejoin="round"
              />
            )}
            <g clipPath={`url(#${clipId})`}>
              <path
                d={footprintPath}
                fill={meta.fill}
                stroke={meta.color}
                strokeWidth={1.75}
                strokeLinejoin="round"
              />
            </g>
            {labelVisible && (
              <text
                x={labelPos.x}
                y={labelPos.y}
                dy="0.35em"
                textAnchor="middle"
                fontFamily={FONT_SANS}
                fontSize={12}
                fontWeight={600}
                fill={PLOT_COLORS.ink}
                stroke="#ffffff"
                strokeWidth={3.5}
                strokeLinejoin="round"
                paintOrder="stroke"
                pointerEvents="none"
              >
                {item.label}
              </text>
            )}
          </g>
        );
      })}

      {/* Selection rings */}
      {selectedItems
        .filter((item) => item.shape === 'line')
        .map((item) => {
          const [worldStart, worldEnd] = fenceEndpoints(item);
          const a = worldToScreen(transform, worldStart);
          const b = worldToScreen(transform, worldEnd);
          return (
            <g key={`select-${item.id}`} pointerEvents="none">
              <line
                x1={a.x}
                y1={a.y}
                x2={b.x}
                y2={b.y}
                stroke="#173a2c"
                strokeWidth={5}
                strokeOpacity={0.25}
                strokeLinecap="round"
              />
              <line
                x1={a.x}
                y1={a.y}
                x2={b.x}
                y2={b.y}
                stroke="#173a2c"
                strokeWidth={2.2}
                strokeDasharray="7 4"
                strokeLinecap="round"
              />
            </g>
          );
        })}
      {selectedItems
        .filter((item) => item.shape !== 'line')
        .map((item) => (
          <path
            key={`select-${item.id}`}
            d={closedPath(footprintPolygon(item).map((point) => worldToScreen(transform, point)))}
            fill="none"
            stroke="#173a2c"
            strokeWidth={2.2}
            strokeDasharray="7 4"
            strokeLinejoin="round"
            pointerEvents="none"
          />
        ))}

      {/* Boundary line on top */}
      <path
        d={plotPath}
        fill="none"
        stroke={PLOT_COLORS.plotStroke}
        strokeWidth={2.6}
        strokeLinejoin="round"
        pointerEvents="none"
      />

      {/* Corner badges */}
      {screenVertices.map((vertex, index) => {
        const dx = vertex.x - centroidScreen.x;
        const dy = vertex.y - centroidScreen.y;
        const length = Math.hypot(dx, dy) || 1;
        const cx = vertex.x + (dx / length) * CORNER_BADGE_OFFSET_PX;
        const cy = vertex.y + (dy / length) * CORNER_BADGE_OFFSET_PX;
        return (
          <g key={`corner-${index}`} pointerEvents="none">
            <circle
              cx={cx}
              cy={cy}
              r={10}
              fill={PLOT_COLORS.badge}
              stroke={PLOT_COLORS.paper}
              strokeWidth={1.5}
            />
            <text
              x={cx}
              y={cy}
              dy="0.35em"
              textAnchor="middle"
              fontFamily={FONT_SANS}
              fontSize={10.5}
              fontWeight={700}
              fill={PLOT_COLORS.badgeText}
            >
              {cornerLabel(index)}
            </text>
          </g>
        );
      })}

      {/* Bearing + distance labels */}
      {showEdgeLabels &&
        geometry.edges.map((edge, index) => {
          const a = screenVertices[edge.from];
          const b = screenVertices[edge.to];
          if (!a || !b) return null;
          const dx = b.x - a.x;
          const dy = b.y - a.y;
          const length = Math.hypot(dx, dy) || 1;
          const normalX = orientation > 0 ? -dy : dy;
          const normalY = orientation > 0 ? dx : -dx;
          const midX = (a.x + b.x) / 2;
          const midY = (a.y + b.y) / 2;
          const labelX = midX + (normalX / length) * EDGE_LABEL_OFFSET_PX;
          const labelY = midY + (normalY / length) * EDGE_LABEL_OFFSET_PX;
          return (
            <g key={`edge-${index}`} pointerEvents="none">
              <text
                x={labelX}
                y={labelY - 1}
                textAnchor="middle"
                fontFamily={FONT_MONO}
                fontSize={11.5}
                fontWeight={600}
                fill={PLOT_COLORS.ink}
                stroke={PLOT_COLORS.paper}
                strokeWidth={4}
                strokeLinejoin="round"
                paintOrder="stroke"
              >
                {edge.bearingText}
              </text>
              <text
                x={labelX}
                y={labelY + 12}
                textAnchor="middle"
                fontFamily={FONT_MONO}
                fontSize={11}
                fill={PLOT_COLORS.muted}
                stroke={PLOT_COLORS.paper}
                strokeWidth={4}
                strokeLinejoin="round"
                paintOrder="stroke"
              >
                {formatLength(edge.lengthM, unit)}
              </text>
            </g>
          );
        })}
    </g>
  );
}
