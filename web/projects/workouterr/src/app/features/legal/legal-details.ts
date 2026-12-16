// What the legal pages state about who runs Workouterr, in one place for both languages and both pages: the texts
// (public/i18n/legal/<lang>.json) name each field as a `{{placeholder}}`, and the page fills it in.
// TODO before launch: the company's real details replace the bracketed placeholders.
export const legalDetails = {
  companyName: '[COMPANY NAME]',
  companyAddress: '[REGISTERED ADDRESS]',
  companyRegistration: 'NIP [NIP], KRS [KRS]',
  contactEmail: 'privacy@workouterr.app',
} as const;

// The version of the terms and the privacy policy: the date the current texts took effect, shown at the top of both
// pages and sent with a registration (`acceptedTermsVersion`), which the API stores with the account. A change to
// either text gets a new date.
export const legalVersion = '2026-12-16';
