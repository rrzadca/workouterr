import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestbedHarnessEnvironment } from '@angular/cdk/testing/testbed';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { RadButtonHarness } from '@rrzadca/radinf-ui/button/testing';
import { RadFormFieldHarness } from '@rrzadca/radinf-ui/form-field/testing';
import { RadFormInputTextHarness } from '@rrzadca/radinf-ui/form-inputs/form-input-text/testing';
import { provideRadIcons } from '@rrzadca/radinf-ui/icon';
import { TranslocoTestingModule } from '@jsverse/transloco';
import type { SettingsResponse } from '@workouterr/api-client';
import english from '../../../../../public/i18n/en.json';
import { AuthService } from '../../../core/auth/auth';
import { appIcons } from '../../../core/icons';
import { EmailPreference } from './email-preference';

describe('EmailPreference', () => {
  let httpTesting: HttpTestingController;
  const settings: SettingsResponse = {
    displayName: null,
    theme: null,
    restTimerSound: true,
    language: 'en',
    pendingEmail: null,
  };

  beforeEach(() => {
    // jsdom has no matchMedia; ThemeService (which the settings feed the account's theme) reads the system theme.
    window.matchMedia = vi.fn(() => ({
      matches: false,
      addEventListener: () => undefined,
    })) as unknown as typeof window.matchMedia;
    localStorage.clear();
    TestBed.configureTestingModule({
      imports: [
        TranslocoTestingModule.forRoot({
          langs: { en: english },
          translocoConfig: { availableLangs: ['en'], defaultLang: 'en' },
          preloadLangs: true,
        }),
      ],
      providers: [provideHttpClient(), provideHttpClientTesting(), provideRouter([]), provideRadIcons(appIcons)],
    });
    httpTesting = TestBed.inject(HttpTestingController);
  });

  afterEach(() => httpTesting.verify());

  // Logged in as me@example.com, with the account's settings answered with `loaded`.
  async function render(loaded: SettingsResponse = settings) {
    const auth = TestBed.inject(AuthService);
    const loading = auth.loadCurrentUser();
    httpTesting
      .expectOne('/api/auth/me')
      .flush({ id: '0b5f6c1e-6d3a-4f43-9c56-2f1c6f1d8e01', email: 'me@example.com' });
    await loading;

    const fixture = TestBed.createComponent(EmailPreference);
    fixture.detectChanges();
    httpTesting.expectOne('/api/settings').flush(loaded);
    await fixture.whenStable();

    const loader = TestbedHarnessEnvironment.loader(fixture);
    const element = fixture.nativeElement as HTMLElement;

    async function settle() {
      await new Promise((resolve) => setTimeout(resolve));
      await fixture.whenStable();
    }

    async function openForm() {
      await (await loader.getHarness(RadButtonHarness.with({ text: 'Change' }))).click();
      const newEmailField = await loader.getHarness(RadFormFieldHarness.with({ label: 'New email' }));
      const passwordField = await loader.getHarness(RadFormFieldHarness.with({ label: 'Password' }));
      return {
        newEmailField,
        passwordField,
        newEmail: await newEmailField.getHarness(RadFormInputTextHarness),
        password: await passwordField.getHarness(RadFormInputTextHarness),
        send: async () => (await loader.getHarness(RadButtonHarness.with({ text: 'Send verification link' }))).click(),
      };
    }

    return { element, loader, settle, openForm };
  }

  it('shows the current email', async () => {
    const { element } = await render();

    expect(element.querySelector('[data-testid="current-email"]')?.textContent).toContain('me@example.com');
  });

  it('asks for the change and shows it pending', async () => {
    const { element, settle, openForm } = await render();
    const { newEmail, password, send } = await openForm();

    await newEmail.setValue(' new@example.com ');
    await password.setValue('Correct-horse-1');
    await send();
    const request = httpTesting.expectOne({ method: 'POST', url: '/api/account/email' });
    expect(request.request.body).toEqual({ newEmail: 'new@example.com', password: 'Correct-horse-1' });
    request.flush({ ...settings, pendingEmail: 'new@example.com' });
    await settle();

    expect(element.querySelector('[data-testid="pending-email"]')?.textContent).toContain('new@example.com');
    expect(element.textContent).toContain('Waiting for confirmation');
  });

  it('refuses the current address without sending it', async () => {
    const { openForm } = await render();
    const { newEmailField, newEmail, password, send } = await openForm();

    await newEmail.setValue('Me@Example.com');
    await password.setValue('Correct-horse-1');
    await send();

    expect(await newEmailField.getErrors()).toEqual(["That's already your email."]);
  });

  it('shows a wrong password on the password field', async () => {
    const { settle, openForm } = await render();
    const { passwordField, newEmail, password, send } = await openForm();

    await newEmail.setValue('new@example.com');
    await password.setValue('Not-the-password');
    await send();
    httpTesting
      .expectOne({ method: 'POST', url: '/api/account/email' })
      .flush(
        { status: 400, errors: { Password: ['Incorrect password.'] } },
        { status: 400, statusText: 'Bad Request' },
      );
    await settle();

    expect(await passwordField.getErrors()).toEqual(['Wrong password.']);
  });

  it('sends the link again and cancels the change', async () => {
    const { element, loader, settle } = await render({ ...settings, pendingEmail: 'new@example.com' });

    await (await loader.getHarness(RadButtonHarness.with({ text: 'Send again' }))).click();
    httpTesting
      .expectOne({ method: 'POST', url: '/api/account/email/resend' })
      .flush(null, { status: 204, statusText: 'No Content' });
    await settle();
    expect(element.querySelector('[role="status"]')?.textContent).toContain("We've sent a new link.");

    await (await loader.getHarness(RadButtonHarness.with({ text: 'Cancel change' }))).click();
    httpTesting.expectOne({ method: 'DELETE', url: '/api/account/email' }).flush(settings);
    await settle();

    expect(element.querySelector('[data-testid="pending-email"]')).toBeNull();
    expect(await loader.getHarness(RadButtonHarness.with({ text: 'Change' }))).toBeTruthy();
  });
});
