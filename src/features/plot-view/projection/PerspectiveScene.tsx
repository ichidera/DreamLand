import type { PointerEvent as ReactPointerEvent, ReactNode } from 'react';
import { polygonCentroid } from '../../../domain/geometry/polygon';
import type { Vec2 } from '../../../domain/geometry/vec';
import { cornerLabel } from '../../../domain/survey/labels';
import type { PlotGeometry } from '../../../domain/survey/traverse';
import type { LengthUnit } from '../../../domain/units/units';
import {
  ROOF_SWATCH_BY_ID,
  WALL_SWATCH_BY_ID,
  resolveBuildingStyle,
} from '../../../domain/vision/building-style';
import { buildingOpenings, openingWorldCorners } from '../../../domain/vision/facade';
import type { FitSummary, PlacementStatus } from '../../../domain/vision/fit';
import { fenceEndpoints, footprintPolygon } from '../../../domain/vision/footprint';
import { buildingRoofGeometry } from '../../../domain/vision/roof';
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
import { visibleBuildingFaces, visibleRoofFaces } from './faces';
import {
  depthOf,
  projectGround,
  projectedScaleAt,
  projectWorld,
  type OrbitCamera,
  type Vec3,
} from './project';
import { buildingShadowPolygon, roofShadowPolygon, shadowOffset, sunExposure } from './shadows';
import { sortFarToNear } from './sort';

export interface PerspectiveSceneProps {
  geometry: PlotGeometry;
  items: VisionItem[];
  fit: FitSummary;
  unit: LengthUnit;
  transform: ViewTransform;
  camera: OrbitCamera;
  selectedId?: string | null;
  selectedIds?: string[];
  interactive?: boolean;
  onItemPointerDown?: (event: ReactPointerEvent<SVGGElement>, item: VisionItem) => void;
}

const CORNER_BADGE_OFFSET_PX = 15;
const MIN_LABEL_FOOTPRINT_PX = 26;
const LABEL_STROKE_PX = 3.5;
const SHADOW_FILL = 'rgba(21, 45, 33, 0.13)';
const SHADOW_STROKE = 'rgba(21, 45, 33, 0.13)';
const SHADOW_CIRCLE_SEGMENTS = 18;
const TRUNK_COLOR = '#6b5136';
const HIGHLIGHT_WHITE = '#ffffff';
const WALL_SHADE_COLOR = '#2c2a24';
const ROOF_SHADE_COLOR = '#221d19';
const WALL_SHADE_MIN = 0.12;
const WALL_SHADE_RANGE = 0.24;
const ROOF_SHADE_MIN = 0.08;
const ROOF_SHADE_RANGE = 0.34;
const WALL_OUTLINE_MIX = 0.5;
const ROOF_OUTLINE_MIX = 0.55;
const ROOF_HIGHLIGHT_MIX = 0.1;
const FLAT_ROOF_INSET_SCALE = 0.86;
const FLAT_ROOF_INSET_OPACITY = 0.55;
const FLAT_ROOF_INSET_WIDTH_PX = 1;
const ROOF_STROKE_WIDTH_PX = 1.6;
const GABLE_STROKE_WIDTH_PX = 1.25;
const WINDOW_FILL = '#dce9eb';
const WINDOW_STROKE = '#3b4c4a';
const WINDOW_STROKE_WIDTH_PX = 1.15;
const DOOR_FILL = '#754b38';
const DOOR_STROKE = '#3b281e';
const DOOR_STROKE_WIDTH_PX = 1.25;
const FENCE_MID_RAIL_FRACTION = 0.55;
const FENCE_POST_SPACING_M = 2.5;
const FENCE_MAX_POSTS = 18;
const FENCE_LABEL_OFFSET_PX = 9;
const SELECTION_STROKE = '#173a2c';
const WARNING_DASH = '5 4';
const SELECTION_DASH = '7 4';
const MIN_TREE_RADIUS_PX = 2.5;
const MIN_PLANT_RADIUS_PX = 1.8;
const MIN_TREE_VERTICAL_PX = 2.4;
const MIN_PLANT_VERTICAL_PX = 1.6;
const TREE_TRUNK_RADIUS_RATIO = 0.28;
const MIN_TRUNK_WIDTH_PX = 1.6;
const MAX_TRUNK_WIDTH_PX = 7;
const TREE_SHADOW_RADIUS_RATIO = 1.05;
const PLANT_SHADOW_RADIUS_RATIO = 1.1;
const TREE_SHADOW_HEIGHT_RATIO = 0.85;
const CANOPY_VERTICAL_RATIO = 0.5;

