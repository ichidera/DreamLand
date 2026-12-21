import { describe, expect, it } from 'vitest';
import {
  boxForCharacterRange,
  candidatesFromLine,
  findCandidates,
  inferUnit,
  normalizeNumberText,
  scoreCandidates,
  type OcrLine,
} from './candidates';

const line = (text: string, patch: Partial<OcrLine> = {}): OcrLine => ({
  text,
  confidence: 88,
  bbox: { x0: 0.1, y0: 0.2, x1: 0.9, y1: 0.24 },
  ...patch,
});

describe('normalizeNumberText', () => {
  it('handles thousands commas and decimal commas', () => {
    expect(normalizeNumberText('1,538.323')).toBe('1538.323');
    expect(normalizeNumberText('50,65')).toBe('50.65');
    expect(normalizeNumberText(' 30.1 ')).toBe('30.1');
  });
});

describe('candidatesFromLine', () => {
  it('reads whole-circle DMS bearings, quadrant bearings and distances', () => {
    const candidates = candidatesFromLine(
      line("50.65m 42°49' 30.10m N 17°04' E 131°03'15\""),
      0,
    );
    expect(candidates.map((c) => [c.kind, c.text, c.unitHint])).toEqual([
      ['distance', '50.65', 'm'],
      ['bearing', "42°49'", undefined],
      ['distance', '30.10', 'm'],
      ['bearing', "N17°04'E", undefined],
      ['bearing', '131°03\'15"', undefined],
    ]);
  });

  it('strips area units and keeps the unit hint', () => {
    const [area] = candidatesFromLine(line('AREA: 1,538.323 m²'), 0);
    expect(area?.kind).toBe('area');
    expect(area?.text).toBe('1538.323');
    expect(area?.unitHint).toBe('m');
    expect(area?.rawText).toBe('1,538.323 m²');
  });

  it('reads imperial distances and areas', () => {
    const candidates = candidatesFromLine(line("166.17' 98.75 ft 16558.4 sq ft"), 0);
    expect(candidates.map((c) => [c.kind, c.text, c.unitHint])).toEqual([
      ['distance', '166.17', 'ft'],
      ['distance', '98.75', 'ft'],
      ['area', '16558.4', 'ft'],
    ]);
  });

  it('reads common acre, square-foot and square-metre area labels', () => {
    const candidates = candidatesFromLine(line('2.5 AC 108900 SF 10117.5 SQ. METRES 12345 SQR MTRS'), 0);
    expect(candidates.map((c) => [c.kind, c.text, c.unitHint])).toEqual([
      ['area', '2.5', 'ft'],
      ['area', '108900', 'ft'],
      ['area', '10117.5', 'm'],
      ['area', '12345', 'm'],
    ]);
  });

  it('does not invent candidates from bare integers or garbage', () => {
    expect(candidatesFromLine(line('PLAN NO 24  TREE 1  SHEET 2'), 0)).toEqual([]);
  });

  it('keeps bare decimals as distance candidates and reads AREA context', () => {
    const candidates = candidatesFromLine(line('AREA 1538.323  30.32  51.21'), 0);
    expect(candidates.map((c) => [c.kind, c.text])).toEqual([
      ['area', '1538.323'],
      ['distance', '30.32'],
      ['distance', '51.21'],
    ]);
  });

  it('rejects out-of-range angle parts', () => {
    const candidates = candidatesFromLine(line('12°75\' 359°59\'59"'), 0);
    expect(candidates.filter((c) => c.kind === 'bearing').map((c) => c.text)).toEqual(['359°59\'59"']);
  });

  it('drops low-confidence lines so noisy OCR does not flood the chips', () => {
    expect(candidatesFromLine(line('50.65m', { confidence: 12 }), 0)).toEqual([]);
  });

  it('splits the line bbox proportionally by character range', () => {
    const bbox = { x0: 0.2, y0: 0.4, x1: 0.6, y1: 0.5 };
    const box = boxForCharacterRange(bbox, 10, 5, 10);
    expect(box.x0).toBeCloseTo(0.4, 9);
    expect(box.x1).toBeCloseTo(0.6, 9);
    expect(box.y0).toBe(0.4);
    expect(box.y1).toBe(0.5);
  });
});

describe('findCandidates', () => {
  it('builds stable ids, skips empty lines and scores rotations', () => {
    const lines = [
      line(''),
      line('50.65m'),
      line('42°49\'', { confidence: 95 }),
    ];
    const candidates = findCandidates(lines);
    expect(candidates.map((c) => c.id)).toEqual(['cand-2-1', 'cand-3-1']);
    expect(scoreCandidates(candidates)).toBeCloseTo(0.88 + 0.95 * 1.5, 6);
  });

  it('infers the plan unit only when hints agree', () => {
    const metres = findCandidates([line('50.65m 1538.323 m²')]);
    expect(inferUnit(metres)).toBe('m');
    expect(inferUnit(findCandidates([line("166.17' 16558.4 sq ft")]))).toBe('ft');
    expect(inferUnit(findCandidates([line('50.65m 100 ft 30.1')]))).toBeNull();
    expect(inferUnit([])).toBeNull();
  });
});
