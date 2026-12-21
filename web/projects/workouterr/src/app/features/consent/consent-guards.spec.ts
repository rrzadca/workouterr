import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { Component } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import { requireLoggedOut, requireLogin } from '../../core/auth/auth-guards';
import { legalVersion } from '../legal/legal-details';
import { requireConsent, requireConsentDue } from './consent-guards';

@Component({ template: '' })
class EmptyPage {}

const user = { id: '0b5f6c1e-6d3a-4f43-9c56-2f1c6f1d8e01', email: 'me@example.com' };

describe('Consent guards', () => {
  let httpTesting: HttpTestingController;
  let router: Router;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        // As in app.routes.ts: the shell behind both guards, in this order.
        provideRouter([
          { path: 'login', component: EmptyPage, canActivate: [requireLoggedOut] },
          { path: 'consent', component: EmptyPage, canActivate: [requireConsentDue] },
          {
            path: '',
            component: EmptyPage,
            canActivate: [requireLogin, requireConsent],
            children: [
              { path: '', component: EmptyPage },
              { path: 'history', component: EmptyPage },
            ],
          },
        ]),
      ],
    });
    httpTesting = TestBed.inject(HttpTestingController);
    router = TestBed.inject(Router);
  });

  afterEach(() => httpTesting.verify());

  // Navigates, answers /api/auth/me (asked once, whichever guard asks first), and resolves with the URL the guards end
  // on.
  async function navigateAnsweringMe(url: string, answer: (request: ReturnType<typeof httpTesting.expectOne>) => void) {
    const navigation = router.navigateByUrl(url);
    await new Promise((resolve) => setTimeout(resolve));
    answer(httpTesting.expectOne('/api/auth/me'));
    await navigation;
    return router.url;
  }

  it('sends an account that has accepted nothing to the consent page, remembering where it was going', async () => {
    expect(await navigateAnsweringMe('/history', (me) => me.flush(user))).toBe('/consent?next=%2Fhistory');
  });

  it('sends an account that accepted an older version to the consent page', async () => {
    expect(await navigateAnsweringMe('/', (me) => me.flush({ ...user, acceptedTermsVersion: '2026-01-01' }))).toBe(
      '/consent?next=%2F',
    );
  });

  it('lets an account that accepted the current version in', async () => {
    expect(
      await navigateAnsweringMe('/history', (me) => me.flush({ ...user, acceptedTermsVersion: legalVersion })),
    ).toBe('/history');
  });

  it('lets a demo account in without asking', async () => {
    expect(await navigateAnsweringMe('/history', (me) => me.flush({ ...user, isDemo: true }))).toBe('/history');
  });

  it('sends a logged-out visitor to the login page, not the consent page', async () => {
    expect(
      await navigateAnsweringMe('/history', (me) => me.flush(null, { status: 401, statusText: 'Unauthorized' })),
    ).toBe('/login');
  });

  it('shows the consent page only while consent is due', async () => {
    expect(await navigateAnsweringMe('/consent', (me) => me.flush(user))).toBe('/consent');
  });

  it('sends an account with nothing to accept from the consent page to the start page', async () => {
    expect(
      await navigateAnsweringMe('/consent', (me) => me.flush({ ...user, acceptedTermsVersion: legalVersion })),
    ).toBe('/');
  });

  it('sends a logged-out visitor from the consent page to the login page', async () => {
    expect(
      await navigateAnsweringMe('/consent', (me) => me.flush(null, { status: 401, statusText: 'Unauthorized' })),
    ).toBe('/login');
  });
});
