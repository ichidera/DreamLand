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
    case 'path':
      return (
        <svg {...common}>
          <path d="M5 20c4-1 7-4 8-8 1-3 3-5 6-6" />
          <path d="M7 16h4M10 11h4M14 6h4" />
        </svg>
      );
    case 'pool':
      return (
        <svg {...common}>
          <rect x="3.5" y="6.5" width="17" height="11" rx="3.5" />
          <path d="M7 11c1.5-1.2 3-1.2 4.5 0s3 1.2 4.5 0M7 14.5c1.5-1.2 3-1.2 4.5 0s3 1.2 4.5 0" />
        </svg>
      );
    case 'lawn':
      return (
        <svg {...common}>
          <path d="M4 19.5h16" />
          <path d="M6.5 18c0-3 .5-5 1.5-7M11 18c0-4 .6-7 2-10M16 18c0-3 .7-5 2-7" />
          <path d="M4.5 15c1-1 2-1.2 3-.5M14 12.5c1-.8 2-.7 2.8 0" />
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
    case 'plant':
      return (
        <svg {...common}>
          <path d="M12 20v-7" />
          <path d="M12 14c-3.5 0-5.5-2-6-5 3.5 0 5.5 1.8 6 5Z" />
          <path d="M12 12c3.5 0 5.5-2 6-5-3.5 0-5.5 1.8-6 5Z" />
          <path d="M8.5 20h7" />
        </svg>
      );
    case 'fence':
      return (
        <svg {...common}>
          <path d="M5 9.5h14M5 14.5h14" />
          <path d="M7.5 6.5V19M12 5.5V19M16.5 6.5V19" />
        </svg>
      );
  }
}
