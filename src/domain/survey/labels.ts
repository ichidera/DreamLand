/** Corner labels: A, B, … Z, AA, AB, … */
export function cornerLabel(index: number): string {
  if (!Number.isInteger(index) || index < 0) return '?';
  let n = index;
  let label = '';
  do {
    label = String.fromCharCode(65 + (n % 26)) + label;
    n = Math.floor(n / 26) - 1;
  } while (n >= 0);
  return label;
}
