import type { CurrentUserResponseOutput } from '@workouterr/api-client';
import { legalVersion } from '../legal/legal-details';

// Whether the account must accept the terms and the privacy policy before anything else (project scope, Privacy): it
// has accepted no version, or one older than the texts this build shows. A demo is never asked. Versions are ISO dates
// (`YYYY-MM-DD`), whose text order is their date order, so they are compared as they are.
export function isConsentDue(user: CurrentUserResponseOutput): boolean {
  if (user.isDemo) {
    return false;
  }
  return !user.acceptedTermsVersion || user.acceptedTermsVersion < legalVersion;
}
