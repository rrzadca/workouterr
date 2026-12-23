import { legalVersion } from '../legal/legal-details';
import { isConsentDue } from './consent-due';

const user = { id: '0b5f6c1e-6d3a-4f43-9c56-2f1c6f1d8e01', email: 'me@example.com' };

describe('isConsentDue', () => {
  it('asks an account that has accepted no version', () => {
    expect(isConsentDue(user)).toBe(true);
    expect(isConsentDue({ ...user, acceptedTermsVersion: null })).toBe(true);
  });

  it('asks an account that accepted an older version', () => {
    expect(isConsentDue({ ...user, acceptedTermsVersion: '2026-12-15' })).toBe(true);
    // Text order is date order for ISO dates, across months and years too.
    expect(isConsentDue({ ...user, acceptedTermsVersion: '2025-12-31' })).toBe(true);
    // Spec 063: the texts that name imported Strava activities ask again those who accepted spec 061's.
    expect(isConsentDue({ ...user, acceptedTermsVersion: '2026-12-21' })).toBe(true);
    // Task 71: so do the texts that name body measures those who accepted spec 063's.
    expect(isConsentDue({ ...user, acceptedTermsVersion: '2026-12-22' })).toBe(true);
    // Task 72: and the texts that name the chest instead of the neck those who accepted task 71's.
    expect(isConsentDue({ ...user, acceptedTermsVersion: '2026-12-23' })).toBe(true);
  });

  it("doesn't ask an account that accepted the version the app shows, or a newer one", () => {
    expect(isConsentDue({ ...user, acceptedTermsVersion: legalVersion })).toBe(false);
    // A tab opened before a deploy that changed the texts.
    expect(isConsentDue({ ...user, acceptedTermsVersion: '2099-01-01' })).toBe(false);
  });

  it('never asks a demo account', () => {
    expect(isConsentDue({ ...user, isDemo: true })).toBe(false);
  });
});
