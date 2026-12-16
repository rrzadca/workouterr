// What the legal pages state about who runs Workouterr, in one place for both languages and both pages: the texts
// (public/i18n/legal/<lang>.json) name each field as a `{{placeholder}}`, and the page fills it in.
export const legalDetails = {
  companyName: 'Radosław Rządca Usługi Informatyczne',
  companyAddress: 'ul. Piłsudskiego 139, 37-100 Łańcut',
  companyRegistration: 'NIP: 688-123-73-07',
  contactEmail: 'privacy@workouterr.app',
} as const;

// The version of the terms and the privacy policy: the date the current texts took effect, shown at the top of both
// pages and sent with a registration (`acceptedTermsVersion`), which the API stores with the account. A change to
// either text gets a new date.
export const legalVersion = '2026-12-16';