function screenPoint(transform: ViewTransform, camera: OrbitCamera, point: Vec3): Vec2 {
  return worldToScreen(transform, projectWorld(camera, point));
}

function screenGround(transform: ViewTransform, camera: OrbitCamera, point: Vec2): Vec2 {
  return worldToScreen(transform, projectGround(camera, point));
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
  | { kind: 'ellipse'; cx: number; cy: number; rx: number; ry: number };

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
    <ellipse
      key={key}
      cx={outline.cx}
      cy={outline.cy}
      rx={outline.rx}
      ry={outline.ry}
      fill="none"
      stroke={stroke}
      strokeWidth={width}
      strokeDasharray={dash}
      pointerEvents="none"
    />
  );
}

function groundCirclePoints(center: Vec2, radiusM: number, segments: number): Vec2[] {
  const points: Vec2[] = [];
  for (let index = 0; index < segments; index += 1) {
    const angle = (index / segments) * Math.PI * 2;
    points.push({
      x: center.x + radiusM * Math.cos(angle),
      y: center.y + radiusM * Math.sin(angle),
    });
  }
  return points;
}

interface RenderContext {
  transform: ViewTransform;
  camera: OrbitCamera;
  heightCache: Map<string, number>;
}

function drawStyledBuilding(
  item: RectItem,
  heightM: number,
  selected: boolean,
  ctx: RenderContext,
): { node: ReactNode; outline: Outline; label?: ReactNode } {
  const { transform, camera } = ctx;
  const style = resolveBuildingStyle(item.style);
  const footprintWorld = footprintPolygon(item);
  const groundScreen = footprintWorld.map((point) => screenGround(transform, camera, point));
  const roofGeometry = buildingRoofGeometry(footprintWorld, heightM, item.style);
  const wallSwatch = WALL_SWATCH_BY_ID[style.wallColor];
  const roofSwatch = ROOF_SWATCH_BY_ID[style.roofColor];
  const wallStroke = mixHex(wallSwatch.hex, WALL_SHADE_COLOR, WALL_OUTLINE_MIX);
  const roofStroke = mixHex(roofSwatch.hex, ROOF_SHADE_COLOR, ROOF_OUTLINE_MIX);
  const shadowPath = closedPath(
    roofShadowPolygon(footprintWorld, roofGeometry).map((point) =>
      screenGround(transform, camera, point),
    ),
  );
  const wallFaces = visibleBuildingFaces(footprintWorld, heightM, camera);
  const visibleWallIndices = new Set(wallFaces.map((face) => face.wallIndex));
  const roofFaces = visibleRoofFaces(roofGeometry.faces, camera);

  const wallNodes = wallFaces.map((face) => {
    const shade = WALL_SHADE_MIN + (1 - face.exposure) * WALL_SHADE_RANGE;
    const points = [
      screenGround(transform, camera, face.groundA),
      screenGround(transform, camera, face.groundB),
      screenPoint(transform, camera, face.roofB),
      screenPoint(transform, camera, face.roofA),
    ];
    return (
      <path
        key={face.key}
        d={closedPath(points)}
        fill={mixHex(wallSwatch.hex, WALL_SHADE_COLOR, shade)}
        stroke={wallStroke}
        strokeWidth={1.25}
        strokeLinejoin="round"
      />
    );
  });

  const openingNodes = (style.windows ? buildingOpenings(footprintWorld, heightM, true) : [])
    .filter((opening) => visibleWallIndices.has(opening.wallIndex))
    .map((opening) => {
      const corners = openingWorldCorners(footprintWorld, opening);
      if (corners.length < 4) return null;
      const isDoor = opening.kind === 'door';
      return (
        <path
          key={opening.key}
          data-opening={opening.kind}
          d={closedPath(corners.map((point) => screenPoint(transform, camera, point)))}
          fill={isDoor ? DOOR_FILL : WINDOW_FILL}
          stroke={isDoor ? DOOR_STROKE : WINDOW_STROKE}
          strokeWidth={isDoor ? DOOR_STROKE_WIDTH_PX : WINDOW_STROKE_WIDTH_PX}
          strokeLinejoin="round"
        />
      );
    });

  const roofNodes = roofFaces.map((face) => {
    const isGable = face.kind === 'gable';
    const baseColor = isGable ? wallSwatch.hex : roofSwatch.hex;
    const shadeColor = isGable ? WALL_SHADE_COLOR : ROOF_SHADE_COLOR;
    const shade = isGable
      ? WALL_SHADE_MIN + (1 - sunExposure(face.normal)) * WALL_SHADE_RANGE
      : ROOF_SHADE_MIN + (1 - sunExposure(face.normal)) * ROOF_SHADE_RANGE;
    return (
      <path
        key={face.key}
        data-roof-face={face.kind}
        d={closedPath(
          face.vertices.map((point) => screenPoint(transform, camera, point)),
        )}
        fill={mixHex(baseColor, shadeColor, shade)}
        stroke={isGable ? wallStroke : roofStroke}
        strokeWidth={isGable ? GABLE_STROKE_WIDTH_PX : ROOF_STROKE_WIDTH_PX}
        strokeLinejoin="round"
      />
    );
  });

  const flatInsetPath =
    style.roof === 'flat'
      ? closedPath(
          (() => {
            const centre = polygonCentroid(footprintWorld);
            return footprintWorld.map((point) =>
              screenPoint(transform, camera, {
                x: centre.x + (point.x - centre.x) * FLAT_ROOF_INSET_SCALE,
                y: centre.y + (point.y - centre.y) * FLAT_ROOF_INSET_SCALE,
                z: heightM,
              }),
            );
          })(),
        )
      : null;

  const centreWorld = polygonCentroid(footprintWorld);
  const roofCentre = screenPoint(transform, camera, {
    x: centreWorld.x,
    y: centreWorld.y,
    z: roofGeometry.topHeightM,
  });
  const labelFootprint = footprintWorld.map((point) =>
    screenPoint(transform, camera, { x: point.x, y: point.y, z: roofGeometry.topHeightM }),
  );

  return {
    node: (
      <>
        <path d={shadowPath} fill={SHADOW_FILL} />
        {wallNodes}
        {openingNodes}
        {roofNodes}
        {flatInsetPath && (
          <path
            data-flat-roof-inset="true"
            d={flatInsetPath}
            fill="none"
            stroke={roofStroke}
            strokeWidth={FLAT_ROOF_INSET_WIDTH_PX}
            strokeOpacity={FLAT_ROOF_INSET_OPACITY}
            strokeLinejoin="round"
            pointerEvents="none"
          />
        )}
      </>
    ),
    outline: { kind: 'path', d: closedPath(groundScreen) },
    label:
      selected || isLargeEnough(labelFootprint)
        ? labelNode(item.label, roofCentre.x, roofCentre.y)
        : undefined,
  };
}

