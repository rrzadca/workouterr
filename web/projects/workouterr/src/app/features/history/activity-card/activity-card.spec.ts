import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { TranslocoService, TranslocoTestingModule } from '@jsverse/transloco';
import { provideRadIcons } from '@rrzadca/radinf-ui/icon';
import type { ActivityDetailsResponse } from '@workouterr/api-client';
import english from '../../../../../public/i18n/en.json';
import polish from '../../../../../public/i18n/pl.json';
import { appIcons } from '../../../core/icons';
import { LanguageService } from '../../../core/i18n/language';
import { ActivityCard } from './activity-card';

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

describe('ActivityCard', () => {
  let httpTesting: HttpTestingController;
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
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        provideRadIcons(appIcons),
        { provide: LanguageService, useValue: { language } },
      ],
    });
    httpTesting = TestBed.inject(HttpTestingController);
  });

  afterEach(() => httpTesting.verify());

  async function render() {
    const fixture = TestBed.createComponent(ActivityCard);
    fixture.componentRef.setInput('activityId', ride.id);
    fixture.detectChanges();
    const element = fixture.nativeElement as HTMLElement;

    async function settle() {
      await new Promise((resolve) => setTimeout(resolve));
      fixture.detectChanges();
    }

    return {
      element,
      settle,
      request: () => httpTesting.expectOne(`/api/activities/${ride.id}`),
      text: () => element.textContent?.replace(/\s+/g, ' ').trim() ?? '',
      values: () =>
        [...element.querySelectorAll('dl > div')].map((line) =>
          [...line.children].map((part) => part.textContent?.trim()).join(': '),
        ),
    };
  }

  it('shows every value, the commute badge and the source, read only', async () => {
    const { element, settle, request, text, values } = await render();
    expect(element.querySelector('rad-spinner')).not.toBeNull();
    request().flush(ride);
    await settle();

    expect(element.querySelector('h2')?.textContent?.trim()).toBe('Morning loop');
    expect(text()).toContain('Saturday, December 19, 2026 · 10:02 AM');
    expect(element.querySelector('rad-badge')?.textContent?.trim()).toBe('Commute');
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
    // Nothing to press, and not the session card's note.
    expect(element.querySelector('button')).toBeNull();
    expect(text()).not.toContain('rotation');
  });

  it('writes all of it in Polish', async () => {
    TestBed.inject(TranslocoService).setActiveLang('pl');
    language.set('pl');
    const { settle, request, text, values } = await render();
    request().flush({ ...ride, source: 'GARMIN' });
    await settle();

    expect(text()).toContain('sobota, 19 grudnia 2026 · 10:02');
    expect(text()).toContain('Dojazd');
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
    const { settle, request, values } = await render();
    request().flush({ ...ride, sportType: 'Walk', steps: 8438 } satisfies ActivityDetailsResponse);
    await settle();

    expect(values()).toHaveLength(8);
    expect(values()[3]).toBe(steps);
  });

  it.each([
    ['missing', null],
    ['0', 0],
  ])('has no line for values that are %s', async (_, value) => {
    const { element, settle, request, text } = await render();
    request().flush({
      ...ride,
      name: 'Yoga',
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
      commute: false,
      steps: value,
    } satisfies ActivityDetailsResponse);
    await settle();

    expect(element.querySelector('dl')).toBeNull();
    expect(element.querySelector('rad-badge')).toBeNull();
    expect(text()).toBe('Yoga Saturday, December 19, 2026 · 10:02 AM Yoga From Garmin Connect');
  });

  it('offers to try again when the activity fails to load', async () => {
    const { element, settle, request, text } = await render();
    request().flush(null, { status: 500, statusText: 'Server Error' });
    await settle();
    expect(element.querySelector('[role="alert"]')?.textContent?.trim()).toBe("Couldn't load the activity.");

    // Not through the harness, which would wait for the request it sends.
    element.querySelector<HTMLButtonElement>('button')!.click();
    await settle();
    request().flush(ride);
    await settle();

    expect(text()).toContain('Morning loop');
    expect(element.querySelector('[role="alert"]')).toBeNull();
  });

  it('says an activity that is gone is no longer stored, with nothing to try again', async () => {
    const { element, settle, request } = await render();
    request().flush({ status: 404, title: 'Activity not found' }, { status: 404, statusText: 'Not Found' });
    await settle();

    expect(element.querySelector('[role="alert"]')?.textContent?.trim()).toBe('This activity is no longer stored.');
    expect(element.querySelector('button')).toBeNull();
  });
});
