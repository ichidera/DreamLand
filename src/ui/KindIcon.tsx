import type { ItemKind } from '../domain/vision/types';

interface KindIconProps {
  kind: ItemKind;
  size?: number;
}

/** Small line glyphs for the palette, inspector and fit list. */
export function KindIcon({ kind, size = 18 }: KindIconProps) {
  const common = {
    width: size,
    height: size,
    viewBox: '0 0 24 24',
    fill: 'none',
    stroke: 'currentColor',
    strokeWidth: 1.8,
    strokeLinecap: 'round' as const,
    strokeLinejoin: 'round' as const,
    'aria-hidden': true,
    focusable: false,
  };
  switch (kind) {
    case 'building':
      return (
        <svg {...common}>
          <path d="M4 11.5 12 5l8 6.5" />
          <path d="M6.5 10.5V19h11v-8.5" />
          <path d="M10 19v-4.5h4V19" />
        </svg>
      );
    case 'road':
      return (
        <svg {...common}>
          <path d="M7.5 4h9L19 20H5L7.5 4Z" />
          <path d="M12 6v2.5M12 11.2v2.6M12 16.6V19" />
        </svg>
      );
    case 'crop':
      return (
        <svg {...common}>
          <path d="M5 19c0-8 5-12 14-14-.5 8-5 13-14 14Z" />
          <path d="M5 19c2.5-4.5 5.5-7.5 9.5-9.5" />
        </svg>
      );
    case 'tree':
      return (
        <svg {...common}>
          <circle cx="12" cy="10" r="6" />
          <path d="M12 16v4.5M9.5 20.5h5" />
        </svg>
      );
  }
}
