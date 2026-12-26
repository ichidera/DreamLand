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
  FEEDBACK_LINK_LABEL,
  FEEDBACK_URL,
  LEGAL_LAST_UPDATED_DATE,
  LEGAL_VERSION,
} from './content';
import { LEGAL_CONTACT_EMAIL, LEGAL_CONTACT_MAILTO } from './contact';
import { CONTRIBUTION_STATE_KEY } from './contribution';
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

function expectPlainFeedbackLink(html: string, label: string): void {
  expect(FEEDBACK_URL).not.toContain('?');
  const anchors = html.match(/<a\b[^>]*>Send feedback<\/a>/g) ?? [];
  expect(anchors.length, `${label} should include a Send feedback link`).toBeGreaterThan(0);
  for (const anchor of anchors) {
    expect(anchor).toContain(`href="${FEEDBACK_URL}"`);
    expect(anchor).toContain('target="_blank"');
    expect(anchor).toContain('rel="noopener noreferrer"');
    expect(anchor).not.toContain('?');
    expect(anchor).toContain(`>${FEEDBACK_LINK_LABEL}</a>`);
  }
}

function expectSafeEmailLinks(html: string, label: string): void {
  expect(LEGAL_CONTACT_MAILTO).toBe(`mailto:${LEGAL_CONTACT_EMAIL}`);
  expect(LEGAL_CONTACT_MAILTO).not.toContain('?');
  const anchors = [...html.matchAll(/<a\b[^>]*>[^<]*<\/a>/g)].map((match) => match[0]);
  const mailAnchors = anchors.filter(
    (anchor) => anchor.includes('href="mailto:') || anchor.includes(`>${LEGAL_CONTACT_EMAIL}</a>`),
  );
  expect(mailAnchors.length, `${label} should include a deletion/contribution email link`).toBeGreaterThan(0);
  for (const anchor of mailAnchors) {
    expect(anchor).toContain(`href="${LEGAL_CONTACT_MAILTO}"`);
    expect(anchor).toContain(`>${LEGAL_CONTACT_EMAIL}</a>`);
    expect(anchor).toContain('rel="nofollow"');
    expect(anchor).not.toContain('?');
  }
  expect(html).not.toMatch(/mailto:[^"'<>]*\?/);
}

function withLocalStorage<T>(entries: Record<string, string>, render: () => T): T {
  const original = Object.getOwnPropertyDescriptor(globalThis, 'localStorage');
  const store = new Map(Object.entries(entries));
  const fakeStorage: Storage = {
    get length() {
      return store.size;
    },
    clear: () => {
      store.clear();
    },
    getItem: (key) => store.get(key) ?? null,
    key: (index) => [...store.keys()][index] ?? null,
    removeItem: (key) => {
      store.delete(key);
    },
    setItem: (key, value) => {
      store.set(key, value);
    },
  };
  Object.defineProperty(globalThis, 'localStorage', {
    value: fakeStorage,
    configurable: true,
    writable: true,
  });
  try {
    return render();
  } finally {
    if (original) Object.defineProperty(globalThis, 'localStorage', original);
    else Reflect.deleteProperty(globalThis, 'localStorage');
  }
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
    expect(privacyHtml).toContain(`Version ${LEGAL_VERSION} · Last updated ${LEGAL_LAST_UPDATED_DATE}`);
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

  it('discloses the separate feedback site, stored fields and deletion limits', () => {
    for (const phrase of [
      'separate site run by the DreamLand project owner on Lovable\'s hosting',
      'project name',
      'the message',
      'feedback type',
      'tags',
      'timestamp',
      'a contact only if the sender chooses one',
      'Anonymous messages cannot be deleted afterwards because nothing identifies them',
      'Messages with a contact can be deleted on request',
      'The host may keep its own technical logs outside the project owner\'s control',
    ]) {
      expect(privacyText).toContain(phrase);
    }
    expectPlainFeedbackLink(privacyHtml, 'privacy page');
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
    expectSafeEmailLinks(privacyHtml, 'privacy page');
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
      LEGAL_LAST_UPDATED_DATE,
    ]) {
      expect(privacyText).toContain(phrase);
    }
    expect(privacyText).toContain('deletion contact under Data contributions');
    expect(privacyHtml).toContain('href="../terms/"');
    expect(privacyHtml).toContain('href="../contribution/"');
    expect(privacyHtml).toContain('href="../../"');
  });
});

