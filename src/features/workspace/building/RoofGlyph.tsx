import type { RoofType } from '../../../domain/vision/building-style';

const GLYPH_STROKE = '#334238';
const GLYPH_WALL = '#f2eadc';
const GLYPH_ROOF = '#b5543c';
const GLYPH_WINDOW = '#dce9eb';
const DEFAULT_SIZE_PX = 36;

interface RoofGlyphProps {
  roof: RoofType;
  storeys?: number;
  size?: number;
}

/** Tiny schematic house used on roof buttons and preset cards. */
export function RoofGlyph({ roof, storeys = 1, size = DEFAULT_SIZE_PX }: RoofGlyphProps) {
  const windowRows = storeys >= 2 ? [19.5, 25] : [22];
  return (
    <svg
      className="roof-glyph"
      width={size}
      height={Math.round(size * 0.82)}
      viewBox="0 0 40 32"
      role="presentation"
      focusable="false"
    >
      {roof === 'gable' && (
        <polygon
          points="4,18 20,5 36,18"
          fill={GLYPH_ROOF}
          stroke={GLYPH_STROKE}
          strokeWidth="1.4"
          strokeLinejoin="round"
        />
      )}
      {roof === 'hip' && (
        <polygon
          points="5,18 11,7 29,7 35,18"
          fill={GLYPH_ROOF}
          stroke={GLYPH_STROKE}
          strokeWidth="1.4"
          strokeLinejoin="round"
        />
      )}
      {roof === 'flat' && (
        <rect
          x="5"
          y="14.5"
          width="30"
          height="3.5"
          rx="1"
          fill={GLYPH_ROOF}
          stroke={GLYPH_STROKE}
          strokeWidth="1.4"
        />
      )}
      <rect
        x="8"
        y="18"
        width="24"
        height="11"
        fill={GLYPH_WALL}
        stroke={GLYPH_STROKE}
        strokeWidth="1.4"
        strokeLinejoin="round"
      />
      {windowRows.map((y) => (
        <g key={y}>
          <rect x="11" y={y} width="4.5" height="2.8" rx="0.4" fill={GLYPH_WINDOW} stroke={GLYPH_STROKE} strokeWidth="0.7" />
          <rect x="24.5" y={y} width="4.5" height="2.8" rx="0.4" fill={GLYPH_WINDOW} stroke={GLYPH_STROKE} strokeWidth="0.7" />
        </g>
      ))}
      <rect
        x="17.8"
        y={storeys >= 2 ? 23 : 22.2}
        width="4.4"
        height={storeys >= 2 ? 6 : 6.8}
        rx="0.4"
        fill="#8a5b3d"
        stroke={GLYPH_STROKE}
        strokeWidth="0.8"
      />
    </svg>
  );
}
