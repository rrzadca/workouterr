import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestbedHarnessEnvironment } from '@angular/cdk/testing/testbed';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { RadButtonHarness } from '@rrzadca/radinf-ui/button/testing';
import { RadCardHarness } from '@rrzadca/radinf-ui/card/testing';
import { RadFormFieldHarness } from '@rrzadca/radinf-ui/form-field/testing';
import { RadFormInputRadioHarness } from '@rrzadca/radinf-ui/form-inputs/form-input-radio/testing';
import { RadFormInputSwitchHarness } from '@rrzadca/radinf-ui/form-inputs/form-input-switch/testing';
import { RadFormInputTextHarness } from '@rrzadca/radinf-ui/form-inputs/form-input-text/testing';
import { provideRadIcons } from '@rrzadca/radinf-ui/icon';
import { TranslocoTestingModule } from '@jsverse/transloco';
import type { SettingsResponse } from '@workouterr/api-client';
import english from '../../../../../public/i18n/en.json';
import polish from '../../../../../public/i18n/pl.json';
import { AuthService } from '../../../core/auth/auth';
import { appIcons } from '../../../core/icons';
import { PreferencesCard } from './preferences-card';

describe('PreferencesCard', () => {
  let httpTesting: HttpTestingController;
  const savedSettings: SettingsResponse = { displayName: 'Rad', theme: null, restTimerSound: true, language: 'en' };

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
          langs: { en: english, pl: polish },
          translocoConfig: { availableLangs: ['en', 'pl'], defaultLang: 'en', reRenderOnLangChange: true },
          preloadLangs: true,
        }),
      ],
      providers: [provideHttpClient(), provideHttpClientTesting(), provideRouter([]), provideRadIcons(appIcons)],
    });
    httpTesting = TestBed.inject(HttpTestingController);
  });

  afterEach(() => httpTesting.verify());

  // Logged in, then the card, with the account's settings answered with `savedSettings`.
  async function render() {
    const auth = TestBed.inject(AuthService);
    const loading = auth.loadCurrentUser();
    httpTesting
      .expectOne('/api/auth/me')
      .flush({ id: '0b5f6c1e-6d3a-4f43-9c56-2f1c6f1d8e01', email: 'me@example.com' });
    await loading;

    const fixture = TestBed.createComponent(PreferencesCard);
    fixture.detectChanges();
    httpTesting.expectOne('/api/settings').flush(savedSettings);
    await fixture.whenStable();

    const loader = TestbedHarnessEnvironment.loader(fixture);
    const displayNameField = await loader.getHarness(RadFormFieldHarness.with({ label: 'Display name' }));
    const displayName = await displayNameField.getHarness(RadFormInputTextHarness);
    const saveButton = await loader.getHarness(RadButtonHarness.with({ text: 'Save' }));
    const soundSwitch = await loader.getHarness(RadFormInputSwitchHarness.with({ label: 'Sound when rest ends' }));
    // Each language is named in itself, so these labels never change with the page's language.
    const englishOption = await loader.getHarness(RadFormInputRadioHarness.with({ label: 'English' }));
    const polishOption = await loader.getHarness(RadFormInputRadioHarness.with({ label: 'Polski' }));

    // The save runs over several promises after the response arrives.
    async function settle() {
      await new Promise((resolve) => setTimeout(resolve));
      await fixture.whenStable();
    }

    return {
      card: await loader.getHarness(RadCardHarness),
      element: fixture.nativeElement as HTMLElement,
      displayNameField,
      displayName,
      saveButton,
      soundSwitch,
      englishOption,
      polishOption,
      settle,
    };
  }

  it('shows the saved settings and the language on screen', async () => {
    const { displayName, soundSwitch, englishOption } = await render();

    expect(await displayName.getValue()).toBe('Rad');
    expect(await soundSwitch.isChecked()).toBe(true);
    expect(await englishOption.isChecked()).toBe(true);
  });

  // Task 134, AC-4
  it('is expanded at first, and keeps what was typed when collapsed and expanded again', async () => {
    const { card, displayName } = await render();
    expect(await card.isExpanded()).toBe(true);

    await displayName.setValue('Radek');
    await card.toggle();
    expect(await card.isExpanded()).toBe(false);
    await card.toggle();

    expect(await card.isExpanded()).toBe(true);
    expect(await displayName.getValue()).toBe('Radek');
  });

  it('saves the display name and shows what the API kept', async () => {
    const { displayName, saveButton, settle } = await render();

    await displayName.setValue('  Radek ');
    await saveButton.click();
    const save = httpTesting.expectOne({ method: 'PATCH', url: '/api/settings' });
    expect(save.request.body).toEqual({ displayName: '  Radek ' });
    save.flush({ ...savedSettings, displayName: 'Radek' });
    await settle();

    expect(await displayName.getValue()).toBe('Radek');
  });

  it('rejects a display name over 50 characters without sending it', async () => {
    const { displayNameField, displayName, saveButton } = await render();

    await displayName.setValue('a'.repeat(51));
    await saveButton.click();

    expect(await displayNameField.getErrors()).toEqual(['Use at most 50 characters.']);
  });

  it('says so when the display name could not be saved', async () => {
    const { element, displayName, saveButton, settle } = await render();

    await displayName.setValue('Radek');
    await saveButton.click();
    httpTesting
      .expectOne({ method: 'PATCH', url: '/api/settings' })
      .flush(null, { status: 0, statusText: 'Unknown Error' });
    await settle();

    expect(element.querySelector('[role="alert"]')?.textContent).toContain("Couldn't reach Workouterr");
  });

  it('keeps a name still being typed when another setting is saved', async () => {
    const { displayName, soundSwitch, settle } = await render();

    await displayName.setValue('Radek');
    await soundSwitch.uncheck();
    httpTesting.expectOne({ method: 'PATCH', url: '/api/settings' }).flush({ ...savedSettings, restTimerSound: false });
    await settle();

    expect(await displayName.getValue()).toBe('Radek');
  });

  it('saves the rest-timer sound as soon as it is switched', async () => {
    const { soundSwitch, settle } = await render();

    await soundSwitch.uncheck();
    const save = httpTesting.expectOne({ method: 'PATCH', url: '/api/settings' });
    expect(save.request.body).toEqual({ restTimerSound: false });
    save.flush({ ...savedSettings, restTimerSound: false });
    await settle();

    expect(await soundSwitch.isChecked()).toBe(false);
  });

  it('switches the page to the chosen language at once and saves it on the account', async () => {
    const { element, polishOption, settle } = await render();

    await polishOption.check();
    await settle();
    const save = httpTesting.expectOne({ method: 'PATCH', url: '/api/settings' });
    expect(save.request.body).toEqual({ language: 'pl' });
    save.flush({ ...savedSettings, language: 'pl' });
    await settle();

    expect(element.querySelector('h2')?.textContent).toContain(polish.settings.preferences);
    expect(document.documentElement.lang).toBe('pl');
    expect(await polishOption.isChecked()).toBe(true);
  });

  it('turns the page and the choice back when the language could not be saved', async () => {
    const { element, englishOption, polishOption, settle } = await render();

    await polishOption.check();
    await settle();
    httpTesting
      .expectOne({ method: 'PATCH', url: '/api/settings' })
      .flush(null, { status: 0, statusText: 'Unknown Error' });
    await settle();

    expect(element.querySelector('h2')?.textContent).toContain(english.settings.preferences);
    expect(await englishOption.isChecked()).toBe(true);
    expect(element.querySelector('[role="alert"]')?.textContent).toContain("Couldn't reach Workouterr");
  });

  it('turns the switch back when the sound could not be saved', async () => {
    const { element, soundSwitch, settle } = await render();

    await soundSwitch.uncheck();
    httpTesting
      .expectOne({ method: 'PATCH', url: '/api/settings' })
      .flush(null, { status: 500, statusText: 'Internal Server Error' });
    await settle();

    expect(await soundSwitch.isChecked()).toBe(true);
    expect(element.querySelector('[role="alert"]')?.textContent).toContain('Something went wrong');
  });
});
