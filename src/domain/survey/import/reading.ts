/**
 * The contract between a survey *reader* and DreamLand.
 * Any local reader (OCR + tap-to-assign today, a fine-tuned browser model later) produces this shape,
 * and `readingToDraft` turns it into an editable draft. Every number may be null: unreadable means null, never a guess.
 */
export type ReadingUnit = 'm' | 'ft';

export interface ReadingSide {
  label: string;
  distance: number | null;
  bearing: string;
}

export interface ReadingTree {
  label: string;
  species: string;
  /** Fraction (0..1) within the boundary box, upper-left origin. Approximate. */
  x: number | null;
  y: number | null;
}

export interface SurveyReading {
  surveyTitle: string;
  units: ReadingUnit;
  statedArea: number | null;
  sides: ReadingSide[];
  trees: ReadingTree[];
  boundaryBox: { minX: number | null; minY: number | null; maxX: number | null; maxY: number | null };
  notes: string[];
}
