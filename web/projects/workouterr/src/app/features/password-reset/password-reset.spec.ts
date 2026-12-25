import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestbedHarnessEnvironment } from '@angular/cdk/testing/testbed';
import { Component } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import { RadButtonHarness } from '@rrzadca/radinf-ui/button/testing';
import { RadFormFieldHarness } from '@rrzadca/radinf-ui/form-field/testing';
import { RadFormInputTextHarness } from '@rrzadca/radinf-ui/form-inputs/form-input-text/testing';
import { provideRadIcons } from '@rrzadca/radinf-ui/icon';
import { TranslocoTestingModule } from '@jsverse/transloco';
import english from '../../../../public/i18n/en.json';
import { appIcons } from '../../core/icons';
import { ForgotPassword } from './forgot-password/forgot-password';
import { ResetPassword } from './reset-password/reset-password';

@Component({ template: '' })
class EmptyPage {}

const userId = '0b5f6c1e-6d3a-4f43-9c56-2f1c6f1d8e01';

describe('Password reset pages', () => {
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
          { path: 'forgot-password', component: ForgotPassword },
          { path: 'reset-password', component: ResetPassword },
        ]),
        provideRadIcons(appIcons),
      ],
    });
    httpTesting = TestBed.inject(HttpTestingController);
  });

  afterEach(() => httpTesting.verify());

  async function settleFor(fixture: { whenStable: () => Promise<unknown> }) {
    await new Promise((resolve) => setTimeout(resolve));
    await fixture.whenStable();
  }

  describe('ForgotPassword', () => {
    it('sends the link and says to check the inbox', async () => {
      const fixture = TestBed.createComponent(ForgotPassword);
      const loader = TestbedHarnessEnvironment.loader(fixture);
      const email = await (
        await loader.getHarness(RadFormFieldHarness.with({ label: 'Email' }))
      ).getHarness(RadFormInputTextHarness);

      await email.setValue(' me@example.com ');
      await (await loader.getHarness(RadButtonHarness.with({ text: 'Send reset link' }))).click();
      const request = httpTesting.expectOne({ method: 'POST', url: '/api/auth/forgot-password' });
      expect(request.request.body).toEqual({ email: 'me@example.com' });
      request.flush(null, { status: 202, statusText: 'Accepted' });
      await settleFor(fixture);
      fixture.detectChanges();

      expect((fixture.nativeElement as HTMLElement).querySelector('[role="status"]')?.textContent).toContain(
        "If an account uses me@example.com, we've sent it a link",
      );
    });

    it('says so after too many requests', async () => {
      const fixture = TestBed.createComponent(ForgotPassword);
      const loader = TestbedHarnessEnvironment.loader(fixture);
      const email = await (
        await loader.getHarness(RadFormFieldHarness.with({ label: 'Email' }))
      ).getHarness(RadFormInputTextHarness);

      await email.setValue('me@example.com');
      await (await loader.getHarness(RadButtonHarness.with({ text: 'Send reset link' }))).click();
      httpTesting
        .expectOne({ method: 'POST', url: '/api/auth/forgot-password' })
        .flush(null, { status: 429, statusText: 'Too Many Requests' });
      await settleFor(fixture);
      fixture.detectChanges();

      expect((fixture.nativeElement as HTMLElement).querySelector('[role="alert"]')?.textContent).toContain(
        'Too many attempts',
      );
    });
  });

  describe('ResetPassword', () => {
    async function render(query: string) {
      await TestBed.inject(Router).navigateByUrl(`/reset-password${query}`);
      const fixture = TestBed.createComponent(ResetPassword);
      fixture.detectChanges();
      return {
        fixture,
        loader: TestbedHarnessEnvironment.loader(fixture),
        element: fixture.nativeElement as HTMLElement,
      };
    }

    async function submitNewPassword(loader: ReturnType<typeof TestbedHarnessEnvironment.loader>, value: string) {
      const field = await loader.getHarness(RadFormFieldHarness.with({ label: 'New password' }));
      await (await field.getHarness(RadFormInputTextHarness)).setValue(value);
      await (await loader.getHarness(RadButtonHarness.with({ text: 'Set password' }))).click();
      return field;
    }

    it('sets the new password with the link and says every device was logged out', async () => {
      const { fixture, loader, element } = await render(`?user=${userId}&token=link-token`);

      await submitNewPassword(loader, 'A-new-password-1');
      const request = httpTesting.expectOne({ method: 'POST', url: '/api/auth/reset-password' });
      expect(request.request.body).toEqual({ userId, token: 'link-token', newPassword: 'A-new-password-1' });
      request.flush(null, { status: 204, statusText: 'No Content' });
      await settleFor(fixture);
      fixture.detectChanges();

      expect(element.querySelector('[role="status"]')?.textContent).toContain('Every device was logged out');
    });

    it('refuses a short password without sending it', async () => {
      const { loader } = await render(`?user=${userId}&token=link-token`);

      const field = await submitNewPassword(loader, 'short');

      expect(await field.getErrors()).toEqual(['Use at least 12 characters.']);
    });

    it("says the link can't be used when the API doesn't know it", async () => {
      const { fixture, loader, element } = await render(`?user=${userId}&token=link-token`);

      await submitNewPassword(loader, 'A-new-password-1');
      httpTesting
        .expectOne({ method: 'POST', url: '/api/auth/reset-password' })
        .flush(null, { status: 404, statusText: 'Not Found' });
      await settleFor(fixture);
      fixture.detectChanges();

      expect(element.textContent).toContain("This link can't be used");
    });

    it("says the link can't be used without its token", async () => {
      const { element } = await render(`?user=${userId}`);

      expect(element.textContent).toContain("This link can't be used");
    });
  });

  // Task 89, AC-5
  it.each([ForgotPassword, ResetPassword])('has the footer on %o', async (page) => {
    const fixture = TestBed.createComponent<ForgotPassword | ResetPassword>(page);
    await settleFor(fixture);

    expect((fixture.nativeElement as HTMLElement).querySelectorAll('app-page-footer')).toHaveLength(1);
  });
});