describe('Terms of Use page', () => {
  it('is a static, versioned page that says DreamLand is visualization only and not advice', () => {
    expect(termsHtml).toMatch(/^<!doctype html>/i);
    expect(termsHtml).toContain(`Version ${LEGAL_VERSION} · Last updated ${LEGAL_LAST_UPDATED_DATE}`);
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
      LEGAL_LAST_UPDATED_DATE,
    ]) {
      expect(termsText).toContain(phrase);
    }
    expect(termsHtml).not.toContain('mailto:');
    expectPlainFeedbackLink(termsHtml, 'terms page');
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
    expect(shellText).toContain(`Version ${LEGAL_VERSION} · Last updated ${LEGAL_LAST_UPDATED_DATE}`);
    expect(shellText).toContain('off by default');
    expect(shellText).toContain('no upload endpoint');
    expect(contributionHtml).not.toContain(LEGAL_CONTACT_EMAIL);
    expectPlainFeedbackLink(contributionHtml, 'contribution shell footer');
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
    expectPlainFeedbackLink(markup, 'shared legal links');
  });

  it('can omit the contribution link for the photo import footer', () => {
    const markup = renderToStaticMarkup(
      createElement(LegalLinks, { base: '/', includeContribution: false }),
    );
    expect(markup).toContain('href="/legal/privacy/"');
    expect(markup).toContain('href="/legal/terms/"');
    expect(markup).not.toContain('log/contribution');
    expectPlainFeedbackLink(markup, 'photo import footer');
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
    expectPlainFeedbackLink(homeHtml, 'home page footer');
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
    expectPlainFeedbackLink(markup, 'planner footer');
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
    expectPlainFeedbackLink(markup, 'photo import footer');
  });

  it('renders an off-by-default, honest consent screen with equal choices and policy links', () => {
    const markup = renderToStaticMarkup(
      createElement(ContributionScreen, { base: '/DreamLand/' }),
    );
    const text = visibleText(markup);
    expect(text).toContain('Choose whether to help improve plan-photo reading.');
    expect(text).toContain(
      `Version ${LEGAL_VERSION} · Last updated ${LEGAL_LAST_UPDATED_DATE} · Separate from the Terms of Use`,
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
    expectSafeEmailLinks(markup, 'contribution consent screen');
    expectPlainFeedbackLink(markup, 'contribution consent screen');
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

  it('shows the local random contribution ID with the instruction to quote it in a deletion request', () => {
    const id = 'dlc-0123456789abcdef';
    const markup = withLocalStorage(
      {
        [CONTRIBUTION_STATE_KEY]: JSON.stringify({
          consent: true,
          consentVersion: '1.0',
          purposeId: 'plan-photo-reading-v1',
          grantedAt: '2026-12-26T10:05:00.000Z',
          selection: { values: true, crops: false },
          permissionConfirmed: true,
          excludedCorrectionIds: [],
          contributionId: id,
        }),
      },
      () => renderToStaticMarkup(createElement(ContributionScreen, { base: '/DreamLand/' })),
    );
    const text = visibleText(markup);
    expect(text).toContain('Your random contribution ID');
    expect(text).toContain(id);
    expect(text).toContain('Quote this ID in any deletion request');
  });

  it('limits the deletion/contribution email to required contexts and keeps docs and general pages free of it', () => {
    for (const path of [
      'index.html',
      'legal/terms/index.html',
      'legal/contribution/index.html',
      'README.md',
      'docs/CHANGELOG.md',
      'docs/About.md',
      'CONTRIBUTING.md',
    ]) {
      const content = readProjectFile(path);
      expect(content, path).not.toContain(LEGAL_CONTACT_EMAIL);
    }
    for (const path of ['legal/privacy/index.html', 'src/features/legal/contact.ts']) {
      const content = readProjectFile(path);
      expect(content, path).toContain(LEGAL_CONTACT_EMAIL);
      expect(content, path).not.toContain('TODO(contact)');
    }
    expect(readProjectFile('src/features/legal/content.ts')).not.toContain(LEGAL_CONTACT_EMAIL);
    const contributionSource = readProjectFile('src/features/legal/ContributionScreen.tsx');
    expect(contributionSource).toContain('LEGAL_CONTACT_EMAIL');
    expect(contributionSource).toContain('LEGAL_CONTACT_MAILTO');
    expect(contributionSource).not.toContain('TODO(contact)');
    expect(readProjectFile('legal/privacy/index.html').match(/href="mailto:/g)).toHaveLength(2);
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
