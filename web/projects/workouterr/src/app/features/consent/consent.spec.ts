import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestbedHarnessEnvironment } from '@angular/cdk/testing/testbed';
import { Component } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import { RadButtonHarness } from '@rrzadca/radinf-ui/button/testing';
import { RadFormInputCheckboxHarness } from '@rrzadca/radinf-ui/form-inputs/form-input-checkbox/testing';
import { provideRadIcons } from '@rrzadca/radinf-ui/icon';
import { TranslocoTestingModule } from '@jsverse/transloco';
import english from '../../../../public/i18n/en.json';
import polish from '../../../../public/i18n/pl.json';
import { AuthService } from '../../core/auth/auth';
import { appIcons } from '../../core/icons';
import { legalVersion } from '../legal/legal-details';
import { Consent } from './consent';

@Component({ template: '' })
class EmptyPage {}

const user = { id: '0b5f6c1e-6d3a-4f43-9c56-2f1c6f1d8e01', email: 'me@example.com' };

describe('Consent', () => {
  let httpTesting: HttpTestingController;

  beforeEach(() => {
    localStorage.clear();
    TestBed.configureTestingModule({
      imports: [
        TranslocoTestingModule.forRoot({
          langs: { en: english, pl: polish },
          translocoConfig: { availableLangs: ['en', 'pl'], defaultLang: 'en' },
          preloadLangs: true,
        }),
      ],
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        provideRouter([
          { path: '', component: EmptyPage },
          { path: 'history', component: EmptyPage },
          { path: 'login', component: EmptyPage },
          { path: 'consent', component: Consent },
        ]),
        provideRadIcons(appIcons),
      ],
    });
    httpTesting = TestBed.inject(HttpTestingController);
  });

  // Every test ends here: the page made no request but the ones each test answers (no settings, sessions, plan or
  // Strava before consent: AC-15).
  afterEach(() => httpTesting.verify());

  async function render(url = '/consent?next=%2Fhistory') {
    const router = TestBed.inject(Router);
    await router.navigateByUrl(url);
    const fixture = TestBed.createComponent(Consent);
    const element = fixture.nativeElement as HTMLElement;
    const loader = TestbedHarnessEnvironment.loader(fixture);
    const terms = await loader.getHarness(RadFormInputCheckboxHarness.with({ label: /^I accept the terms/ }));
    const workoutData = await loader.getHarness(RadFormInputCheckboxHarness.with({ label: /^I consent/ }));
    const continueButton = await loader.getHarness(RadButtonHarness.with({ text: 'Continue' }));
    const logOutButton = await loader.getHarness(RadButtonHarness.with({ text: 'Log out' }));

    // The submission's action runs over several promises after the response arrives.
    async function settle() {
      await new Promise((resolve) => setTimeout(resolve, 20));
      await fixture.whenStable();
    }

    return { router, element, terms, workoutData, continueButton, logOutButton, settle };
  }

  // Task 91, AC-26
  it.each([
    {
      language: 'en',
      texts: english,
      purpose: 'to show them back to me in the app and to work out estimates from them.',
    },
    {
      language: 'pl',
      texts: polish,
      purpose: 'w celu pokazywania mi ich w aplikacji i obliczania na ich podstawie szacunkowych wartości.',
    },
  ])('asks for consent to the estimates too, in $language', ({ texts, purpose }) => {
    expect(texts.consent.workoutData).toContain(purpose);
  });

  it('keeps Continue disabled until both boxes are ticked', async () => {
    const { terms, workoutData, continueButton } = await render();
    expect(await continueButton.isDisabled()).toBe(true);

    await terms.check();
    expect(await continueButton.isDisabled()).toBe(true);

    await terms.uncheck();
    await workoutData.check();
    expect(await continueButton.isDisabled()).toBe(true);

    await terms.check();
    expect(await continueButton.isDisabled()).toBe(false);
  });

  it('sends the version this build shows, then opens the page that was asked for', async () => {
    const { router, terms, workoutData, continueButton, settle } = await render();
    await terms.check();
    await workoutData.check();

    await continueButton.click();
    const acceptance = httpTesting.expectOne('/api/account/terms');
    expect(acceptance.request.method).toBe('POST');
    expect(acceptance.request.body).toEqual({ version: legalVersion });
    acceptance.flush({ ...user, acceptedTermsVersion: legalVersion });
    await settle();

    expect(router.url).toBe('/history');
    expect(TestBed.inject(AuthService).currentUser()?.acceptedTermsVersion).toBe(legalVersion);
  });

  it('opens the start page when no page was asked for', async () => {
    const { router, terms, workoutData, continueButton, settle } = await render('/consent');
    await terms.check();
    await workoutData.check();

    await continueButton.click();
    httpTesting.expectOne('/api/account/terms').flush({ ...user, acceptedTermsVersion: legalVersion });
    await settle();

    expect(router.url).toBe('/');
  });

  it('shows an error and keeps the boxes ticked when the acceptance fails, and tries again', async () => {
    const { router, element, terms, workoutData, continueButton, settle } = await render();
    await terms.check();
    await workoutData.check();

    await continueButton.click();
    httpTesting.expectOne('/api/account/terms').error(new ProgressEvent('error'));
    await settle();

    expect(element.querySelector('[role="alert"]')?.textContent).toContain("Couldn't reach Workouterr");
    expect(await terms.isChecked()).toBe(true);
    expect(await workoutData.isChecked()).toBe(true);
    expect(router.url).toBe('/consent?next=%2Fhistory');

    await continueButton.click();
    httpTesting.expectOne('/api/account/terms').flush({ ...user, acceptedTermsVersion: legalVersion });
    await settle();
    expect(router.url).toBe('/history');
  });

  it('logs out and shows the login page', async () => {
    const { router, logOutButton, settle } = await render();

    await logOutButton.click();
    httpTesting.expectOne('/api/auth/logout').flush(null, { status: 204, statusText: 'No Content' });
    await settle();

    expect(router.url).toBe('/login');
  });

  it('links the terms and the privacy policy in a new tab, so the ticks stay', async () => {
    const { element } = await render();

    const links = [...element.querySelectorAll('rad-form-input-checkbox a')].map((link) => [
      link.getAttribute('href'),
      link.getAttribute('target'),
    ]);
    expect(links).toEqual([
      ['/terms', '_blank'],
      ['/privacy', '_blank'],
    ]);
  });

  // Task 71, AC-28
  it('asks for consent to body measures too', async () => {
    const { element } = await render();

    expect(element.textContent).toContain('processing my workout data and body measures');
    expect(element.textContent).toContain('keeping your workout data and body measures');
  });

  it('names the version of the texts', async () => {
    const { element } = await render();

    // The version as the page writes it in English ("December 22, 2026").
    const [year, month, day] = legalVersion.split('-').map(Number);
    const date = new Intl.DateTimeFormat('en', { dateStyle: 'long', timeZone: 'UTC' }).format(
      new Date(Date.UTC(year, month - 1, day)),
    );
    expect(element.textContent).toContain(date);
  });

  // Task 89, AC-5 and AC-12
  it('has the footer, whose legal links open in a new tab', async () => {
    const { element } = await render();

    expect(element.querySelectorAll('app-page-footer')).toHaveLength(1);
    const targets = [...element.querySelectorAll<HTMLAnchorElement>('app-page-footer a[href^="/"]')].map(
      (link) => link.target,
    );
    expect(targets).toEqual(['_blank', '_blank']);
  });
});