function drawRectItem(
  item: RectItem,
  selected: boolean,
  ctx: RenderContext,
): { node: ReactNode; outline: Outline; label?: ReactNode } {
  const meta = ITEM_META[item.kind];
  const { transform, camera } = ctx;
  const footprintWorld = footprintPolygon(item);
  const groundScreen = footprintWorld.map((point) => screenGround(transform, camera, point));

  if (item.kind === 'building') {
    const heightM = ctx.heightCache.get(item.id) ?? 0;
    if (item.style) return drawStyledBuilding(item, heightM, selected, ctx);
    const roofScreen = footprintWorld.map((point) =>
      screenPoint(transform, camera, { x: point.x, y: point.y, z: heightM }),
    );
    const faces = visibleBuildingFaces(footprintWorld, heightM, camera);
    const shadowPath = closedPath(
      buildingShadowPolygon(footprintWorld, heightM).map((point) =>
        screenGround(transform, camera, point),
      ),
    );
    const roofPath = closedPath(roofScreen);
    const roofFill = mixHex(meta.fill, HIGHLIGHT_WHITE, ROOF_HIGHLIGHT_MIX);
    const centerWorld = polygonCentroid(footprintWorld);
    const roofCentre = screenPoint(transform, camera, {
      x: centerWorld.x,
      y: centerWorld.y,
      z: heightM,
    });
    return {
      node: (
        <>
          <path d={shadowPath} fill={SHADOW_FILL} />
          {faces.map((face) => {
            const groundA = screenGround(transform, camera, face.groundA);
            const groundB = screenGround(transform, camera, face.groundB);
            const roofA = screenPoint(transform, camera, face.roofA);
            const roofB = screenPoint(transform, camera, face.roofB);
            const shade = WALL_SHADE_MIN + (1 - face.exposure) * WALL_SHADE_RANGE;
            return (
              <path
                key={face.key}
                d={closedPath([groundA, groundB, roofB, roofA])}
                fill={mixHex(meta.fill, WALL_SHADE_COLOR, shade)}
                stroke={meta.color}
                strokeWidth={1.25}
                strokeLinejoin="round"
              />
            );
          })}
          <path d={roofPath} fill={roofFill} stroke={meta.color} strokeWidth={1.8} strokeLinejoin="round" />
        </>
      ),
      outline: { kind: 'path', d: roofPath },
      label:
        selected || isLargeEnough(roofScreen)
          ? labelNode(item.label, roofCentre.x, roofCentre.y)
          : undefined,
    };
  }

  const groundPath = closedPath(groundScreen);
  const centre = screenGround(transform, camera, { x: item.x, y: item.y });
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
    label:
      selected || isLargeEnough(groundScreen)
        ? labelNode(item.label, centre.x, centre.y)
        : undefined,
  };
}

