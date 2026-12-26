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
import { legalDetails, legalVersion } from './legal-details';
import { LegalPage } from './legal-page';

// The date the texts took effect, as the pages write it.
const effectiveDate = (language: string) =>
  new Intl.DateTimeFormat(language, { dateStyle: 'long', timeZone: 'UTC' }).format(new Date(legalVersion));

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
    expect(page.textContent).toContain(`In effect from ${effectiveDate('en')}`);
    expect(page.textContent).toContain(`run by ${legalDetails.companyName}, ${legalDetails.companyAddress}`);
    expect(page.textContent).toContain(`Write to ${legalDetails.contactEmail}`);
    expect(page.textContent).not.toContain('{{');
    // Strava's transfer outside the EU is named, as the scope asks.
    expect(page.textContent).toContain('leaves the European Union, at your request');
  });

  // Task 89, AC-5 and AC-6
  it.each(['/privacy', '/terms'])('has the footer on %s, whose legal links are the only ones', async (path) => {
    const page = await open(path);

    expect(page.querySelectorAll('app-page-footer')).toHaveLength(1);
    expect(page.querySelectorAll('a[href="/privacy"]')).toHaveLength(1);
    expect(page.querySelectorAll('a[href="/terms"]')).toHaveLength(1);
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
        // Task 71: sessions need a connection since offline support went.
        'recorded without one',
        'back online',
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
        // Task 71: sessions need a connection since offline support went.
        'zapisywać bez niego',
        'po powrocie połączenia',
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

  // Spec 063: the policy names the activities of an imported Strava archive, what is kept of them and until when, in
  // a section that no longer says "only if you connect it" (the import needs no connection).
  it.each([
    {
      language: 'en',
      texts: englishLegal,
      heading: 'Strava',
      phrases: [
        'If you import the archive Strava sends you (its activities.csv file), the app stores each of its activities',
        'Descriptions and private notes are not stored',
        'They are kept until you delete them in Settings or delete your account',
        'The activities of a Strava archive you import (see Strava).',
      ],
    },
    {
      language: 'pl',
      texts: polishLegal,
      heading: 'Strava',
      phrases: [
        'Jeśli zaimportujesz archiwum, które wysyła Ci Strava (plik activities.csv), aplikacja zapisuje każdą',
        'Opisy i prywatne notatki nie są zapisywane',
        'Aktywności są przechowywane, dopóki nie usuniesz ich w Ustawieniach albo nie usuniesz konta',
        'Aktywności z zaimportowanego archiwum Stravy (zob. Strava).',
      ],
    },
  ])('the $language privacy policy names the imported Strava activities', ({ texts, heading, phrases }) => {
    const sections = texts.privacy.sections as { heading: string; paragraphs?: string[]; items?: string[] }[];
    const text = JSON.stringify(sections);

    expect(sections.map((section) => section.heading)).toContain(heading);
    expect(phrases.filter((phrase) => !text.includes(phrase))).toEqual([]);
  });

  // Task 100, AC-15
  it.each([
    { language: 'en', texts: englishLegal, kept: 'calories, the number of steps and whether it was a commute' },
    { language: 'pl', texts: polishLegal, kept: 'kalorie, liczbę kroków oraz informację, czy była dojazdem' },
  ])('the $language privacy policy names the steps of an imported activity', ({ texts, kept }) => {
    expect(JSON.stringify(texts.privacy)).toContain(kept);
  });

  // Task 71, AC-28
  it.each([
    {
      language: 'en',
      texts: englishLegal,
      policy: [
        'Your body measures, if you add them: your body weight and your chest, arm, waist and leg measurements, each with its date.',
        'and body measures can say something about your health',
        'history, progress, records and body measures',
      ],
      terms: 'progress charts, personal records and body measures',
    },
    {
      language: 'pl',
      texts: polishLegal,
      policy: [
        'Twoje pomiary ciała, jeśli je dodasz: masa ciała oraz obwody klatki piersiowej, ramienia, talii i nogi, każdy z datą.',
        'i pomiary ciała mogą mówić coś o Twoim zdrowiu',
        'historia, postępy, rekordy i pomiary ciała',
      ],
      terms: 'wykresy postępów, rekordy i pomiary ciała',
    },
  ])('the $language texts name body measures', ({ texts, policy, terms }) => {
    const policyText = JSON.stringify(texts.privacy);

    expect(policy.filter((phrase) => !policyText.includes(phrase))).toEqual([]);
    expect(JSON.stringify(texts.terms)).toContain(terms);
  });

  // Task 78, AC-21
  it.each([
    {
      language: 'en',
      texts: englishLegal,
      item: 'Your FTP test results, if you add them: the power in watts, each with its date.',
    },
    {
      language: 'pl',
      texts: polishLegal,
      item: 'Twoje wyniki testów FTP, jeśli je dodasz: moc w watach, każdy z datą.',
    },
  ])('the $language privacy policy names the FTP results', ({ texts, item }) => {
    expect(JSON.stringify(texts.privacy)).toContain(item);
  });

  // Task 88, AC-24, and task 91, AC-26
  it.each([
    {
      language: 'en',
      texts: englishLegal,
      details:
        'Your body details, if you add them in Settings: height, gender, year of birth, and resting and maximum heart rate. The height is used to work out your body mass index (BMI), the others to estimate your training load, fitness, fatigue and form. None of these results is stored.',
      decisions:
        'The app suggests your next targets and routine from your own history, and estimates your BMI, fitness, fatigue and form from your data. The estimates can count as profiling under the GDPR. They are only shown to you, and we make no automated decisions about you with legal or similar effects.',
      purpose: 'only to show it back to you in the app and to work out estimates from it.',
      stale: 'no profiling',
    },
    {
      language: 'pl',
      texts: polishLegal,
      details:
        'Twoje dane o ciele, jeśli podasz je w Ustawieniach: wzrost, płeć, rok urodzenia oraz tętno spoczynkowe i maksymalne. Wzrost służy do obliczania wskaźnika masy ciała (BMI), a pozostałe do szacowania obciążenia treningowego, kondycji, zmęczenia i formy. Żadnego z tych wyników nie zapisujemy.',
      decisions:
        'Aplikacja podpowiada kolejne cele i rutynę na podstawie Twojej własnej historii oraz szacuje Twoje BMI, kondycję, zmęczenie i formę na podstawie Twoich danych. Takie szacowanie może być profilowaniem w rozumieniu RODO. Wyniki widzisz tylko Ty, a my nie podejmujemy wobec Ciebie zautomatyzowanych decyzji wywołujących skutki prawne lub podobnie istotne.',
      purpose: 'tylko po to, by pokazać je Tobie w aplikacji i obliczać na ich podstawie szacunkowe wartości.',
      stale: 'nie profilujemy',
    },
  ])(
    'the $language privacy policy names the body details and the estimates made from them',
    ({ texts, details, decisions, purpose, stale }) => {
      const items = texts.privacy.sections.flatMap((section) => ('items' in section ? section.items : []));
      const paragraphs = texts.privacy.sections.flatMap((section) =>
        'paragraphs' in section ? section.paragraphs : [],
      );

      expect(items).toContain(details);
      expect(paragraphs).toContain(decisions);
      expect(paragraphs.filter((paragraph) => paragraph?.includes(purpose))).toHaveLength(1);
      expect(JSON.stringify(texts)).not.toContain(stale);
    },
  );

  it('shows the terms in the language on screen', async () => {
    await TestBed.inject(LanguageService).use('pl');

    const page = await open('/terms');

    expect(page.querySelector('h1')?.textContent).toBe('Regulamin');
    expect(page.textContent).toContain(`Obowiązuje od ${effectiveDate('pl')}`);
    expect(page.textContent).toContain(`Kontakt: ${legalDetails.contactEmail}.`);
  });
});
