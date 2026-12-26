/**
 * Shared legal copy metadata.
 *
 * The static legal HTML pages mirror these values so the pages can be read
 * without JavaScript. `legal-pages.test.ts` checks that they stay in sync.
 */
export const LEGAL_VERSION = '1.0';
export const LEGAL_LAST_UPDATED_DATE = '26 December 2026';
export const LEGAL_LAST_UPDATED_DATE_ISO = '2026-12-26';

/** Plain outbound link for general contact and feedback; no query parameters. */
export const FEEDBACK_URL = 'https://ichiderafeedback.lovable.app/';
export const FEEDBACK_LINK_LABEL = 'Send feedback';

/**
 * TODO(contact): The project email alias for deletion requests and contribution
 * packages is still the literal `<ALIAS>` placeholder supplied in the request.
 * Replace this TODO and the matching page notices with the confirmed alias
 * before launch; do not reuse the removed personal address or invent one.
 */
export const LEGAL_CONTACT_EMAIL_TODO =
  'TODO(contact): configure the project email alias for deletion requests and contribution packages before launch.';

export const CONTRIBUTION_NOTICE_VERSION = '1.0';
export const CONTRIBUTION_PURPOSE_ID = 'plan-photo-reading-v1';
export const CONTRIBUTION_PURPOSE = "improve the app's ability to read plan photos";
export const CONTRIBUTION_IMAGE_RETENTION_DAYS = 90;
export const CONTRIBUTION_LABEL_RETENTION_MONTHS = 12;
export const CONTRIBUTION_DELETION_DAYS = 30;

export const CONTRIBUTION_LICENSE_TEXT =
  "You keep ownership of your contribution. By sending a contribution package, you give the DreamLand maintainer permission to use the selected items only to improve the app's ability to read plan photos. DreamLand will not sell it, use it for advertising, share it with researchers or other third parties, publish it in a dataset or model, or use it to train someone else's model without asking you separately.";

export const CONTRIBUTION_RETENTION_TEXT =
  'Raw crops and the email containing them are deleted once used for labelling and in any event within 90 days of receipt. Corrected values and labels are kept for up to 12 months. Once data has trained or tuned a model it cannot be removed from that model.';
