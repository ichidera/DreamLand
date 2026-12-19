import { METRES_PER_FOOT, type LengthUnit } from '../../domain/units/units';

export interface ScaleBarSpec {
  lengthM: number;
  lengthPx: number;
  label: string;
}

/**
 * Pick a round "1-2-5" length (in the display unit) that renders near targetPx wide,
 * so the scale bar is always truthful at the current zoom.
 */
export function niceScaleBar(scalePxPerMetre: number, unit: LengthUnit, targetPx = 92): ScaleBarSpec {
  const metresPerDisplayUnit = unit === 'ft' ? METRES_PER_FOOT : 1;
  const targetMetres = targetPx / Math.max(scalePxPerMetre, 1e-9);
  const targetDisplay = targetMetres / metresPerDisplayUnit;
  const exponent = Math.floor(Math.log10(Math.max(targetDisplay, 1e-9)));
  const base = 10 ** exponent;
  const candidates = [1, 2, 5, 10].map((factor) => factor * base);
  let chosen = candidates[0];
  for (const candidate of candidates) {
    if (candidate <= targetDisplay * 1.06) chosen = candidate;
  }
  const lengthM = chosen * metresPerDisplayUnit;
  return {
    lengthM,
    lengthPx: lengthM * scalePxPerMetre,
    label: `${Number(chosen.toPrecision(6))} ${unit}`,
  };
}
