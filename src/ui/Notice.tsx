import { DISCLAIMER_TEXT } from '../domain/survey/disclaimer';

/** The mandatory honesty line that accompanies every plot. */
export function Notice() {
  return (
    <p className="notice" role="note">
      <svg width="15" height="15" viewBox="0 0 16 16" aria-hidden="true" focusable="false">
        <circle cx="8" cy="8" r="6.6" fill="none" stroke="currentColor" strokeWidth="1.4" />
        <line x1="8" y1="7.2" x2="8" y2="11.2" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
        <circle cx="8" cy="4.9" r="0.9" fill="currentColor" />
      </svg>
      <span>{DISCLAIMER_TEXT}</span>
    </p>
  );
}