function drawCircleItem(
  item: CircleItem,
  selected: boolean,
  ctx: RenderContext,
): { node: ReactNode; outline: Outline; label?: ReactNode } {
  const meta = ITEM_META[item.kind];
  const { transform, camera } = ctx;
  const heightM = ctx.heightCache.get(item.id) ?? 0;
  const radiusM = item.diameterM / 2;
  const verticalRadiusM = Math.min(radiusM, heightM * CANOPY_VERTICAL_RATIO);
  const crownCenterZ = heightM - verticalRadiusM;
  const crownCentreWorld: Vec3 = { x: item.x, y: item.y, z: crownCenterZ };
  const crown = screenPoint(transform, camera, crownCentreWorld);
  const pixelsPerMetre = transform.scale * projectedScaleAt(camera, crownCentreWorld);
  const minRadiusPx = item.kind === 'tree' ? MIN_TREE_RADIUS_PX : MIN_PLANT_RADIUS_PX;
  const minVerticalPx =
    item.kind === 'tree' ? MIN_TREE_VERTICAL_PX : MIN_PLANT_VERTICAL_PX;
  // Silhouette support of a horizontal/vertical ellipsoid along camera-up.
  const upHorizontal = Math.hypot(camera.up.x, camera.up.y);
  const silhouetteVerticalRadiusM = Math.hypot(
    radiusM * upHorizontal,
    verticalRadiusM * camera.up.z,
  );
  const cx = crown.x;
  const cy = crown.y;
  const rx = Math.max(minRadiusPx, radiusM * pixelsPerMetre);
  const ry = Math.max(minVerticalPx, silhouetteVerticalRadiusM * pixelsPerMetre);
  const highlight = mixHex(meta.fill, HIGHLIGHT_WHITE, item.kind === 'tree' ? 0.28 : 0.32);

  const shadowDrift = shadowOffset(crownCenterZ * TREE_SHADOW_HEIGHT_RATIO);
  const shadowCenter = { x: item.x + shadowDrift.x, y: item.y + shadowDrift.y };
  const shadowRadius =
    radiusM * (item.kind === 'tree' ? TREE_SHADOW_RADIUS_RATIO : PLANT_SHADOW_RADIUS_RATIO);
  const shadowPath = closedPath(
    groundCirclePoints(shadowCenter, shadowRadius, SHADOW_CIRCLE_SEGMENTS).map((point) =>
      screenGround(transform, camera, point),
    ),
  );
  const base = screenGround(transform, camera, { x: item.x, y: item.y });
  const trunkWidth = Math.max(
    MIN_TRUNK_WIDTH_PX,
    Math.min(
      MAX_TRUNK_WIDTH_PX,
      radiusM *
        TREE_TRUNK_RADIUS_RATIO *
        transform.scale *
        projectedScaleAt(camera, { x: item.x, y: item.y, z: 0 }),
    ),
  );
  const highlightRx = Math.max(rx * 0.36, 0.7);
  const highlightRy = Math.max(ry * 0.34, 0.5);

  const node = (
    <>
      <path d={shadowPath} fill={SHADOW_FILL} />
      {item.kind === 'tree' && (
        <line
          x1={base.x}
          y1={base.y}
          x2={crown.x}
          y2={crown.y}
          stroke={TRUNK_COLOR}
          strokeWidth={trunkWidth}
          strokeLinecap="round"
        />
      )}
      <ellipse
        cx={cx}
        cy={cy}
        rx={rx}
        ry={ry}
        fill={meta.fill}
        stroke={meta.color}
        strokeWidth={item.kind === 'tree' ? 1.75 : 1.4}
      />
      <ellipse
        cx={cx - rx * 0.28}
        cy={cy - ry * 0.3}
        rx={highlightRx}
        ry={highlightRy}
        fill={highlight}
        fillOpacity={0.7}
      />
    </>
  );
  return {
    node,
    outline: { kind: 'ellipse', cx, cy, rx: rx + 3, ry: ry + 3 },
    label: selected ? labelNode(item.label, cx, cy - ry - 9) : undefined,
  };
}

