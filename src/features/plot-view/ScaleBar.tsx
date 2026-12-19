import type { LengthUnit } from '../../domain/units/units';
import { FONT_SANS, PLOT_COLORS } from './plot-style';
import { niceScaleBar } from './scale';

interface ScaleBarProps {
  /** Left edge in the parent SVG's pixels. */
  x: number;
  /** Bottom edge in the parent SVG's pixels. */
  y: number;
  scalePxPerMetre: number;
  unit: LengthUnit;
}

const BAR_HEIGHT = 36;
const BAR_PADDING = 14;

/** Truthful scale bar drawn in the parent SVG's pixel space. */
export function ScaleBar({ x, y, scalePxPerMetre, unit }: ScaleBarProps) {
  const spec = niceScaleBar(scalePxPerMetre, unit);
  const top = y - BAR_HEIGHT;
  const startX = x + BAR_PADDING;
  const endX = startX + spec.lengthPx;
  const barY = top + 25;
  return (
    <g pointerEvents="none" fontFamily={FONT_SANS}>
      <rect
        x={x}
        y={top}
        width={spec.lengthPx + BAR_PADDING * 2}
        height={BAR_HEIGHT}
        rx={9}
        fill={PLOT_COLORS.paper}
        fillOpacity={0.92}
        stroke="#d9d4c5"
      />
      <text
        x={(startX + endX) / 2}
        y={top + 14.5}
        textAnchor="middle"
        fontSize={11}
        fontWeight={600}
        fill={PLOT_COLORS.ink}
      >
        {spec.label}
      </text>
      <line x1={startX} y1={barY} x2={endX} y2={barY} stroke={PLOT_COLORS.ink} strokeWidth={2} />
      <line x1={startX} y1={barY - 5} x2={startX} y2={barY + 4} stroke={PLOT_COLORS.ink} strokeWidth={2} />
      <line x1={endX} y1={barY - 5} x2={endX} y2={barY + 4} stroke={PLOT_COLORS.ink} strokeWidth={2} />
    </g>
  );
}
