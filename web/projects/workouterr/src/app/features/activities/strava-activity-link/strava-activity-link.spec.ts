import { TestBed } from '@angular/core/testing';
import { TranslocoService, TranslocoTestingModule } from '@jsverse/transloco';
import english from '../../../../../public/i18n/en.json';
import polish from '../../../../../public/i18n/pl.json';
import { StravaActivityLink } from './strava-activity-link';

// Task 128, AC-5
describe('StravaActivityLink', () => {
  it.each([
    { language: 'en', name: 'View on Strava (opens in a new tab)' },
    { language: 'pl', name: 'Zobacz w Stravie (otwiera się w nowej karcie)' },
  ])('opens the activity on Strava in a new tab, and says so ($language)', async ({ language, name }) => {
    TestBed.configureTestingModule({
      imports: [
        TranslocoTestingModule.forRoot({
          langs: { en: english, pl: polish },
          translocoConfig: { availableLangs: ['en', 'pl'], defaultLang: 'en' },
          preloadLangs: true,
        }),
      ],
    });
    TestBed.inject(TranslocoService).setActiveLang(language);
    const fixture = TestBed.createComponent(StravaActivityLink);
    fixture.componentRef.setInput('activityId', 16012345678);
    await fixture.whenStable();

    const link = (fixture.nativeElement as HTMLElement).querySelector('a');
    expect(link?.textContent?.replace(/\s+/g, ' ').trim()).toBe(name);
    expect(link?.getAttribute('href')).toBe('https://www.strava.com/activities/16012345678');
    expect(link?.target).toBe('_blank');
    expect(link?.rel).toBe('noopener');
  });
});
