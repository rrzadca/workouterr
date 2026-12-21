import { TestBed } from '@angular/core/testing';
import { type Translation, TranslocoService, TranslocoTestingModule } from '@jsverse/transloco';
import { of, Subject } from 'rxjs';
import english from '../../../../public/i18n/en.json';
import polish from '../../../../public/i18n/pl.json';
import { browserLanguage, LanguageService } from './language';

describe('browserLanguage', () => {
  it.each([
    [['pl-PL', 'en-US'], 'pl'],
    [['en-GB'], 'en'],
    [['de-DE', 'pl'], 'pl'],
    [['de-DE', 'fr'], 'en'],
    [[], 'en'],
  ])('picks from %j: %s', (preferred, language) => {
    expect(browserLanguage(preferred)).toBe(language);
  });
});

describe('LanguageService', () => {
  beforeEach(() => {
    localStorage.clear();
    TestBed.configureTestingModule({
      imports: [
        TranslocoTestingModule.forRoot({
          langs: { en: english, pl: polish },
          translocoConfig: { availableLangs: ['en', 'pl'], defaultLang: 'en' },
        }),
      ],
    });
  });

  // Spec files can share one storage: a language kept here would switch the next file's pages.
  afterEach(() => {
    localStorage.clear();
  });

  it("starts in the browser's language when this device has no copy", () => {
    // jsdom's browser speaks en-US.
    expect(TestBed.inject(LanguageService).language()).toBe('en');
    expect(document.documentElement.lang).toBe('en');
  });

  it("starts in this device's copy over the browser's language", () => {
    localStorage.setItem('workouterr.language', 'pl');

    TestBed.inject(LanguageService);

    expect(TestBed.inject(TranslocoService).getActiveLang()).toBe('pl');
    expect(document.documentElement.lang).toBe('pl');
  });

  it('ignores a copy that is no language the app has', () => {
    localStorage.setItem('workouterr.language', 'de');

    expect(TestBed.inject(LanguageService).language()).toBe('en');
  });

  it('switches the text, <html lang> and the copy on use', async () => {
    const languages = TestBed.inject(LanguageService);

    await languages.use('pl');

    expect(languages.language()).toBe('pl');
    expect(TestBed.inject(TranslocoService).translate('settings.title')).toBe('Ustawienia');
    expect(document.documentElement.lang).toBe('pl');
    expect(localStorage.getItem('workouterr.language')).toBe('pl');
  });

  it('keeps the latest choice when an earlier one finishes loading after it', async () => {
    const languages = TestBed.inject(LanguageService);
    const transloco = TestBed.inject(TranslocoService);
    const polishLoaded = new Subject<Translation>();
    vi.spyOn(transloco, 'load').mockImplementation((language) => (language === 'pl' ? polishLoaded : of(english)));

    const toPolish = languages.use('pl');
    await languages.use('en');
    polishLoaded.next(polish);
    await toPolish;

    expect(languages.language()).toBe('en');
    expect(document.documentElement.lang).toBe('en');
  });
});
