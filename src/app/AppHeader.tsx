export type AppStep = 'entry' | 'workspace';

const STEPS: ReadonlyArray<{ id: AppStep; number: string; label: string }> = [
  { id: 'entry', number: '1', label: 'Plot' },
  { id: 'workspace', number: '2', label: 'Vision' },
];

export function AppHeader({ step }: { step: AppStep }) {
  const homeHref = import.meta.env.BASE_URL || '/';

  return (
    <header className="app-header">
      <a
        className="brand"
        href={homeHref}
        aria-label="DreamLand home"
        title="Back to the DreamLand home page"
      >
        <span className="brand-mark" aria-hidden="true">
          <svg viewBox="0 0 64 64" width="36" height="36" focusable="false">
            <rect width="64" height="64" rx="15" fill="#1f5b45" />
            <path
              d="M14 44 L24 20 L40 16 L50 34 L36 48 Z"
              fill="none"
              stroke="#f4f1e8"
              strokeWidth="3.5"
              strokeLinejoin="round"
            />
            <circle cx="24" cy="20" r="3.4" fill="#e8b86d" />
            <circle cx="40" cy="16" r="3.4" fill="#e8b86d" />
            <circle cx="50" cy="34" r="3.4" fill="#e8b86d" />
            <circle cx="36" cy="48" r="3.4" fill="#e8b86d" />
            <circle cx="14" cy="44" r="3.4" fill="#e8b86d" />
          </svg>
        </span>
        <span className="brand-text">
          <span className="brand-name">DreamLand</span>
          <span className="brand-tag">See your vision for your land</span>
        </span>
      </a>

      <nav className="steps" aria-label="Progress">
        {STEPS.map((item, index) => (
          <span key={item.id} className="step-group">
            {index > 0 && <span className="step-sep" aria-hidden="true" />}
            <span
              className={`step-chip ${step === item.id ? 'is-current' : ''}`.trim()}
              aria-current={step === item.id ? 'step' : undefined}
            >
              <em>{item.number}</em>
              {item.label}
            </span>
          </span>
        ))}
      </nav>

      <span className="privacy-badge">
        <svg width="13" height="13" viewBox="0 0 16 16" aria-hidden="true" focusable="false">
          <rect x="3" y="7" width="10" height="7" rx="1.8" fill="none" stroke="currentColor" strokeWidth="1.5" />
          <path d="M5.2 7V5.2a2.8 2.8 0 0 1 5.6 0V7" fill="none" stroke="currentColor" strokeWidth="1.5" />
        </svg>
        Private · stays on this device
      </span>
    </header>
  );
}
