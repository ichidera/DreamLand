import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import App from '../../app/App';
import { ImportSheet } from '../import/ImportSheet';
import {
  CONTRIBUTION_DELETION_DAYS,
  CONTRIBUTION_IMAGE_RETENTION_DAYS,
  CONTRIBUTION_LABEL_RETENTION_MONTHS,
  CONTRIBUTION_PURPOSE,
  LEGAL_CONTACT_EMAIL,
  LEGAL_EFFECTIVE_DATE,
  LEGAL_VERSION,
} from './content';
import { ContributionScreen } from './ContributionScreen';
import { LegalLinks } from './LegalLinks';
import { LEGAL_LINK_LABELS, legalPageUrl } from './links';

const noop = () => {};

function readProjectFile(relativePath: string): string {
  return readFileSync(resolve(process.cwd(), relativePath), 'utf8');
}

function visibleText(html: string): string {
  return html
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#x27;|&#39;/g, "'")
    .replace(/\s+/g, ' ')
    .trim();
}

function tagFor(markup: string, testId: string): string {
  const escaped = testId.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const match = markup.match(new RegExp(`<[^>]*data-testid="${escaped}"[^>]*>`));
  if (!match) throw new Error(`No tag found for test id ${testId}`);
  return match[0];
}

const privacyHtml = readProjectFile('legal/privacy/index.html');
const privacyText = visibleText(privacyHtml);
const termsHtml = readProjectFile('legal/terms/index.html');
const termsText = visibleText(termsHtml);
const contributionHtml = readProjectFile('legal/contribution/index.html');
const homeHtml = readProjectFile('index.html');
const homeText = visibleText(homeHtml);

describe('entry metadata', () => {
  const entries = [
    ['index.html', ''],
    ['app/index.html', 'app/'],
    ['legal/privacy/index.html', 'legal/privacy/'],
    ['legal/terms/index.html', 'legal/terms/'],
    ['legal/contribution/index.html', 'legal/contribution/'],
  ] as const;

  it.each(entries)('%s has concise canonical, social and install metadata', (relativePath, urlPath) => {
    const html = readProjectFile(relativePath);
    const description = html.match(/<meta\s+name="description"\s+content="([^"]+)"/i)?.[1] ?? '';
    expect(description.length).toBeGreaterThan(60);
    expect(description.length).toBeLessThanOrEqual(160);
    expect(html).toContain(`<link rel="canonical" href="__SITE_URL__${urlPath}" />`);
    expect(html).toContain(`<meta property="og:url" content="__SITE_URL__${urlPath}" />`);
    expect(html).toContain('<meta property="og:image" content="__SITE_URL__og-image.png" />');
    expect(html).toContain('<meta name="twitter:card" content="summary_large_image" />');
    expect(html).toContain('<link rel="manifest" href="/site.webmanifest" />');
    expect(html).toContain(
      '<link rel="apple-touch-icon" sizes="180x180" href="/apple-touch-icon.png" />',
    );
  });
});

