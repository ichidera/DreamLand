import type { PointerEvent as ReactPointerEvent, ReactNode } from 'react';
import { polygonCentroid } from '../../../domain/geometry/polygon';
import type { Vec2 } from '../../../domain/geometry/vec';
import { cornerLabel } from '../../../domain/survey/labels';
import type { PlotGeometry } from '../../../domain/survey/traverse';
import type { LengthUnit } from '../../../domain/units/units';
import type { FitSummary, PlacementStatus } from '../../../domain/vision/fit';
import { fenceEndpoints, footprintPolygon } from '../../../domain/vision/footprint';
import {
  FENCE_HEIGHT_M,
  ITEM_META,
  itemHeightM,
  type CircleItem,
  type LineItem,
  type RectItem,
  type VisionItem,
} from '../../../domain/vision/types';
import { FONT_SANS, PLOT_COLORS } from '../plot-style';
import { worldToScreen, type ViewTransform } from '../view';
import { mixHex } from './colors';
import { visibleBuildingFaces } from './faces';
import { depthOf, HEIGHT_SCALE, projectGround, projectPoint } from './project';
import { sortFarToNear } from './sort';

export interface PerspectiveSceneProps {
  geometry: PlotGeometry;
  items: VisionItem[];
  fit: FitSummary;
  unit: LengthUnit;
  transform: ViewTransform;
  selectedId?: string | null;
  selectedIds?: string[];
  interactive?: boolean;
  onItemPointerDown?: (event: ReactPointerEvent<SVGGElement>, item: VisionItem) => void;
}

const CORNER_BADGE_OFFSET_PX = 15;
const MIN_LABEL_FOOTPRINT_PX = 26;
const LABEL_STROKE_PX = 3.5;
const SHADOW_FILL = 'rgba(21, 45, 33, 0.13)';
const SHADOW_STROKE = 'rgba(21, 45, 33, 0.12)';
const TRUNK_COLOR = '#6b5136';
const HIGHLIGHT_WHITE = '#ffffff';
const WALL_SHADE_COLOR = '#2c2a24';
const FENCE_MID_RAIL_FRACTION = 0.55;
const FENCE_POST_SPACING_M = 2.5;
const FENCE_MAX_POSTS = 18;
const SELECTION_STROKE = '#173a2c';
const WARNING_DASH = '5 4';
const SELECTION_DASH = '7 4';
const SCREEN_OFFSET_X = 4;
const SCREEN_OFFSET_Y = 5;

function screenPoint(transform: ViewTransform, point: Vec2, zM = 0): Vec2 {
  return worldToScreen(transform, projectPoint(point, zM));
}

function closedPath(points: Vec2[]): string {
  if (points.length === 0) return '';
  const body = points
    .map((p, index) => `${index === 0 ? 'M' : 'L'}${p.x.toFixed(2)} ${p.y.toFixed(2)}`)
    .join(' ');
  return `${body} Z`;
}

