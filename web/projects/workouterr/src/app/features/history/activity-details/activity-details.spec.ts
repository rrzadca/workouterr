import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { TranslocoService, TranslocoTestingModule } from '@jsverse/transloco';
import { provideRadIcons } from '@rrzadca/radinf-ui/icon';
import type { ActivityDetailsResponse } from '@workouterr/api-client';
import english from '../../../../../public/i18n/en.json';
import polish from '../../../../../public/i18n/pl.json';
import { appIcons } from '../../../core/icons';
import { LanguageService } from '../../../core/i18n/language';
import { ActivityDetails } from './activity-details';

const ride: ActivityDetailsResponse = {
  id: '9e9e9e9e-0000-4000-8000-000000000001',
  name: 'Morning loop',
  sport: 'Jazda',
  sportType: 'Ride',
  source: 'STRAVA_ARCHIVE',
  localDate: '2026-12-19',
  localStartTime: '10:02:03',
  distanceMeters: 34709,
  movingTimeSeconds: 5548,
  elapsedTimeSeconds: 5797,
  elevationGainMeters: 235,
  averageHeartRate: 140,
  maxHeartRate: 166,
  calories: 1073,
  commute: true,
};

describe('ActivityDetails', () => {
  const language = signal('en');

  beforeEach(() => {
    language.set('en');
    TestBed.configureTestingModule({
      imports: [
        TranslocoTestingModule.forRoot({
          langs: { en: english, pl: polish },
          translocoConfig: { availableLangs: ['en', 'pl'], defaultLang: 'en' },
          preloadLangs: true,
        }),
      ],
      providers: [provideRadIcons(appIcons), { provide: LanguageService, useValue: { language } }],
    });
  });

  async function render(activity: ActivityDetailsResponse) {
    const fixture = TestBed.createComponent(ActivityDetails);
    fixture.componentRef.setInput('activity', activity);
    await fixture.whenStable();
    const element = fixture.nativeElement as HTMLElement;
    return {
      element,
      text: () => element.textContent?.replace(/\s+/g, ' ').trim() ?? '',
      values: () =>
        [...element.querySelectorAll('dl > div')].map((line) =>
          [...line.children].map((part) => part.textContent?.trim()).join(': '),
        ),
    };
  }

  it('shows every value and the source, read only', async () => {
    const { element, text, values } = await render(ride);

    expect(text()).toContain('Saturday, December 19, 2026 · 10:02 AM');
    expect(element.querySelector('rad-icon')).not.toBeNull();
    expect(text()).toContain('Ride');
    expect(values()).toEqual([
      'Distance: 34.7 km',
      'Moving time: 1 h 32 min',
      'Elapsed time: 1 h 37 min',
      'Elevation gain: 235 m',
      'Average heart rate: 140 bpm',
      'Max heart rate: 166 bpm',
      'Calories: 1073 kcal',
    ]);
    expect(text()).toContain('Imported from the Strava archive');
    expect(element.querySelector('button')).toBeNull();
  });

  it('writes all of it in Polish', async () => {
    TestBed.inject(TranslocoService).setActiveLang('pl');
    language.set('pl');
    const { text, values } = await render({ ...ride, source: 'GARMIN' });

    expect(text()).toContain('sobota, 19 grudnia 2026 · 10:02');
    expect(text()).toContain('Jazda');
    expect(values()).toContain('Średnie tętno: 140 ud./min');
    expect(text()).toContain('Z Garmin Connect');
  });

  // Task 100, AC-12
  it.each([
    { activeLanguage: 'en', steps: 'Steps: 8438' },
    { activeLanguage: 'pl', steps: 'Kroki: 8438' },
  ])('shows the steps of a walk after the elapsed time ($activeLanguage)', async ({ activeLanguage, steps }) => {
    TestBed.inject(TranslocoService).setActiveLang(activeLanguage);
    language.set(activeLanguage);
    const { values } = await render({ ...ride, sportType: 'Walk', steps: 8438 });

    expect(values()).toHaveLength(8);
    expect(values()[3]).toBe(steps);
  });

  it.each([
    ['missing', null],
    ['0', 0],
  ])('has no line for values that are %s', async (_, value) => {
    const { element, text } = await render({
      ...ride,
      sport: 'Yoga',
      sportType: 'Yoga',
      source: 'GARMIN',
      distanceMeters: value,
      movingTimeSeconds: value,
      elapsedTimeSeconds: value,
      elevationGainMeters: value,
      averageHeartRate: value,
      maxHeartRate: value,
      calories: value,
      steps: value,
    });

    expect(element.querySelector('dl')).toBeNull();
    expect(text()).toBe('Saturday, December 19, 2026 · 10:02 AM Yoga From Garmin Connect');
  });
});