describe('Privacy Policy page', () => {
  it('is a static, versioned legal page with a plain-language summary at the top', () => {
    expect(privacyHtml).toMatch(/^<!doctype html>/i);
    expect(privacyHtml).toContain('lang="en"');
    expect(privacyHtml).toContain('Version 1.0 · Effective 26 December 2026');
    expect(privacyHtml).toContain('__SITE_URL__legal/privacy/');
    expect(privacyHtml).not.toMatch(/<script\b/i);
    expect(privacyHtml).not.toMatch(/<link[^>]+href="https?:\/\//i);
    expect(privacyText).toContain('What DreamLand does with your data');
    const summaryIndex = privacyText.indexOf('What this means for you');
    expect(summaryIndex).toBeGreaterThan(-1);
    expect(summaryIndex).toBeLessThan(privacyText.indexOf('What DreamLand stores on your device'));
  });

  it('states the current local-only truth, stored keys and what is not collected', () => {
    for (const phrase of [
      'Your plots, photos and layouts stay on your device today.',
      'no accounts, no backend and no analytics',
      'Nothing is uploaded by DreamLand',
      'No cookies are set by DreamLand',
      'dreamland.working.v1',
      'dreamland.layouts.v1',
      'dreamland.import-undo.v1',
      'dreamland.workspaceHelp.v1',
      'dreamland.reader-corrections-consent.v1',
      'dreamland.reader-corrections.v1',
      'dreamland.contribution.v1',
      '24 hours',
      'up to 120 entries',
    ]) {
      expect(privacyText).toContain(phrase);
    }
  });

  it('discloses GitHub Pages hosting logs honestly', () => {
    expect(privacyText).toContain('GitHub Pages');
    expect(privacyText).toContain('IP address');
    expect(privacyText).toContain('hosting logs');
    expect(privacyText).toContain('does not see or use');
    expect(privacyHtml).toContain('https://docs.github.com/en/site-policy/privacy-policies/github-general-privacy-statement');
  });

  it('explains local photo processing and the optional corrections log', () => {
    for (const phrase of [
      'Photos you choose to import',
      'local Web Worker',
      'not uploaded to DreamLand',
      'original photo is not saved',
      'optional corrections log',
      'without saving any correction',
    ]) {
      expect(privacyText).toContain(phrase);
    }
  });

  it('explains contribution purpose, limits, names, retention, withdrawal and no selling', () => {
    for (const phrase of [
      'no upload endpoint is connected',
      'off by default',
      CONTRIBUTION_PURPOSE,
      'Small crops around numbers',
      'EXIF, GPS and other image metadata',
      'whole plan photos',
      'Only share plans you own or have permission to share.',
      'we remove names and contact details',
      'not call contributions "anonymous"',
      'do not use it to train someone else\'s model or sell it',
      'do not share it with researchers',
      `${CONTRIBUTION_IMAGE_RETENTION_DAYS} days`,
      `${CONTRIBUTION_LABEL_RETENTION_MONTHS} months`,
      `${CONTRIBUTION_DELETION_DAYS} days`,
      'cannot be taken back out of that model',
      'Withdraw contribution',
      'Delete what I\'ve shared',
      'You keep ownership of your contribution',
      LEGAL_CONTACT_EMAIL,
    ]) {
      expect(privacyText).toContain(phrase);
    }
  });

  it('covers under-18s and NDPA, GDPR and CCPA rights with a version, date and contact', () => {
    for (const phrase of [
      'Under 18s',
      'under 18',
      'Nigeria Data Protection Act 2023',
      'Nigeria Data Protection Commission',
      'General Data Protection Regulation',
      'supervisory authority',
      'CCPA/CPRA',
      'California Privacy Protection Agency',
      LEGAL_VERSION,
      LEGAL_EFFECTIVE_DATE,
      LEGAL_CONTACT_EMAIL,
    ]) {
      expect(privacyText).toContain(phrase);
    }
    expect(privacyHtml).toContain('href="../terms/"');
    expect(privacyHtml).toContain('href="../contribution/"');
    expect(privacyHtml).toContain('href="../../"');
  });
});

describe('Terms of Use page', () => {
  it('is a static, versioned page that says DreamLand is visualization only and not advice', () => {
    expect(termsHtml).toMatch(/^<!doctype html>/i);
    expect(termsHtml).toContain('Version 1.0 · Effective 26 December 2026');
    expect(termsHtml).toContain('__SITE_URL__legal/terms/');
    expect(termsHtml).not.toMatch(/<script\b/i);
    expect(termsHtml).not.toMatch(/<link[^>]+href="https?:\/\//i);
    expect(termsText).toContain('What this means for you');
    for (const phrase of [
      'visualization tool',
      'not a survey',
      'not a legal document',
      'Confirm boundaries with a licensed surveyor.',
      'not legal, surveying, planning, architectural or engineering advice',
    ]) {
      expect(termsText).toContain(phrase);
    }
  });

  it('states the accuracy limits including estimate, experimental photo import and 3D disclaimer', () => {
    for (const phrase of [
      'Estimates are estimates.',
      'ESTIMATE — NOT SURVEYED',
      'Photo import is experimental.',
      'not a dependable time-saver yet',
      'Illustration, not to scale',
      'not construction drawings, floor plans, facade or planning submissions',
      'Slope, contours and drainage are not handled.',
      'No warranty of accuracy.',
    ]) {
      expect(termsText).toContain(phrase);
    }
  });

  it('covers user content, permission, acceptable use, warranty, liability, Apache-2.0 and governing law', () => {
    for (const phrase of [
      'Your content and responsibilities',
      'You are responsible for what you enter, import or choose to share',
      'Acceptable use',
      'Code licence and this hosted site',
      'Apache License 2.0',
      'as is',
      'as available',
      'Warranty and limitation of liability',
      'indirect, incidental, special, consequential or punitive loss',
      'Nothing in these terms excludes or limits liability that cannot lawfully be excluded',
      'Changes to these terms',
      'Governing law and disputes',
      'Federal Republic of Nigeria',
      'mandatory protections',
      LEGAL_VERSION,
      LEGAL_EFFECTIVE_DATE,
      LEGAL_CONTACT_EMAIL,
    ]) {
      expect(termsText).toContain(phrase);
    }
    expect(termsHtml).toContain('href="../privacy/"');
    expect(termsHtml).toContain('href="../contribution/"');
    expect(termsHtml).toContain(
      'https://github.com/ichidera/DreamLand/blob/main/LICENSE',
    );
  });
});

describe('Data contribution page shell', () => {
  it('is a static page with local-only assets and links to Privacy and Terms', () => {
    expect(contributionHtml).toMatch(/^<!doctype html>/i);
    expect(contributionHtml).toContain('__SITE_URL__legal/contribution/');
    expect(contributionHtml).toContain('id="contribution-root"');
    expect(contributionHtml).toContain('/src/features/legal/contribution-main.tsx');
    expect(contributionHtml).toContain('href="../privacy/"');
    expect(contributionHtml).toContain('href="../terms/"');
    expect(contributionHtml).toContain('href="../../"');
    expect(contributionHtml).not.toMatch(/<script[^>]+src="https?:\/\//i);
    expect(contributionHtml).not.toMatch(/<link[^>]+href="https?:\/\//i);
    const shellText = visibleText(contributionHtml);
    expect(shellText).toContain('Version 1.0 · Effective 26 December 2026');
    expect(shellText).toContain('off by default');
    expect(shellText).toContain('no upload endpoint');
  });
});

describe('legal URL helpers and shared links', () => {
  it('normalises base paths and produces base-relative legal URLs', () => {
    expect(legalPageUrl(undefined, 'privacy')).toBe('/legal/privacy/');
    expect(legalPageUrl('', 'terms')).toBe('/legal/terms/');
    expect(legalPageUrl('/', 'contribution')).toBe('/legal/contribution/');
    expect(legalPageUrl('/DreamLand/', 'privacy')).toBe('/DreamLand/legal/privacy/');
    expect(legalPageUrl('/DreamLand', 'terms')).toBe('/DreamLand/legal/terms/');
  });

  it('renders Privacy Policy, Terms of Use and Data contribution links under a subpath', () => {
    const markup = renderToStaticMarkup(createElement(LegalLinks, { base: '/DreamLand/' }));
    expect(markup).toContain('aria-label="Privacy and legal"');
    expect(markup).toContain(`href="/DreamLand/legal/privacy/"`);
    expect(markup).toContain(`href="/DreamLand/legal/terms/"`);
    expect(markup).toContain(`href="/DreamLand/legal/contribution/"`);
    expect(markup).toContain(LEGAL_LINK_LABELS.privacy);
    expect(markup).toContain(LEGAL_LINK_LABELS.terms);
    expect(markup).toContain(LEGAL_LINK_LABELS.contribution);
  });

  it('can omit the contribution link for the photo import footer', () => {
    const markup = renderToStaticMarkup(
      createElement(LegalLinks, { base: '/', includeContribution: false }),
    );
    expect(markup).toContain('href="/legal/privacy/"');
    expect(markup).toContain('href="/legal/terms/"');
    expect(markup).not.toContain('log/contribution');
  });
});

describe('legal links on home, app, import and consent screens', () => {
  it('links all three legal pages from the static home page with no external runtime assets', () => {
    expect(homeHtml).toContain('href="./legal/privacy/"');
    expect(homeHtml).toContain('href="./legal/terms/"');
    expect(homeHtml).toContain('href="./legal/contribution/"');
    expect(homeText).toContain('Privacy Policy');
    expect(homeText).toContain('Terms of Use');
    expect(homeText).toContain('Data contribution');
    expect(homeHtml).not.toMatch(/<script\b[^>]*\bsrc=/i);
    expect(homeHtml).not.toMatch(/<link\b[^>]*\bhref="https?:\/\//i);
    expect(homeHtml).not.toMatch(/<img\b[^>]*\bsrc="https?:\/\//i);
  });

  it('links Privacy Policy, Terms of Use and Data contribution from the planner app footer', () => {
    const markup = renderToStaticMarkup(createElement(App));
    expect(markup).toContain('class="app-footer"');
    expect(markup).toContain('href="/legal/privacy/"');
    expect(markup).toContain('href="/legal/terms/"');
    expect(markup).toContain('href="/legal/contribution/"');
    expect(markup).toContain('Privacy Policy');
    expect(markup).toContain('Terms of Use');
  });

  it('links Privacy Policy and Terms of Use from the photo import footer', () => {
    const markup = renderToStaticMarkup(
      createElement(ImportSheet, { onClose: noop, onApply: noop }),
    );
    expect(markup).toContain('class="import-footer-legal"');
    expect(markup).toContain('href="/legal/privacy/"');
    expect(markup).toContain('href="/legal/terms/"');
    expect(markup).toContain('Privacy Policy');
    expect(markup).toContain('Terms of Use');
  });

  it('renders an off-by-default, honest consent screen with equal choices and policy links', () => {
    const markup = renderToStaticMarkup(
      createElement(ContributionScreen, { base: '/DreamLand/' }),
    );
    const text = visibleText(markup);
    expect(text).toContain('Choose whether to help improve plan-photo reading.');
    expect(text).toContain(
      `Version ${LEGAL_VERSION} · Effective ${LEGAL_EFFECTIVE_DATE} · Separate from the Terms of Use`,
    );
    expect(text).toContain('off by default');
    expect(text).toContain('nothing is pre-ticked');
    expect(text).toContain('No upload endpoint is connected in this hosted version.');
    expect(text).toContain(CONTRIBUTION_PURPOSE);
    expect(text).toContain('Corrected values (text)');
    expect(text).toContain('Small crops around the numbers (images)');
    expect(text).toContain('EXIF, GPS and other image metadata');
    expect(text).toContain('Whole plan photos: not requested.');
    expect(text).toContain('Layouts and app usage: not requested.');
    expect(text).toContain('we remove names and contact details');
    expect(text).toContain('Only share plans you own or have permission to share.');
    expect(text).toContain(String(CONTRIBUTION_IMAGE_RETENTION_DAYS));
    expect(text).toContain(String(CONTRIBUTION_LABEL_RETENTION_MONTHS));
    expect(text).toContain('cannot be taken back out of that model');
    expect(text).toContain('Delete what I\'ve shared');
    expect(text).toContain('Download contribution package');
    expect(text).toContain(LEGAL_CONTACT_EMAIL);

    expect(markup).toContain('href="/DreamLand/legal/privacy/"');
    expect(markup).toContain('href="/DreamLand/legal/terms/"');
    expect(tagFor(markup, 'contribution-switch')).not.toContain('checked');
    expect(tagFor(markup, 'contribution-values')).not.toContain('checked');
    expect(tagFor(markup, 'contribution-crops')).not.toContain('checked');
    expect(tagFor(markup, 'contribution-permission')).not.toContain('checked');
    expect(tagFor(markup, 'contribution-status')).toContain('is-off');
    expect(markup).toMatch(/data-testid="contribution-status"[^>]*>[\s\S]*?Consent is off/);
    expect(tagFor(markup, 'contribution-download')).toContain('disabled');
    expect(markup).toContain('data-testid="contribution-empty"');
    expect(markup).not.toContain('data-testid="contribution-json"');

    const noTag = tagFor(markup, 'contribution-no');
    const yesTag = tagFor(markup, 'contribution-yes');
    expect(noTag).toContain('class="legal-choice-button"');
    expect(yesTag).toContain('class="legal-choice-button"');
    expect(noTag).not.toContain('disabled');
    expect(yesTag).not.toContain('disabled');
    expect(text).toContain('No thanks — keep it off');
    expect(text).toContain('Allow selected items');
    expect(markup.indexOf('data-testid="contribution-no"')).toBeLessThan(
      markup.indexOf('data-testid="contribution-yes"'),
    );
  });
});

describe('sitemap includes the legal pages', () => {
  it('lists privacy, terms and contribution URLs', () => {
    const sitemap = readProjectFile('public/sitemap.xml');
    expect(sitemap).toContain('https://ichidera.github.io/DreamLand/legal/privacy/');
    expect(sitemap).toContain('https://ichidera.github.io/DreamLand/legal/terms/');
    expect(sitemap).toContain('https://ichidera.github.io/DreamLand/legal/contribution/');
  });
});
