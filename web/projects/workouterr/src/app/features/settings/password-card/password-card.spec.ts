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
import english from '../../../../../public/i18n/en.json';
import { appIcons } from '../../../core/icons';
import { PasswordCard } from './password-card';

describe('PasswordCard', () => {
  let httpTesting: HttpTestingController;

  beforeEach(() => {
    // jsdom has no matchMedia; ThemeService (reached through AccountSettingsService) reads the system theme.
    window.matchMedia = vi.fn(() => ({
      matches: false,
      addEventListener: () => undefined,
    })) as unknown as typeof window.matchMedia;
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

  async function render() {
    const fixture = TestBed.createComponent(PasswordCard);
    const loader = TestbedHarnessEnvironment.loader(fixture);
    const currentPasswordField = await loader.getHarness(RadFormFieldHarness.with({ label: 'Current password' }));
    const newPasswordField = await loader.getHarness(RadFormFieldHarness.with({ label: 'New password' }));
    const submitButton = await loader.getHarness(RadButtonHarness.with({ text: 'Change password' }));

    async function settle() {
      await new Promise((resolve) => setTimeout(resolve));
      await fixture.whenStable();
    }

    return {
      element: fixture.nativeElement as HTMLElement,
      currentPasswordField,
      newPasswordField,
      currentPassword: await currentPasswordField.getHarness(RadFormInputTextHarness),
      newPassword: await newPasswordField.getHarness(RadFormInputTextHarness),
      submit: () => submitButton.click(),
      settle,
    };
  }

  it('changes the password, says so and empties the form', async () => {
    const { element, currentPassword, newPassword, newPasswordField, submit, settle } = await render();

    await currentPassword.setValue('Correct-horse-1');
    await newPassword.setValue('A-new-password-1');
    await submit();
    const request = httpTesting.expectOne({ method: 'POST', url: '/api/account/password' });
    expect(request.request.body).toEqual({ currentPassword: 'Correct-horse-1', newPassword: 'A-new-password-1' });
    request.flush(null, { status: 204, statusText: 'No Content' });
    await settle();

    expect(element.querySelector('[role="status"]')?.textContent).toContain('Every other device was logged out');
    expect(await newPassword.getValue()).toBe('');
    expect(await newPasswordField.hasErrors()).toBe(false);
  });

  it('refuses a short new password without sending it', async () => {
    const { currentPassword, newPassword, newPasswordField, submit } = await render();

    await currentPassword.setValue('Correct-horse-1');
    await newPassword.setValue('short');
    await submit();

    expect(await newPasswordField.getErrors()).toEqual(['Use at least 12 characters.']);
  });

  it('shows a wrong current password on its field', async () => {
    const { currentPassword, currentPasswordField, newPassword, submit, settle } = await render();

    await currentPassword.setValue('Not-the-password');
    await newPassword.setValue('A-new-password-1');
    await submit();
    httpTesting
      .expectOne({ method: 'POST', url: '/api/account/password' })
      .flush(
        { status: 400, errors: { CurrentPassword: ['Incorrect password.'] } },
        { status: 400, statusText: 'Bad Request' },
      );
    await settle();

    expect(await currentPasswordField.getErrors()).toEqual(['Wrong password.']);
  });

  it('says so after too many attempts', async () => {
    const { element, currentPassword, newPassword, submit, settle } = await render();

    await currentPassword.setValue('Correct-horse-1');
    await newPassword.setValue('A-new-password-1');
    await submit();
    httpTesting
      .expectOne({ method: 'POST', url: '/api/account/password' })
      .flush(null, { status: 429, statusText: 'Too Many Requests' });
    await settle();

    expect(element.querySelector('[role="alert"]')?.textContent).toContain('Too many attempts');
  });
});
