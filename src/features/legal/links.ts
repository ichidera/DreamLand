export type LegalPage = 'privacy' | 'terms' | 'contribution';

const LEGAL_PAGES: Record<LegalPage, string> = {
  privacy: 'legal/privacy/',
  terms: 'legal/terms/',
  contribution: 'legal/contribution/',
};

export const LEGAL_LINK_LABELS: Record<LegalPage, string> = {
  privacy: 'Privacy Policy',
  terms: 'Terms of Use',
  contribution: 'Data contribution',
};

/** Build a base-aware route for a static legal page. */
export function legalPageUrl(base: string | undefined, page: LegalPage): string {
  const raw = (base ?? '').trim();
  const normalized = !raw ? '/' : raw.endsWith('/') ? raw : `${raw}/`;
  return `${normalized}${LEGAL_PAGES[page]}`;
}
