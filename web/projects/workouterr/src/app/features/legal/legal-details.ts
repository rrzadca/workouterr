// What the legal pages state about who runs Workouterr, in one place for both languages and both pages: the texts
// (public/i18n/legal/<lang>.json) name each field as a `{{placeholder}}`, and the page fills it in.
export const legalDetails = {
  companyName: 'Radosław Rządca Usługi Informatyczne',
  companyAddress: 'ul. Piłsudskiego 139, 37-100 Łańcut',
  companyRegistration: 'NIP: 688-123-73-07',
  contactEmail: 'privacy@workouterr.app',
} as const;

// The version of the terms and the privacy policy: the date the current texts took effect, shown at the top of both
// pages. The one copy of the current version (spec 061, decision Q1): an account whose accepted version
// (`acceptedTermsVersion`, stored by the API) is older is asked again after login (`isConsentDue`). A change to either
// text gets a new date, the day it is deployed; git history keeps every earlier version.
// The API refuses a date more than one day ahead of today in UTC (`AcceptTerms`), and nobody gets past the consent page
// until it accepts it: a second change on the same day can take tomorrow's date, a third has to wait.
export const legalVersion = '2026-12-26';
