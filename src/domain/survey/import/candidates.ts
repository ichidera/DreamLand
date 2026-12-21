/**
 * Turn OCR text lines into assignable reading candidates.
 *
 * Pure domain code: no OCR engine, DOM or React here. The reader layer supplies
 * lines with normalised boxes; this module decides what looks like a bearing,
 * a distance or a stated area. It never decides where a value belongs — the
 * owner does that with tap-to-assign.
 */
export type ReadingCandidateKind = 'bearing' | 'distance' | 'area' | 'unit';

export interface NormalizedBox {
  /** Fractions of the original image, 0..1, origin top-left. */
  x0: number;
  y0: number;
  x1: number;
  y1: number;
}

export interface OcrLine {
  text: string;
  /** Tesseract word/line confidence, 0..100. */
  confidence: number;
  bbox: NormalizedBox;
}

export interface ReadingCandidate {
  id: string;
  kind: ReadingCandidateKind;
  /** Cleaned value the owner can edit before assigning (unit symbols stripped). */
  text: string;
  /** The cleaned value as first read, used to spot owner corrections. */
  originalText: string;
  /** Exactly what the OCR line said for this match. */
  rawText: string;
  value: number | null;
  unitHint?: 'm' | 'ft';
  confidence: number;
  bbox: NormalizedBox;
  lineIndex: number;
}

interface TextMatch {
  kind: ReadingCandidateKind;
  text: string;
  rawText: string;
  value: number | null;
  unitHint?: 'm' | 'ft';
  start: number;
  end: number;
}

const MIN_LINE_CONFIDENCE = 20;

const DEGREE = '[°º˚]';
const PRIME = "['′’`]";
const DOUBLE_PRIME = '["″”]';
const NUMBER_CORE = String.raw`\d{1,3}(?:,\d{3})+(?:\.\d+)?|\d+(?:[.,]\d+)?`;

const AREA_UNIT_PATTERN = String.raw`(?:m\s*²|m2(?![0-9])|m\s*\^?2|sq\.?\s*met(?:re|er)s?|sqr\.?\s*(?:mtrs?|met(?:re|er)s?)|sq\.?\s*m(?![a-z])|sqm(?![a-z])|square\s+met(?:re|er)s?|ft\s*²|ft2(?![0-9])|ft\s*\^?2|sq\.?\s*ft(?![a-z])|sqr\.?\s*ft(?![a-z])|sqft(?![a-z])|square\s+feet|acres?|ac(?![a-z])|sf(?![a-z]))`;
const LENGTH_UNIT_PATTERN = String.raw`(?:met(?:re|er)s?|m(?![a-z0-9²2])|feet|foot|ft(?![a-z])|['′’](?![0-9]))`;

const AREA_NUMBER = new RegExp(
  String.raw`(?<![\d.])(${NUMBER_CORE})\s*(${AREA_UNIT_PATTERN})`,
  'gi',
);
const AREA_CONTEXT_NUMBER = new RegExp(
  String.raw`\b(?:area|extent|superficies?|containing)\b[^0-9]{0,16}(${NUMBER_CORE})(?!\s*${DEGREE})(?:\s*(?:m\s*²|ft\s*²))?`,
  'gi',
);
const DISTANCE_NUMBER = new RegExp(
  String.raw`(?<![\d.])(\d{1,3}(?:,\d{3})+(?:\.\d+)?|\d+(?:[.,]\d+)?)\s*(${LENGTH_UNIT_PATTERN})`,
  'gi',
);
const BARE_DECIMAL = new RegExp(String.raw`(?<![\d.])(\d+[.,]\d+)(?![\d.])`, 'g');

// Quadrant first so "N42°49'E" is not also read as a whole-circle angle.
// Minute/second markers are required so a trailing distance is not swallowed.
const QUADRANT_BEARING = new RegExp(
  String.raw`([NS])\s*(\d{1,3})\s*${DEGREE}(?:\s*(\d{1,2})\s*${PRIME}(?:\s*(\d{1,2}(?:\.\d+)?)\s*${DOUBLE_PRIME})?)?\s*([EW])`,
  'gi',
);
const QUADRANT_DECIMAL = new RegExp(String.raw`([NS])\s*(\d{1,3}(?:\.\d+)?)\s*${DEGREE}\s*([EW])`, 'gi');
const WHOLE_CIRCLE_DECIMAL = new RegExp(String.raw`(?<![\d.])(\d{1,3}\.\d+)\s*${DEGREE}`, 'g');
const WHOLE_CIRCLE = new RegExp(
  String.raw`(?<![\d.])(\d{1,3})\s*${DEGREE}(?:\s*(\d{1,2})\s*${PRIME}(?:\s*(\d{1,2}(?:\.\d+)?)\s*${DOUBLE_PRIME})?)?`,
  'g',
);

