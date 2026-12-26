import { FEEDBACK_LINK_LABEL, FEEDBACK_URL } from './content';
import { LEGAL_LINK_LABELS, legalPageUrl, type LegalPage } from './links';

const ORDER: readonly LegalPage[] = ['privacy', 'terms', 'contribution'];

export interface LegalLinksProps {
  className?: string;
  base?: string;
  ariaLabel?: string;
  includeContribution?: boolean;
}

/** Shared footer links used by the planner footer and the photo import dialog. */
export function LegalLinks({
  className,
  base,
  ariaLabel = 'Privacy and legal',
  includeContribution = true,
}: LegalLinksProps) {
  const resolvedBase = base ?? (import.meta.env.BASE_URL || '/');
  const pages = includeContribution ? ORDER : ORDER.filter((page) => page !== 'contribution');
  return (
    <nav className={className} aria-label={ariaLabel}>
      {pages.map((page) => (
        <a key={page} href={legalPageUrl(resolvedBase, page)}>
          {LEGAL_LINK_LABELS[page]}
        </a>
      ))}
      <a href={FEEDBACK_URL} target="_blank" rel="noopener noreferrer">
        {FEEDBACK_LINK_LABEL}
      </a>
    </nav>
  );
}
