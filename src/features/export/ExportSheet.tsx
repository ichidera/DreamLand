import { DISCLAIMER_TEXT } from '../../domain/survey/disclaimer';
import type { PlotGeometry } from '../../domain/survey/traverse';
import {
  formatArea,
  formatAreaCompanion,
  formatLength,
  type LengthUnit,
} from '../../domain/units/units';
import type { FitSummary } from '../../domain/vision/fit';
import { ITEM_META, isLineItem, type VisionItem } from '../../domain/vision/types';
import { NorthArrow } from '../plot-view/NorthArrow';
import { PlotScene } from '../plot-view/PlotScene';
import { FONT_MONO, FONT_SANS, FONT_SERIF, PLOT_COLORS } from '../plot-view/plot-style';
import { PerspectiveScene } from '../plot-view/projection/PerspectiveScene';
import {
  createOrbitCamera,
  DEFAULT_CAMERA_ANGLES,
  fitPerspectiveView,
  type CameraAngles,
  type PlotViewMode,
} from '../plot-view/projection/project';
import { ScaleBar } from '../plot-view/ScaleBar';
import { fitView, translateView } from '../plot-view/view';

export const EXPORT_WIDTH = 1600;
export const EXPORT_HEIGHT = 1100;

const HEADER_HEIGHT = 150;
const FOOTER_TOP = 1000;
const SCENE_PADDING = 100;
const PERSPECTIVE_EXTRA_PADDING = 24;
const MARGIN_X = 56;
const LEGEND_MAX_ITEMS = 8;
const LEGEND_CHAR_WIDTH = 7.2;
const LEGEND_SWATCH_AND_GAP = 44;
const LEGEND_SWATCH_SIZE = 13;

export interface ExportSheetProps {
  plotName: string;
  geometry: PlotGeometry;
  items: VisionItem[];
  fit: FitSummary;
  unit: LengthUnit;
  dateLabel: string;
  viewMode?: PlotViewMode;
  cameraAngles?: CameraAngles;
  /** Shown when the plot outline was estimated from sides and area or a sketch. */
  shapeNote?: string | null;
}

function formatCoverage(pct: number): string {
  return `${Math.round(pct)}%`;
}

const ESTIMATE_BANNER = {
  x: MARGIN_X,
  y: 148,
  width: EXPORT_WIDTH - MARGIN_X * 2,
  height: 64,
  badgeX: MARGIN_X + 12,
  badgeY: 162,
  badgeWidth: 292,
  badgeHeight: 36,
} as const;
const ESTIMATE_NOTE_X = ESTIMATE_BANNER.x + ESTIMATE_BANNER.badgeWidth + 26;
const ESTIMATE_LINE_CHARS = 100;

function wrapEstimateNote(text: string): string[] {
  const words = text.trim().split(/\s+/);
  const lines: string[] = [];
  let line = '';
  for (const word of words) {
    if (line && line.length + 1 + word.length > ESTIMATE_LINE_CHARS) {
      lines.push(line);
      line = word;
    } else {
      line = line ? `${line} ${word}` : word;
    }
  }
  if (line) lines.push(line);
  return lines;
}

/**
 * A print-style 1600 × 1100 SVG sheet: header, scaled plan, item legend and the
 * mandatory disclaimer. Rasterised to PNG in the browser for sharing.
 */
