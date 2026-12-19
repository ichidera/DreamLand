/**
 * Survey bearings.
 *
 * Two notations appear on real plans and both resolve to a single azimuth
 * (whole-circle degrees clockwise from grid north):
 *  - whole-circle: "89°12'45\"", "88 08", "78.7°"
 *  - quadrant:     "N80°29'00\"W", "S 00 50 00 E"
 */
export interface Dms {
  degrees: number;
  minutes: number;
  seconds: number;
}

export type BearingStyle = 'whole-circle' | 'quadrant';

export interface ParsedBearing {
  /** Whole-circle azimuth in degrees, [0, 360). */
  azimuthDeg: number;
  style: BearingStyle;
  /** Canonical human-readable notation, e.g. `89°12'45"` or `N80°29'00"W`. */
  text: string;
}

export type ParseResult<T> = { ok: true; value: T } | { ok: false; error: string };

const fail = <T>(error: string): ParseResult<T> => ({ ok: false, error });

export function normalizeAzimuth(azimuthDeg: number): number {
  const wrapped = azimuthDeg % 360;
  const positive = wrapped < 0 ? wrapped + 360 : wrapped;
  return Math.abs(positive - 360) < 1e-9 ? 0 : positive;
}

const pad2 = (value: number): string => String(value).padStart(2, '0');

/** Round DMS to whole seconds (carrying 60s) and wrap into [0, 360). */
export function dmsFromDegrees(azimuthDeg: number): Dms {
  const az = normalizeAzimuth(azimuthDeg);
  let totalSeconds = Math.round(az * 3600);
  totalSeconds %= 360 * 3600;
  const degrees = Math.floor(totalSeconds / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  const seconds = totalSeconds % 60;
  return { degrees, minutes, seconds };
}

export function formatDms(dms: Dms): string {
  return `${dms.degrees}°${pad2(dms.minutes)}'${pad2(dms.seconds)}"`;
}

export function formatBearingWholeCircle(azimuthDeg: number): string {
  return formatDms(dmsFromDegrees(azimuthDeg));
}

export function formatBearingQuadrant(azimuthDeg: number): string {
  const az = normalizeAzimuth(azimuthDeg);
  if (az <= 90) return `N${formatDms(dmsFromDegrees(az))}E`;
  if (az <= 180) return `S${formatDms(dmsFromDegrees(180 - az))}E`;
  if (az <= 270) return `S${formatDms(dmsFromDegrees(az - 180))}W`;
  return `N${formatDms(dmsFromDegrees(360 - az))}W`;
}

interface AngleResult {
  /** Exact total angle in decimal degrees from the tokens as typed. */
  totalDeg: number;
}

function parseAngle(text: string): ParseResult<AngleResult> {
  const normalized = text
    .replace(/[°º˚]/g, ' ')
    .replace(/[:'’′]/g, ' ')
    .replace(/["”″]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  if (normalized === '') return fail('Enter an angle, e.g. 89°12\'45" or N45°30\'E');
  if (!/^[\d.\s]+$/.test(normalized)) {
    return fail('Could not read the angle — try 89°12\'45", 88 08 or 78.7');
  }
  const tokens = normalized.split(' ');
  if (tokens.length > 3) {
    return fail('Too many numbers — use degrees, minutes and seconds at most');
  }
  if (tokens.some((token) => token === '' || token === '.' || Number.isNaN(Number(token)))) {
    return fail('Could not read the angle — try 89°12\'45", 88 08 or 78.7');
  }
  const numbers = tokens.map(Number);
  if (numbers.some((value) => value < 0)) return fail('An angle cannot be negative');

  if (numbers.length === 1) {
    return { ok: true, value: { totalDeg: numbers[0] } };
  }

  if (!Number.isInteger(numbers[0])) {
    return fail('Degrees must be a whole number when minutes or seconds are given');
  }
  if (numbers.length === 3 && !Number.isInteger(numbers[1])) {
    return fail('Minutes must be a whole number when seconds are given');
  }
  const [degrees, minutes, seconds = 0] = numbers;
  if (minutes >= 60) return fail('Minutes must be below 60');
  if (seconds >= 60) return fail('Seconds must be below 60');
  return { ok: true, value: { totalDeg: degrees + minutes / 60 + seconds / 3600 } };
}

export function parseBearing(raw: string): ParseResult<ParsedBearing> {
  const text = raw
    .trim()
    .toUpperCase()
    .replace(/[’′]/g, "'")
    .replace(/[”″]/g, '"');
  if (text === '') return fail('Enter a bearing');

  const quadrantMatch = text.match(/^([NS])\s*(.+?)\s*([EW])$/);
  if (quadrantMatch) {
    const [, ns, angleText, ew] = quadrantMatch;
    const angle = parseAngle(angleText);
    if (!angle.ok) return angle;
    if (angle.value.totalDeg > 90 + 1e-9) {
      return fail('Quadrant bearings run from 0° to 90° between N/S and E/W');
    }
    let azimuthDeg: number;
    if (ns === 'N' && ew === 'E') azimuthDeg = angle.value.totalDeg;
    else if (ns === 'S' && ew === 'E') azimuthDeg = 180 - angle.value.totalDeg;
    else if (ns === 'S' && ew === 'W') azimuthDeg = 180 + angle.value.totalDeg;
    else azimuthDeg = 360 - angle.value.totalDeg;
    azimuthDeg = normalizeAzimuth(azimuthDeg);
    return {
      ok: true,
      value: {
        azimuthDeg,
        style: 'quadrant',
        text: `${ns}${formatDms(dmsFromDegrees(angle.value.totalDeg))}${ew}`,
      },
    };
  }

  if (/^[NS]/.test(text) || /[EW]$/.test(text)) {
    return fail('Quadrant bearings look like N45°30\'00"E — include both letters');
  }

  const angle = parseAngle(text);
  if (!angle.ok) return angle;
  if (angle.value.totalDeg >= 360) {
    return fail('Whole-circle bearings must be below 360°');
  }
  const azimuthDeg = normalizeAzimuth(angle.value.totalDeg);
  return {
    ok: true,
    value: {
      azimuthDeg,
      style: 'whole-circle',
      text: formatDms(dmsFromDegrees(azimuthDeg)),
    },
  };
}

/** Convert a DMS triple to decimal degrees. */
export function dmsToDegrees(dms: Dms): number {
  return dms.degrees + dms.minutes / 60 + dms.seconds / 3600;
}