function validAngleParts(degrees: number, minutes: number, seconds: number): boolean {
  return (
    Number.isFinite(degrees) &&
    minutes >= 0 &&
    minutes < 60 &&
    seconds >= 0 &&
    seconds < 60 &&
    degrees >= 0 &&
    degrees <= 360
  );
}

function formatWholeCircle(degrees: string, minutes?: string, seconds?: string): string {
  let text = `${degrees}°`;
  if (minutes !== undefined && minutes !== '') {
    text += `${minutes.padStart(2, '0')}'`;
    if (seconds !== undefined && seconds !== '') text += `${seconds}"`;
  }
  return text;
}

export function normalizeNumberText(raw: string): string {
  const compact = raw.replace(/\s+/g, '');
  if (/^\d{1,3}(?:,\d{3})+(?:\.\d+)?$/.test(compact)) return compact.replace(/,/g, '');
  if (/^\d+,\d+$/.test(compact)) return compact.replace(',', '.');
  return compact.replace(/,/g, '');
}

function normalizedBearingText(raw: string): string {
  return raw
    .replace(/[º˚]/g, '°')
    .replace(/[′’`]/g, "'")
    .replace(/[″”]/g, '"')
    .replace(/\s+/g, '')
    .toUpperCase();
}

interface Span {
  start: number;
  end: number;
}

function overlaps(span: Span, taken: Span[]): boolean {
  return taken.some((other) => span.start < other.end && span.end > other.start);
}

function collectBearings(line: string, taken: Span[]): TextMatch[] {
  const found: TextMatch[] = [];
  const push = (match: RegExpExecArray, kind: ReadingCandidateKind, text: string, value: number | null) => {
    const span = { start: match.index, end: match.index + match[0].length };
    if (overlaps(span, taken)) return;
    taken.push(span);
    found.push({
      kind,
      text,
      rawText: match[0].trim(),
      value,
      start: span.start,
      end: span.end,
    });
  };

  for (const match of line.matchAll(QUADRANT_BEARING)) {
    const [, ns, deg, min, sec, ew] = match;
    const degrees = Number(deg);
    const minutes = min === undefined ? 0 : Number(min);
    const seconds = sec === undefined ? 0 : Number(sec);
    if (degrees > 90 || !validAngleParts(degrees, minutes, seconds)) continue;
    const inner = formatWholeCircle(deg!, min, sec);
    push(match, 'bearing', normalizedBearingText(`${ns}${inner}${ew}`), degrees + minutes / 60 + seconds / 3600);
  }
  for (const match of line.matchAll(QUADRANT_DECIMAL)) {
    const [, ns, deg, ew] = match;
    const degrees = Number(deg);
    if (degrees > 90) continue;
    push(match, 'bearing', normalizedBearingText(`${ns}${deg}°${ew}`), degrees);
  }
  for (const match of line.matchAll(WHOLE_CIRCLE_DECIMAL)) {
    const deg = Number(match[1]);
    if (deg >= 360) continue;
    push(match, 'bearing', `${match[1]}°`, deg);
  }
  for (const match of line.matchAll(WHOLE_CIRCLE)) {
    const [, deg, min, sec] = match;
    const degrees = Number(deg);
    const minutes = min === undefined ? 0 : Number(min);
    const seconds = sec === undefined ? 0 : Number(sec);
    if (degrees >= 360 || !validAngleParts(degrees, minutes, seconds)) continue;
    // Reject a bare "N 42°" style degree fragment with no direction? A whole-circle
    // bearing always has a degree sign, so it is kept as a candidate.
    push(
      match,
      'bearing',
      formatWholeCircle(deg!, min, sec),
      degrees + minutes / 60 + seconds / 3600,
    );
  }
  return found;
}

function collectAreas(line: string, taken: Span[]): TextMatch[] {
  const found: TextMatch[] = [];
  for (const match of line.matchAll(AREA_NUMBER)) {
    const span = { start: match.index, end: match.index + match[0].length };
    if (overlaps(span, taken)) continue;
    const [rawNumber, unit] = [match[1]!, match[2]!];
    const text = normalizeNumberText(rawNumber);
    const value = Number(text);
    if (!Number.isFinite(value) || value <= 0) continue;
    taken.push(span);
    const unitHint: 'm' | 'ft' = /ft|ac|sf/i.test(unit) ? 'ft' : 'm';
    found.push({
      kind: 'area',
      text,
      rawText: match[0].trim(),
      value,
      unitHint,
      start: span.start,
      end: span.end,
    });
  }
  for (const match of line.matchAll(AREA_CONTEXT_NUMBER)) {
    const numberOffset = match[0].search(new RegExp(NUMBER_CORE));
    const rawNumber = match[1]!;
    const start = match.index + Math.max(0, numberOffset);
    const span = { start, end: start + rawNumber.length };
    if (overlaps(span, taken)) continue;
    const text = normalizeNumberText(rawNumber);
    const value = Number(text);
    if (!Number.isFinite(value) || value <= 0) continue;
    taken.push(span);
    found.push({
      kind: 'area',
      text,
      rawText: rawNumber,
      value,
      unitHint: /ft/i.test(match[0]) ? 'ft' : undefined,
      start: span.start,
      end: span.end,
    });
  }
  return found;
}

function collectDistances(line: string, taken: Span[]): TextMatch[] {
  const found: TextMatch[] = [];
  for (const match of line.matchAll(DISTANCE_NUMBER)) {
    const span = { start: match.index, end: match.index + match[0].length };
    if (overlaps(span, taken)) continue;
    const rawNumber = match[1]!;
    const unit = match[2]!;
    const text = normalizeNumberText(rawNumber);
    const value = Number(text);
    if (!Number.isFinite(value) || value <= 0) continue;
    taken.push(span);
    const unitHint: 'm' | 'ft' =
      /^(?:ft|feet|foot|['′’])$/i.test(unit.trim()) ? 'ft' : 'm';
    found.push({
      kind: 'distance',
      text,
      rawText: match[0].trim(),
      value,
      unitHint,
      start: span.start,
      end: span.end,
    });
  }
  for (const match of line.matchAll(BARE_DECIMAL)) {
    const span = { start: match.index, end: match.index + match[0].length };
    if (overlaps(span, taken)) continue;
    const text = normalizeNumberText(match[1]!);
    const value = Number(text);
    if (!Number.isFinite(value) || value <= 0) continue;
    taken.push(span);
    found.push({
      kind: 'distance',
      text,
      rawText: match[0].trim(),
      value,
      start: span.start,
      end: span.end,
    });
  }
  return found;
}

/** Map a character range on an OCR line to a normalised box on the line's bbox. */
export function boxForCharacterRange(bbox: NormalizedBox, textLength: number, start: number, end: number): NormalizedBox {
  const length = Math.max(textLength, 1);
  const x0Fraction = Math.max(0, Math.min(1, start / length));
  const x1Fraction = Math.max(x0Fraction, Math.min(1, end / length));
  const width = bbox.x1 - bbox.x0;
  return {
    x0: bbox.x0 + width * x0Fraction,
    y0: bbox.y0,
    x1: bbox.x0 + width * x1Fraction,
    y1: bbox.y1,
  };
}

/** One OCR line can yield several candidates, in reading order. */
export function candidatesFromLine(line: OcrLine, lineIndex: number): ReadingCandidate[] {
  const text = line.text.replace(/\s+/g, ' ').trim();
  if (text === '' || line.confidence < MIN_LINE_CONFIDENCE) return [];
  const taken: Span[] = [];
  const matches = [
    ...collectBearings(text, taken),
    ...collectAreas(text, taken),
    ...collectDistances(text, taken),
  ].sort((a, b) => a.start - b.start);

  return matches.map((match, index) => ({
    id: `cand-${lineIndex + 1}-${index + 1}`,
    kind: match.kind,
    text: match.text,
    originalText: match.text,
    rawText: match.rawText,
    value: match.value,
    unitHint: match.unitHint,
    confidence: line.confidence,
    bbox: boxForCharacterRange(line.bbox, text.length, match.start, match.end),
    lineIndex,
  }));
}

export function findCandidates(lines: OcrLine[]): ReadingCandidate[] {
  return lines.flatMap((line, index) => candidatesFromLine(line, index));
}

/**
 * Pick the plan's unit from suffix hints. Returns null on a tie or when the
 * plan shows no unit hints, so the UI can default to metres and ask the owner.
 */
export function inferUnit(candidates: ReadingCandidate[]): 'm' | 'ft' | null {
  let metres = 0;
  let feet = 0;
  for (const candidate of candidates) {
    if (candidate.kind !== 'distance' && candidate.kind !== 'area') continue;
    if (candidate.unitHint === 'm') metres += 1;
    if (candidate.unitHint === 'ft') feet += 1;
  }
  if (metres === 0 && feet === 0) return null;
  if (metres === feet) return null;
  return metres > feet ? 'm' : 'ft';
}

/** How many strong numeric matches a pass found — used to choose an OCR rotation. */
export function scoreCandidates(candidates: ReadingCandidate[]): number {
  let score = 0;
  for (const candidate of candidates) {
    const confidence = Math.max(0, Math.min(100, candidate.confidence)) / 100;
    if (candidate.kind === 'bearing') score += confidence * 1.5;
    else if (candidate.kind === 'area') score += confidence * 1.2;
    else score += confidence;
  }
  return score;
}
