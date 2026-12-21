import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { provideRadIcons } from '@rrzadca/radinf-ui/icon';
import { TranslocoTestingModule } from '@jsverse/transloco';
import english from '../../../../public/i18n/en.json';
import englishLegal from '../../../../public/i18n/legal/en.json';
import polish from '../../../../public/i18n/pl.json';
import polishLegal from '../../../../public/i18n/legal/pl.json';
import { LanguageService } from '../../core/i18n/language';
import { appIcons } from '../../core/icons';
import { legalDetails } from './legal-details';
import { LegalPage } from './legal-page';

describe('LegalPage', () => {
  beforeEach(() => {
    localStorage.clear();
    TestBed.configureTestingModule({
      imports: [
        TranslocoTestingModule.forRoot({
          // The scope's files under the names Transloco asks its loader for.
          langs: { en: english, pl: polish, 'legal/en': englishLegal, 'legal/pl': polishLegal },
          translocoConfig: { availableLangs: ['en', 'pl'], defaultLang: 'en' },
          preloadLangs: true,
        }),
      ],
      providers: [
        provideRouter([
          { path: 'privacy', component: LegalPage, data: { page: 'privacy' } },
          { path: 'terms', component: LegalPage, data: { page: 'terms' } },
        ]),
        provideRadIcons(appIcons),
      ],
    });
  });

  async function open(url: string) {
    const harness = await RouterTestingHarness.create(url);
    await harness.fixture.whenStable();
    return harness.routeNativeElement!;
  }

  it('shows the privacy policy with the company’s details and the date it took effect', async () => {
    const page = await open('/privacy');

    expect(page.querySelector('h1')?.textContent).toBe('Privacy policy');
    expect(page.textContent).toContain('In effect from December 21, 2026');
    expect(page.textContent).toContain(`run by ${legalDetails.companyName}, ${legalDetails.companyAddress}`);
    expect(page.textContent).toContain(`Write to ${legalDetails.contactEmail}`);
    expect(page.textContent).not.toContain('{{');
    // Strava's transfer outside the EU is named, as the scope asks.
    expect(page.textContent).toContain('leaves the European Union, at your request');
  });

  it('links to the other page', async () => {
    const page = await open('/privacy');

    const link = [...page.querySelectorAll('a')].at(-1)!;
    expect([link.textContent?.trim(), link.getAttribute('href')]).toEqual(['Terms of service', '/terms']);
  });

  // Spec 061: the texts say consent is given in the app after login, and drop what the service no longer does
  // (registration and its emails, unconfirmed accounts, a copy of training data on the device).
  it.each([
    {
      language: 'en',
      texts: englishLegal,
      stale: [
        'registration',
        'invitation',
        'address confirmation',
        'never confirmed',
        'copy of your training data',
        'when you created your account',
        'when you create your account',
        'of creating your account',
        'signed up',
      ],
      current: ['in the app after your first login'],
    },
    {
      language: 'pl',
      texts: polishLegal,
      stale: [
        'rejestracji',
        'zaproszenia',
        'potwierdzenie adresu',
        'nie został potwierdzony',
        'kopię danych treningowych',
        'przy zakładaniu konta',
        'gdy zakładasz konto',
        'od założenia konta',
        'zapisałeś',
      ],
      current: ['w aplikacji po pierwszym zalogowaniu'],
    },
  ])(
    'the $language texts say where consent is given, and nothing the service no longer does',
    ({ texts, stale, current }) => {
      // Without the placeholders: `{{companyRegistration}}` is the company's tax number, not a registration form.
      const text = JSON.stringify(texts)
        .replace(/\{\{\s*\w+\s*\}\}/g, '')
        .toLowerCase();

      expect(stale.filter((phrase) => text.includes(phrase))).toEqual([]);
      expect(current.filter((phrase) => !text.includes(phrase))).toEqual([]);
    },
  );

  it('shows the terms in the language on screen', async () => {
    await TestBed.inject(LanguageService).use('pl');

    const page = await open('/terms');

    expect(page.querySelector('h1')?.textContent).toBe('Regulamin');
    expect(page.textContent).toContain('Obowiązuje od 21 grudnia 2026');
    expect(page.textContent).toContain(`Kontakt: ${legalDetails.contactEmail}.`);
  });
});
