import { DISCLAIMER_TEXT } from '../../domain/survey/disclaimer';
import type { PlotGeometry } from '../../domain/survey/traverse';
import {
  formatArea,
  formatAreaCompanion,
  type LengthUnit,
} from '../../domain/units/units';
import type { FitSummary } from '../../domain/vision/fit';
import { ITEM_META, type VisionItem } from '../../domain/vision/types';
import { NorthArrow } from '../plot-view/NorthArrow';
import { PlotScene } from '../plot-view/PlotScene';
import { FONT_MONO, FONT_SANS, FONT_SERIF, PLOT_COLORS } from '../plot-view/plot-style';
import { ScaleBar } from '../plot-view/ScaleBar';
import { fitView, translateView } from '../plot-view/view';

export const EXPORT_WIDTH = 1600;
export const EXPORT_HEIGHT = 1100;

const HEADER_HEIGHT = 150;
const FOOTER_TOP = 1000;
const SCENE_PADDING = 100;
const MARGIN_X = 56;
const LEGEND_MAX_ITEMS = 7;
const LEGEND_CHAR_WIDTH = 7.2;
const LEGEND_SWATCH_AND_GAP = 44;

export interface ExportSheetProps {
  plotName: string;
  geometry: PlotGeometry;
  items: VisionItem[];
  fit: FitSummary;
  unit: LengthUnit;
  dateLabel: string;
}

function formatCoverage(pct: number): string {
  return `${Math.round(pct)}%`;
}

/**
 * A print-style 1600 × 1100 SVG sheet: header, scaled plan, item legend and the
 * mandatory disclaimer. Rasterised to PNG in the browser for sharing.
 */
export function ExportSheet({ plotName, geometry, items, fit, unit, dateLabel }: ExportSheetProps) {
  const sceneHeight = FOOTER_TOP - HEADER_HEIGHT;
  const transform = translateView(
    fitView(geometry.vertices, EXPORT_WIDTH, sceneHeight, SCENE_PADDING),
    0,
    HEADER_HEIGHT,
  );
  const subtitleParts = [
    formatArea(geometry.areaM2, unit),
    formatAreaCompanion(geometry.areaM2, unit),
    `${formatCoverage(fit.coveragePct)} covered by your vision`,
  ];

  // Lay the legend out left to right; stop when it runs out of room.
  let legendX = MARGIN_X;
  const legend: Array<{ key: string; x: number; text: string; color: string; fill: string }> = [];
  const legendRightLimit = EXPORT_WIDTH - MARGIN_X;
  for (let index = 0; index < items.length; index += 1) {
    const item = items[index];
    const meta = ITEM_META[item.kind];
    const area = fit.items[item.id]?.insideAreaM2 ?? 0;
    const text = `${item.label} · ${formatArea(area, unit, 1)}`;
    const width = LEGEND_SWATCH_AND_GAP + text.length * LEGEND_CHAR_WIDTH;
    const isLastChance = index === LEGEND_MAX_ITEMS - 1 && items.length > LEGEND_MAX_ITEMS;
    if (legendX + width > legendRightLimit - (isLastChance ? 90 : 0)) break;
    legend.push({ key: item.id, x: legendX, text, color: meta.color, fill: meta.fill });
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

      {/* Plan */}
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
      <ScaleBar x={MARGIN_X} y={FOOTER_TOP - 26} scalePxPerMetre={transform.scale} unit={unit} />
      <NorthArrow x={EXPORT_WIDTH - MARGIN_X - 22} y={HEADER_HEIGHT + 46} />

      {/* Footer */}
      <line x1={MARGIN_X} y1={FOOTER_TOP} x2={EXPORT_WIDTH - MARGIN_X} y2={FOOTER_TOP} stroke="#d9d4c5" strokeWidth={1.5} />

      {items.length === 0 ? (
        <text x={MARGIN_X} y={FOOTER_TOP + 36} fontSize={14} fill={PLOT_COLORS.muted}>
          No items placed yet — just the plot.
        </text>
      ) : (
        legend.map((entry) => (
          <g key={entry.key}>
            <rect x={entry.x} y={FOOTER_TOP + 24} width={13} height={13} rx={3} fill={entry.fill} stroke={entry.color} strokeWidth={1.5} />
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
