function parseHex(hex: string): [number, number, number] {
  const raw = hex.replace('#', '');
  const expanded =
    raw.length === 3
      ? raw
          .split('')
          .map((char) => char + char)
          .join('')
      : raw;
  const value = Number.parseInt(expanded.slice(0, 6), 16);
  if (!Number.isFinite(value)) return [0, 0, 0];
  return [(value >> 16) & 255, (value >> 8) & 255, value & 255];
}

function toByte(value: number): number {
  return Math.max(0, Math.min(255, Math.round(value)));
}

function toHex(rgb: [number, number, number]): string {
  return `#${rgb.map((channel) => toByte(channel).toString(16).padStart(2, '0')).join('')}`;
}

/** Mix two #rgb/#rrggbb colours; t = 0 returns a, t = 1 returns b. */
export function mixHex(a: string, b: string, t: number): string {
  const clamped = Math.max(0, Math.min(1, t));
  const first = parseHex(a);
  const second = parseHex(b);
  return toHex([
    first[0] + (second[0] - first[0]) * clamped,
    first[1] + (second[1] - first[1]) * clamped,
    first[2] + (second[2] - first[2]) * clamped,
  ]);
}
