import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestbedHarnessEnvironment } from '@angular/cdk/testing/testbed';
import { Component } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import { RadButtonHarness } from '@rrzadca/radinf-ui/button/testing';
import { provideRadIcons } from '@rrzadca/radinf-ui/icon';
import { TranslocoTestingModule } from '@jsverse/transloco';
import english from '../../../../public/i18n/en.json';
import { AuthService } from '../../core/auth/auth';
import { appIcons } from '../../core/icons';
import { ConfirmEmailChange } from './confirm-email-change';

@Component({ template: '' })
class EmptyPage {}

const userId = '0b5f6c1e-6d3a-4f43-9c56-2f1c6f1d8e01';

describe('ConfirmEmailChange', () => {
  let httpTesting: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({
      imports: [
        TranslocoTestingModule.forRoot({
          langs: { en: english },
          translocoConfig: { availableLangs: ['en'], defaultLang: 'en' },
          preloadLangs: true,
        }),
      ],
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        provideRouter([
          { path: 'login', component: EmptyPage },
          { path: 'confirm-email-change', component: ConfirmEmailChange },
        ]),
        provideRadIcons(appIcons),
      ],
    });
    httpTesting = TestBed.inject(HttpTestingController);
  });

  afterEach(() => httpTesting.verify());

  async function render(query: string) {
    await TestBed.inject(Router).navigateByUrl(`/confirm-email-change${query}`);
    const fixture = TestBed.createComponent(ConfirmEmailChange);
    fixture.detectChanges();

    async function settle() {
      await new Promise((resolve) => setTimeout(resolve));
      await fixture.whenStable();
      fixture.detectChanges();
    }

    return { fixture, element: fixture.nativeElement as HTMLElement, settle };
  }

  it('confirms on opening, and forgets the login this device may have had', async () => {
    const auth = TestBed.inject(AuthService);
    const loading = auth.loadCurrentUser();
    httpTesting.expectOne('/api/auth/me').flush({ id: userId, email: 'old@example.com' });
    await loading;
    const { element, settle } = await render(`?user=${userId}&token=link-token`);

    const request = httpTesting.expectOne({ method: 'POST', url: '/api/auth/confirm-email-change' });
    expect(request.request.body).toEqual({ userId, token: 'link-token' });
    request.flush(null, { status: 204, statusText: 'No Content' });
    await settle();

    expect(element.querySelector('[role="status"]')?.textContent).toContain('Log in with your new email');
    expect(auth.currentUser()).toBeUndefined();
  });

  it("says the link can't be used when the API doesn't know it", async () => {
    const { element, settle } = await render(`?user=${userId}&token=link-token`);

    httpTesting
      .expectOne({ method: 'POST', url: '/api/auth/confirm-email-change' })
      .flush(null, { status: 404, statusText: 'Not Found' });
    await settle();

    expect(element.textContent).toContain("This link can't be used");
  });

  it('offers to try again when the API is out of reach', async () => {
    const { fixture, element, settle } = await render(`?user=${userId}&token=link-token`);

    httpTesting
      .expectOne({ method: 'POST', url: '/api/auth/confirm-email-change' })
      .flush(null, { status: 0, statusText: 'Unknown Error' });
    await settle();
    expect(element.querySelector('[role="alert"]')?.textContent).toContain("Couldn't reach Workouterr");

    await (
      await TestbedHarnessEnvironment.loader(fixture).getHarness(RadButtonHarness.with({ text: 'Try again' }))
    ).click();
    httpTesting
      .expectOne({ method: 'POST', url: '/api/auth/confirm-email-change' })
      .flush(null, { status: 204, statusText: 'No Content' });
    await settle();

    expect(element.textContent).toContain('Email changed');
  });

  // Task 89, AC-5
  it('has the footer', async () => {
    const { element, settle } = await render('');
    await settle();

    expect(element.querySelectorAll('app-page-footer')).toHaveLength(1);
  });
});
