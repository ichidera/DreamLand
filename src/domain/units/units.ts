/**
 * Canonical length inside DreamLand is always metres.
 * Display units (metres or international feet) are converted at the edges.
 */
export type LengthUnit = 'm' | 'ft';

export const METRES_PER_FOOT = 0.3048;
export const SQ_METRES_PER_SQ_FOOT = METRES_PER_FOOT * METRES_PER_FOOT;
export const SQ_METRES_PER_HECTARE = 10_000;
export const SQ_METRES_PER_ACRE = 4046.8564224;

export function toMetres(value: number, unit: LengthUnit): number {
  return unit === 'ft' ? value * METRES_PER_FOOT : value;
}

export function fromMetres(metres: number, unit: LengthUnit): number {
  return unit === 'ft' ? metres / METRES_PER_FOOT : metres;
}

/** Square display units (m² or ft²) → square metres. */
export function areaToSqMetres(value: number, unit: LengthUnit): number {
  return unit === 'ft' ? value * SQ_METRES_PER_SQ_FOOT : value;
}

/** Square metres → square display units (m² or ft²). */
export function sqMetresToArea(areaM2: number, unit: LengthUnit): number {
  return unit === 'ft' ? areaM2 / SQ_METRES_PER_SQ_FOOT : areaM2;
}

export function lengthUnitLabel(unit: LengthUnit): string {
  return unit === 'ft' ? 'ft' : 'm';
}

export function areaUnitLabel(unit: LengthUnit): string {
  return unit === 'ft' ? 'sq ft' : 'm²';
}

const NUMBER_FORMAT = new Intl.NumberFormat('en-US', {
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});

const COMPACT_FORMAT = new Intl.NumberFormat('en-US', {
  minimumFractionDigits: 0,
  maximumFractionDigits: 2,
});

export function formatNumber(value: number, fractionDigits = 2): string {
  if (!Number.isFinite(value)) return '—';
  if (fractionDigits === 2) return NUMBER_FORMAT.format(value);
  return new Intl.NumberFormat('en-US', {
    minimumFractionDigits: fractionDigits,
    maximumFractionDigits: fractionDigits,
  }).format(value);
}

/** Multi-word units ("sq ft") stay on one line; narrow tiles may still wrap before the unit. */
function displayUnitLabel(label: string): string {
  return label.replace(/ /g, '\u00A0');
}

export function formatLength(metres: number, unit: LengthUnit, fractionDigits = 2): string {
  if (!Number.isFinite(metres)) return '—';
  return `${formatNumber(fromMetres(metres, unit), fractionDigits)} ${displayUnitLabel(lengthUnitLabel(unit))}`;
}

export function formatArea(areaM2: number, unit: LengthUnit, fractionDigits = 2): string {
  if (!Number.isFinite(areaM2)) return '—';
  return `${formatNumber(sqMetresToArea(areaM2, unit), fractionDigits)} ${displayUnitLabel(areaUnitLabel(unit))}`;
}

/** Human-friendly big-area companion: hectares for metric, acres for imperial. */
export function formatAreaCompanion(areaM2: number, unit: LengthUnit): string {
  if (!Number.isFinite(areaM2)) return '—';
  if (unit === 'ft') {
    return `${formatNumber(areaM2 / SQ_METRES_PER_ACRE, 2)} acres`;
  }
  return `${formatNumber(areaM2 / SQ_METRES_PER_HECTARE, 2)} ha`;
}

export function formatAreaWithCompanion(areaM2: number, unit: LengthUnit, fractionDigits = 2): string {
  return `${formatArea(areaM2, unit, fractionDigits)} · ${formatAreaCompanion(areaM2, unit)}`;
}

/** Signed difference as a display-unit area, e.g. "+12.30 m²". */
export function formatAreaDelta(deltaM2: number, unit: LengthUnit, fractionDigits = 2): string {
  const value = sqMetresToArea(deltaM2, unit);
  const sign = value > 0 ? '+' : value < 0 ? '−' : '';
  return `${sign}${formatNumber(Math.abs(value), fractionDigits)} ${displayUnitLabel(areaUnitLabel(unit))}`;
}

/**
 * Lenient numeric input parser: accepts "1,500.25", " 36.5 m ", "40'".
 * Returns null when the text does not contain a readable number.
 */
export function parseNumberInput(input: string): number | null {
  const cleaned = input
    .trim()
    .replace(/,/g, '')
    .replace(/[^\d.+-]/g, '');
  if (cleaned === '' || cleaned === '-' || cleaned === '+' || cleaned === '.') return null;
  const value = Number(cleaned);
  return Number.isFinite(value) ? value : null;
}

/** Compact editable representation: up to 2 decimals, trailing zeros trimmed. */
export function formatEditable(value: number): string {
  if (!Number.isFinite(value)) return '';
  return String(Math.round(value * 100) / 100);
}

export { COMPACT_FORMAT };