export function ExportSheet({
  plotName,
  geometry,
  items,
  fit,
  unit,
  dateLabel,
  viewMode = 'flat',
  cameraAngles = DEFAULT_CAMERA_ANGLES,
  shapeNote = null,
}: ExportSheetProps) {
  const isPerspective = viewMode === 'perspective';
  const estimateLines = shapeNote ? wrapEstimateNote(shapeNote) : [];
  const estimateLineYs = estimateLines.length <= 1 ? [187] : [177, 199];
  const sceneHeight = FOOTER_TOP - HEADER_HEIGHT;
  const camera = createOrbitCamera(geometry.vertices, cameraAngles);
  const flatTransform = translateView(
    fitView(geometry.vertices, EXPORT_WIDTH, sceneHeight, SCENE_PADDING),
    0,
    HEADER_HEIGHT,
  );
  const perspectiveTransform = translateView(
    fitPerspectiveView(
      geometry.vertices,
      camera,
      EXPORT_WIDTH,
      sceneHeight,
      SCENE_PADDING + PERSPECTIVE_EXTRA_PADDING,
    ),
    0,
    HEADER_HEIGHT,
  );
  const transform = isPerspective ? perspectiveTransform : flatTransform;
  const subtitleParts = [
    formatArea(geometry.areaM2, unit),
    formatAreaCompanion(geometry.areaM2, unit),
    `${formatCoverage(fit.coveragePct)} covered by your vision`,
    isPerspective ? '3D illustration (not to scale)' : 'Flat plan to scale',
  ];

  // Lay the legend out left to right; stop when it runs out of room.
  let legendX = MARGIN_X;
  const legend: Array<{
    key: string;
    x: number;
    text: string;
    color: string;
    fill: string;
    line: boolean;
  }> = [];
  const legendRightLimit = EXPORT_WIDTH - MARGIN_X;
  for (let index = 0; index < items.length; index += 1) {
    const item = items[index];
    const meta = ITEM_META[item.kind];
    const itemFit = fit.items[item.id];
    const line = isLineItem(item);
    const text = line
      ? `${item.label} · ${formatLength(itemFit?.lineLengthM ?? item.lengthM, unit)} long`
      : `${item.label} · ${formatArea(itemFit?.insideAreaM2 ?? 0, unit, 1)}`;
    const width = LEGEND_SWATCH_AND_GAP + text.length * LEGEND_CHAR_WIDTH;
    const isLastChance = index === LEGEND_MAX_ITEMS - 1 && items.length > LEGEND_MAX_ITEMS;
    if (legendX + width > legendRightLimit - (isLastChance ? 90 : 0)) break;
    legend.push({ key: item.id, x: legendX, text, color: meta.color, fill: meta.fill, line });
    legendX += width;
  }
  const hiddenLegendCount = items.length - legend.length;

  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      width={EXPORT_WIDTH}
      height={EXPORT_HEIGHT}
      viewBox={`0 0 ${EXPORT_WIDTH} ${EXPORT_HEIGHT}`}
      fontFamily={FONT_SANS}
    >
      <rect width={EXPORT_WIDTH} height={EXPORT_HEIGHT} fill="#f7f4ec" />
      <rect width={EXPORT_WIDTH} height={8} fill={PLOT_COLORS.plotStroke} />

      {/* Header */}
      <text x={MARGIN_X} y={60} fontFamily={FONT_SERIF} fontSize={28} fontWeight={700} fill={PLOT_COLORS.plotStroke}>
        DreamLand
      </text>
      <text
        x={EXPORT_WIDTH - MARGIN_X}
        y={58}
        textAnchor="end"
        fontFamily={FONT_MONO}
        fontSize={14}
        fill={PLOT_COLORS.muted}
      >
        {dateLabel}
      </text>
      <text x={MARGIN_X} y={110} fontFamily={FONT_SERIF} fontSize={40} fontWeight={700} fill={PLOT_COLORS.ink}>
        {plotName}
      </text>
      <text x={MARGIN_X} y={138} fontSize={16} fill={PLOT_COLORS.muted}>
        {subtitleParts.join('  ·  ')}
      </text>
      {shapeNote && (
        <g data-testid="export-estimate-banner">
          <rect
            x={ESTIMATE_BANNER.x}
            y={ESTIMATE_BANNER.y}
            width={ESTIMATE_BANNER.width}
            height={ESTIMATE_BANNER.height}
            rx={8}
            fill="#fdf3df"
            stroke="#9a5a12"
            strokeWidth={2.5}
          />
          <rect
            x={ESTIMATE_BANNER.badgeX}
            y={ESTIMATE_BANNER.badgeY}
            width={ESTIMATE_BANNER.badgeWidth}
            height={ESTIMATE_BANNER.badgeHeight}
            rx={5}
            fill="#7a4a16"
          />
          <text
            x={ESTIMATE_BANNER.badgeX + ESTIMATE_BANNER.badgeWidth / 2}
            y={ESTIMATE_BANNER.badgeY + 24}
            textAnchor="middle"
            fontSize={15.5}
            fontWeight={800}
            letterSpacing="0.4"
            fill="#fff9ee"
          >
            ESTIMATE — NOT SURVEYED
          </text>
          <text x={ESTIMATE_NOTE_X} fontSize={16.5} fontWeight={700} fill="#5d3c11">
            {estimateLines.map((line, index) => (
              <tspan
                key={`${index}-${line}`}
                x={ESTIMATE_NOTE_X}
                y={estimateLineYs[index] ?? estimateLineYs[estimateLineYs.length - 1]}
              >
                {line}
              </tspan>
            ))}
          </text>
        </g>
      )}

      {/* Plan */}
      {isPerspective ? (
        <PerspectiveScene
          geometry={geometry}
          items={items}
          fit={fit}
          unit={unit}
          transform={transform}
          camera={camera}
          selectedId={null}
        />
      ) : (
        <PlotScene
          geometry={geometry}
          items={items}
          fit={fit}
          unit={unit}
          transform={transform}
          showEdgeLabels
          selectedId={null}
          idPrefix="export"
        />
      )}
      {isPerspective ? (
        <text x={MARGIN_X} y={FOOTER_TOP - 22} fontSize={12.5} fill={PLOT_COLORS.muted}>
          3D view is an illustration only — Illustration, not to scale — switch to Flat for scale, bearings
          and distances.
        </text>
      ) : (
        <>
          <ScaleBar x={MARGIN_X} y={FOOTER_TOP - 26} scalePxPerMetre={transform.scale} unit={unit} />
          <NorthArrow
            x={EXPORT_WIDTH - MARGIN_X - 22}
            y={HEADER_HEIGHT + (shapeNote ? 108 : 46)}
          />
        </>
      )}

      {/* Footer */}
      <line x1={MARGIN_X} y1={FOOTER_TOP} x2={EXPORT_WIDTH - MARGIN_X} y2={FOOTER_TOP} stroke="#d9d4c5" strokeWidth={1.5} />

      {items.length === 0 ? (
        <text x={MARGIN_X} y={FOOTER_TOP + 36} fontSize={14} fill={PLOT_COLORS.muted}>
          No items placed yet — just the plot.
        </text>
      ) : (
        legend.map((entry) => (
          <g key={entry.key}>
            {entry.line ? (
              <>
                <line
                  x1={entry.x}
                  y1={FOOTER_TOP + 31}
                  x2={entry.x + LEGEND_SWATCH_SIZE}
                  y2={FOOTER_TOP + 31}
                  stroke={entry.color}
                  strokeWidth={2.4}
                  strokeLinecap="round"
                />
                <line
                  x1={entry.x + 3}
                  y1={FOOTER_TOP + 26.5}
                  x2={entry.x + 3}
                  y2={FOOTER_TOP + 35.5}
                  stroke={entry.color}
                  strokeWidth={1.8}
                  strokeLinecap="round"
                />
                <line
                  x1={entry.x + 10}
                  y1={FOOTER_TOP + 26.5}
                  x2={entry.x + 10}
                  y2={FOOTER_TOP + 35.5}
                  stroke={entry.color}
                  strokeWidth={1.8}
                  strokeLinecap="round"
                />
              </>
            ) : (
              <rect
                x={entry.x}
                y={FOOTER_TOP + 24}
                width={LEGEND_SWATCH_SIZE}
                height={LEGEND_SWATCH_SIZE}
                rx={3}
                fill={entry.fill}
                stroke={entry.color}
                strokeWidth={1.5}
              />
            )}
            <text x={entry.x + 20} y={FOOTER_TOP + 35} fontSize={13.5} fill={PLOT_COLORS.ink}>
              {entry.text}
            </text>
          </g>
        ))
      )}
      {hiddenLegendCount > 0 && (
        <text x={EXPORT_WIDTH - MARGIN_X} y={FOOTER_TOP + 35} textAnchor="end" fontSize={13} fill={PLOT_COLORS.muted}>
          + {hiddenLegendCount} more
        </text>
      )}

      <text x={EXPORT_WIDTH / 2} y={FOOTER_TOP + 76} textAnchor="middle" fontSize={15.5} fontWeight={600} fill="#3b4a42">
        {DISCLAIMER_TEXT}
      </text>
    </svg>
  );
}