function drawFenceItem(
  item: LineItem,
  selected: boolean,
  ctx: RenderContext,
): { node: ReactNode; outline: Outline; label?: ReactNode } {
  const meta = ITEM_META[item.kind];
  const { transform, camera } = ctx;
  const [startWorld, endWorld] = fenceEndpoints(item);
  const groundStart = screenGround(transform, camera, startWorld);
  const groundEnd = screenGround(transform, camera, endWorld);
  const topStart = screenPoint(transform, camera, {
    x: startWorld.x,
    y: startWorld.y,
    z: FENCE_HEIGHT_M,
  });
  const topEnd = screenPoint(transform, camera, {
    x: endWorld.x,
    y: endWorld.y,
    z: FENCE_HEIGHT_M,
  });
  const midStart = screenPoint(transform, camera, {
    x: startWorld.x,
    y: startWorld.y,
    z: FENCE_HEIGHT_M * FENCE_MID_RAIL_FRACTION,
  });
  const midEnd = screenPoint(transform, camera, {
    x: endWorld.x,
    y: endWorld.y,
    z: FENCE_HEIGHT_M * FENCE_MID_RAIL_FRACTION,
  });
  const fenceShadow = shadowOffset(FENCE_HEIGHT_M);
  const shadowStart = screenGround(transform, camera, {
    x: startWorld.x + fenceShadow.x,
    y: startWorld.y + fenceShadow.y,
  });
  const shadowEnd = screenGround(transform, camera, {
    x: endWorld.x + fenceShadow.x,
    y: endWorld.y + fenceShadow.y,
  });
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
    const base = screenGround(transform, camera, point);
    const top = screenPoint(transform, camera, { x: point.x, y: point.y, z: FENCE_HEIGHT_M });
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
    y: (topStart.y + topEnd.y) / 2 - FENCE_LABEL_OFFSET_PX,
  };
  return {
    node: (
      <>
        <line
          x1={shadowStart.x}
          y1={shadowStart.y}
          x2={shadowEnd.x}
          y2={shadowEnd.y}
          stroke={SHADOW_STROKE}
          strokeWidth={3.5}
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
 * 3D perspective illustration of the same plot and items. Pure SVG in screen pixels,
 * rendered with a lightweight custom orbit camera so it can be shared by the live
 * canvas, exported images and print sheets without a 3D engine dependency.
 */
export function PerspectiveScene({
  geometry,
  items,
  fit,
  unit,
  transform,
  camera,
  selectedId = null,
  selectedIds,
  interactive = false,
  onItemPointerDown,
}: PerspectiveSceneProps) {
  const activeSelection = new Set(selectedIds ?? (selectedId ? [selectedId] : []));
  const plotGround = geometry.vertices.map((vertex) => screenGround(transform, camera, vertex));
  const plotPath = closedPath(plotGround);
  const centroidScreen = screenGround(transform, camera, polygonCentroid(geometry.vertices));

  const ascendingDepth = sortFarToNear(items, (item) => depthOf(camera, { x: item.x, y: item.y }));
  const ctx: RenderContext = {
    transform,
    camera,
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
        const a = screenGround(transform, camera, worldStart);
        const b = screenGround(transform, camera, worldEnd);
        hitNode = (
          <line
            x1={a.x}
            y1={a.y}
            x2={b.x}
            y2={b.y}
            stroke="transparent"
            strokeWidth={20}
            strokeLinecap="round"
          />
        );
      } else {
        const hitPath = closedPath(
          footprintPolygon(item).map((point) => screenGround(transform, camera, point)),
        );
        hitNode = (
          <path
            d={hitPath}
            fill="transparent"
            stroke="transparent"
            strokeWidth={18}
            strokeLinejoin="round"
            pointerEvents="all"
          />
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
