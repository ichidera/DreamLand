import { FONT_SANS, PLOT_COLORS } from './plot-style';

interface NorthArrowProps {
  /** Centre of the compass badge in the parent SVG's pixels. */
  x: number;
  y: number;
}

/** Plan-style north arrow — north is always up because azimuths drive the geometry. */
export function NorthArrow({ x, y }: NorthArrowProps) {
  const radius = 21;
  return (
    <g pointerEvents="none" fontFamily={FONT_SANS}>
      <circle cx={x} cy={y} r={radius} fill={PLOT_COLORS.paper} fillOpacity={0.92} stroke="#d9d4c5" />
      <path d={`M ${x} ${y - 13} L ${x + 6.5} ${y + 6} L ${x} ${y + 1.5} L ${x - 6.5} ${y + 6} Z`} fill={PLOT_COLORS.ink} />
      <path d={`M ${x} ${y - 13} L ${x + 6.5} ${y + 6} L ${x} ${y + 1.5} Z`} fill="#a8502b" />
      <text x={x} y={y + 17.5} textAnchor="middle" fontSize={9} fontWeight={700} fill={PLOT_COLORS.ink}>
        N
      </text>
    </g>
  );
}