function boundsOf(points: Vec2[]): { minX: number; minY: number; maxX: number; maxY: number } {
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

function isLargeEnough(points: Vec2[]): boolean {
  if (points.length === 0) return false;
  const bounds = boundsOf(points);
  return Math.max(bounds.maxX - bounds.minX, bounds.maxY - bounds.minY) >= MIN_LABEL_FOOTPRINT_PX;
}

function labelNode(text: string, x: number, y: number): ReactNode {
  return (
    <text
      x={x}
      y={y}
      dy="0.35em"
      textAnchor="middle"
      fontFamily={FONT_SANS}
      fontSize={11.5}
      fontWeight={600}
      fill={PLOT_COLORS.ink}
      stroke="#ffffff"
      strokeWidth={LABEL_STROKE_PX}
      strokeLinejoin="round"
      paintOrder="stroke"
      pointerEvents="none"
    >
      {text}
    </text>
  );
}

type Outline =
  | { kind: 'path'; d: string }
  | { kind: 'line'; a: Vec2; b: Vec2 }
  | { kind: 'circle'; cx: number; cy: number; r: number };

function outlineElement(
  outline: Outline,
  key: string,
  stroke: string,
  width: number,
  dash: string,
): ReactNode {
  if (outline.kind === 'path') {
    return (
      <path
        key={key}
        d={outline.d}
        fill="none"
        stroke={stroke}
        strokeWidth={width}
        strokeDasharray={dash}
        strokeLinejoin="round"
        pointerEvents="none"
      />
    );
  }
  if (outline.kind === 'line') {
    return (
      <line
        key={key}
        x1={outline.a.x}
        y1={outline.a.y}
        x2={outline.b.x}
        y2={outline.b.y}
        stroke={stroke}
        strokeWidth={width}
        strokeDasharray={dash}
        strokeLinecap="round"
        pointerEvents="none"
      />
    );
  }
  return (
    <circle
      key={key}
      cx={outline.cx}
      cy={outline.cy}
      r={outline.r}
      fill="none"
      stroke={stroke}
      strokeWidth={width}
      strokeDasharray={dash}
      pointerEvents="none"
    />
  );
}

function crownCenterWorldZ(heightM: number, radiusM: number): number {
  // Lifts the crown so its top lands at heightM in the projected illustration.
  return Math.max(heightM - radiusM / HEIGHT_SCALE, 0);
}

interface RenderContext {
  transform: ViewTransform;
  heightCache: Map<string, number>;
}

function drawRectItem(
  item: RectItem,
  selected: boolean,
  ctx: RenderContext,
): { node: ReactNode; outline: Outline; label?: ReactNode } {
  const meta = ITEM_META[item.kind];
  const transform = ctx.transform;
  const footprintWorld = footprintPolygon(item);
  const groundScreen = footprintWorld.map((point) => worldToScreen(transform, projectGround(point)));

  if (item.kind === 'building') {
    const heightM = ctx.heightCache.get(item.id) ?? 0;
    const roofScreen = footprintWorld.map((point) => screenPoint(transform, point, heightM));
    const faces = visibleBuildingFaces(footprintWorld, heightM);
    const shadowScreen = groundScreen.map((point) => ({
      x: point.x + SCREEN_OFFSET_X,
      y: point.y + SCREEN_OFFSET_Y,
    }));
    const roofPath = closedPath(roofScreen);
    const centerWorld = polygonCentroid(footprintWorld);
    const roofCentre = screenPoint(transform, centerWorld, heightM);
    return {
      node: (
        <>
          <path d={closedPath(shadowScreen)} fill={SHADOW_FILL} />
          {faces.map((face) => {
            const groundA = worldToScreen(transform, face.groundA);
            const groundB = worldToScreen(transform, face.groundB);
            const roofA = worldToScreen(transform, face.roofA);
            const roofB = worldToScreen(transform, face.roofB);
            return (
              <path
                key={face.key}
                d={`M${groundA.x.toFixed(2)} ${groundA.y.toFixed(2)} L${groundB.x.toFixed(2)} ${groundB.y.toFixed(2)} L${roofB.x.toFixed(2)} ${roofB.y.toFixed(2)} L${roofA.x.toFixed(2)} ${roofA.y.toFixed(2)} Z`}
                fill={mixHex(meta.fill, WALL_SHADE_COLOR, face.tone === 0 ? 0.18 : 0.32)}
                stroke={meta.color}
                strokeWidth={1.25}
                strokeLinejoin="round"
              />
            );
          })}
          <path d={roofPath} fill={meta.fill} stroke={meta.color} strokeWidth={1.8} strokeLinejoin="round" />
        </>
      ),
      outline: { kind: 'path', d: roofPath },
      label:
        selected || isLargeEnough(roofScreen) ? labelNode(item.label, roofCentre.x, roofCentre.y) : undefined,
    };
  }

  const groundPath = closedPath(groundScreen);
  const centre = worldToScreen(
    transform,
    projectGround({ x: item.x, y: item.y }),
  );
  return {
    node: (
      <path
        d={groundPath}
        fill={meta.fill}
        stroke={meta.color}
        strokeWidth={1.75}
        strokeLinejoin="round"
      />
    ),
    outline: { kind: 'path', d: groundPath },
    label: selected || isLargeEnough(groundScreen) ? labelNode(item.label, centre.x, centre.y) : undefined,
  };
}

function drawCircleItem(
  item: CircleItem,
  selected: boolean,
  ctx: RenderContext,
): { node: ReactNode; outline: Outline; label?: ReactNode } {
  const meta = ITEM_META[item.kind];
  const transform = ctx.transform;
  const point = { x: item.x, y: item.y };
  const heightM = ctx.heightCache.get(item.id) ?? 0;
  const radiusM = item.diameterM / 2;
  const radiusPx = Math.max(item.kind === 'plant' ? 2 : 3, radiusM * transform.scale);
  const base = worldToScreen(transform, projectGround(point));
  const crownZ = crownCenterWorldZ(heightM, radiusM);
  const crown = screenPoint(transform, point, crownZ);
  const shadowRx = Math.max(radiusPx * 0.9, 2.5);
  const shadowRy = Math.max(radiusPx * 0.38, 1.4);
  const highlight = mixHex(meta.fill, HIGHLIGHT_WHITE, item.kind === 'tree' ? 0.28 : 0.32);

  if (item.kind === 'tree') {
    return {
      node: (
        <>
          <ellipse
            cx={base.x + SCREEN_OFFSET_X}
            cy={base.y + SCREEN_OFFSET_Y - 1}
            rx={shadowRx}
            ry={shadowRy}
            fill={SHADOW_FILL}
          />
          <line
            x1={base.x}
            y1={base.y}
            x2={crown.x}
            y2={crown.y + radiusPx * 0.3}
            stroke={TRUNK_COLOR}
            strokeWidth={Math.max(2, radiusPx * 0.24)}
            strokeLinecap="round"
          />
          <circle cx={crown.x} cy={crown.y} r={radiusPx} fill={meta.fill} stroke={meta.color} strokeWidth={1.75} />
          <circle
            cx={crown.x - radiusPx * 0.28}
            cy={crown.y - radiusPx * 0.3}
            r={Math.max(radiusPx * 0.38, 0.8)}
            fill={highlight}
            fillOpacity={0.7}
          />
        </>
      ),
      outline: { kind: 'circle', cx: crown.x, cy: crown.y, r: radiusPx + 3 },
      label: selected ? labelNode(item.label, crown.x, crown.y - radiusPx - 9) : undefined,
    };
  }

  return {
    node: (
      <>
        <ellipse
          cx={base.x + SCREEN_OFFSET_X * 0.7}
          cy={base.y + SCREEN_OFFSET_Y * 0.7}
          rx={shadowRx}
          ry={shadowRy}
          fill={SHADOW_FILL}
        />
        <circle cx={crown.x} cy={crown.y} r={radiusPx} fill={meta.fill} stroke={meta.color} strokeWidth={1.4} />
        <circle
          cx={crown.x - radiusPx * 0.26}
          cy={crown.y - radiusPx * 0.28}
          r={Math.max(radiusPx * 0.35, 0.6)}
          fill={highlight}
          fillOpacity={0.7}
        />
      </>
    ),
    outline: { kind: 'circle', cx: crown.x, cy: crown.y, r: radiusPx + 2.6 },
    label: selected ? labelNode(item.label, crown.x, crown.y - radiusPx - 8) : undefined,
  };
}

function drawFenceItem(
  item: LineItem,
  selected: boolean,
  ctx: RenderContext,
): { node: ReactNode; outline: Outline; label?: ReactNode } {
  const meta = ITEM_META[item.kind];
  const transform = ctx.transform;
  const [startWorld, endWorld] = fenceEndpoints(item);
  const groundStart = screenPoint(transform, startWorld, 0);
  const groundEnd = screenPoint(transform, endWorld, 0);
  const topStart = screenPoint(transform, startWorld, FENCE_HEIGHT_M);
  const topEnd = screenPoint(transform, endWorld, FENCE_HEIGHT_M);
  const midStart = screenPoint(transform, startWorld, FENCE_HEIGHT_M * FENCE_MID_RAIL_FRACTION);
  const midEnd = screenPoint(transform, endWorld, FENCE_HEIGHT_M * FENCE_MID_RAIL_FRACTION);
  const postCount = Math.max(
    2,
    Math.min(FENCE_MAX_POSTS, Math.round(item.lengthM / FENCE_POST_SPACING_M) + 1),
  );
  const posts: ReactNode[] = [];
  for (let i = 0; i < postCount; i += 1) {
    const t = postCount === 1 ? 0.5 : i / (postCount - 1);
    const point = {
      x: startWorld.x + (endWorld.x - startWorld.x) * t,
      y: startWorld.y + (endWorld.y - startWorld.y) * t,
    };
    const base = screenPoint(transform, point, 0);
    const top = screenPoint(transform, point, FENCE_HEIGHT_M);
    posts.push(
      <line
        key={`post-${i}`}
        x1={base.x}
        y1={base.y}
        x2={top.x}
        y2={top.y}
        stroke={meta.color}
        strokeWidth={1.9}
        strokeLinecap="round"
      />,
    );
  }
  const midPoint = {
    x: (topStart.x + topEnd.x) / 2,
    y: (topStart.y + topEnd.y) / 2 - 9,
  };
  return {
    node: (
      <>
        <line
          x1={groundStart.x + SCREEN_OFFSET_X}
          y1={groundStart.y + SCREEN_OFFSET_Y}
          x2={groundEnd.x + SCREEN_OFFSET_X}
          y2={groundEnd.y + SCREEN_OFFSET_Y}
          stroke={SHADOW_STROKE}
          strokeWidth={4}
          strokeLinecap="round"
        />
        {posts}
        <line
          x1={topStart.x}
          y1={topStart.y}
          x2={topEnd.x}
          y2={topEnd.y}
          stroke={meta.color}
          strokeWidth={2.4}
          strokeLinecap="round"
        />
        <line
          x1={midStart.x}
          y1={midStart.y}
          x2={midEnd.x}
          y2={midEnd.y}
          stroke={meta.color}
          strokeWidth={1.4}
          strokeLinecap="round"
          strokeOpacity={0.75}
        />
      </>
    ),
    outline: { kind: 'line', a: groundStart, b: groundEnd },
    label: selected ? labelNode(item.label, midPoint.x, midPoint.y) : undefined,
  };
}

/**
 * Illustrated 2.5D view of the same plot and items. Pure SVG in screen pixels, so it can
 * be shared by the live canvas and the exported image. No filters, shading or true 3D.
 */
export function PerspectiveScene({
  geometry,
  items,
  fit,
  unit,
  transform,
  selectedId = null,
  selectedIds,
  interactive = false,
  onItemPointerDown,
}: PerspectiveSceneProps) {
  const activeSelection = new Set(selectedIds ?? (selectedId ? [selectedId] : []));
  const plotGround = geometry.vertices.map((vertex) => worldToScreen(transform, projectGround(vertex)));
  const plotPath = closedPath(plotGround);
  const centroidScreen = worldToScreen(transform, projectGround(polygonCentroid(geometry.vertices)));

  const ascendingDepth = sortFarToNear(items, (item) => depthOf({ x: item.x, y: item.y }));
  const ctx: RenderContext = {
    transform,
    heightCache: new Map(
      ascendingDepth.map((item) => [item.id, itemHeightM(item, unit)] as const),
    ),
  };

  interface Drawing {
    id: string;
    group: ReactNode;
    outline: Outline;
    placement: PlacementStatus;
    selected: boolean;
  }

  const drawings: Drawing[] = ascendingDepth.map((item) => {
    const meta = ITEM_META[item.kind];
    const selected = activeSelection.has(item.id);
    const placement = fit.items[item.id]?.placement ?? 'inside';
    const { node, outline, label } =
      item.shape === 'line'
        ? drawFenceItem(item, selected, ctx)
        : item.shape === 'circle'
          ? drawCircleItem(item, selected, ctx)
          : drawRectItem(item, selected, ctx);
    const canDrag = interactive && Boolean(onItemPointerDown);
    let hitNode: ReactNode = null;
    if (canDrag) {
      if (item.shape === 'line') {
        const [worldStart, worldEnd] = fenceEndpoints(item);
        const a = worldToScreen(transform, projectGround(worldStart));
        const b = worldToScreen(transform, projectGround(worldEnd));
        hitNode = (
          <line x1={a.x} y1={a.y} x2={b.x} y2={b.y} stroke="transparent" strokeWidth={20} strokeLinecap="round" />
        );
      } else {
        const hitPath = closedPath(
          footprintPolygon(item).map((point) => worldToScreen(transform, projectGround(point))),
        );
        hitNode = (
          <path d={hitPath} fill="transparent" stroke="transparent" strokeWidth={18} strokeLinejoin="round" pointerEvents="all" />
        );
      }
    }
    const group = (
      <g
        key={item.id}
        data-item={item.id}
        onPointerDown={canDrag ? (event) => onItemPointerDown?.(event, item) : undefined}
        style={canDrag ? { cursor: item.locked ? 'pointer' : 'grab' } : undefined}
      >
        <title>{`${item.label} · ${meta.name}`}</title>
        {hitNode}
        {node}
        {label}
      </g>
    );
    return { id: item.id, group, outline, placement, selected };
  });

  return (
    <g>
      {/* Ground plane */}
      <path d={plotPath} fill={PLOT_COLORS.plotFill} stroke="none" />
      <path
        d={plotPath}
        fill="none"
        stroke={PLOT_COLORS.plotStroke}
        strokeWidth={2.4}
        strokeLinejoin="round"
      />

      {drawings.map((drawing) => drawing.group)}

      {/* Fit warnings stay visible above the illustration */}
      {drawings
        .filter((drawing) => drawing.placement !== 'inside')
        .map((drawing) =>
          outlineElement(drawing.outline, `warn-${drawing.id}`, PLOT_COLORS.danger, 2, WARNING_DASH),
        )}

      {/* Selection ring on top */}
      {drawings
        .filter((drawing) => drawing.selected)
        .map((drawing) =>
          outlineElement(drawing.outline, `select-${drawing.id}`, SELECTION_STROKE, 2.2, SELECTION_DASH),
        )}

      {/* Corner badges */}
      {plotGround.map((vertex, index) => {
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
    </g>
  );
}
