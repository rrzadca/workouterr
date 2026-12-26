import { HttpTestingController } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import type { YearSummaryResponse } from '@workouterr/api-client';
import { LanguageService } from '../../../core/i18n/language';
import { configurePageTests, screenOf } from '../../../core/testing/page.testing';
import { YearCard } from './year-card';

// Task 99
describe('YearCard', () => {
  let httpTesting: HttpTestingController;

  beforeEach(() => {
    configurePageTests();
    httpTesting = TestBed.inject(HttpTestingController);
  });

  afterEach(() => {
    httpTesting.verify();
    vi.useRealTimers();
  });

  async function render(year: YearSummaryResponse, language: 'en' | 'pl' = 'en') {
    await TestBed.inject(LanguageService).use(language);
    const fixture = TestBed.createComponent(YearCard);
    fixture.componentRef.setInput('today', Date.UTC(2026, 11, 26));
    fixture.detectChanges();
    httpTesting.expectOne('/api/progress/year-summary?today=2026-12-26').flush(year);
    await screenOf(fixture).settle();
    const element = fixture.nativeElement as HTMLElement;
    const clean = (text: string | null | undefined) => text?.replace(/\s+/g, ' ').trim();
    return {
      title: () => clean(element.querySelector('h2')?.textContent),
      // Each part's name, then its numbers as on screen.
      parts: () =>
        [...element.querySelectorAll('dl > div')].map((part) => [
          clean(part.querySelector('dt')?.textContent),
          ...[...part.querySelectorAll('dd [data-part="value"]')].map((value) => clean(value.textContent)),
        ]),
      // What only a screen reader hears: what each number is.
      labels: () => [...element.querySelectorAll('dd .sr-only')].map((label) => clean(label.textContent)),
      rawValues: () => [...element.querySelectorAll('[data-part="value"]')].map((value) => value.textContent.trim()),
    };
  }

  const workedExample: YearSummaryResponse = {
    rides: { kilometers: 1230.5, elevationGainMeters: 12_450 },
    hikes: { kilometers: 20.4, elevationGainMeters: 412 },
    walks: { kilometers: 9.1, movingTimeMinutes: 72 },
    weightTrainings: 143,
  };

  // AC-10
  it('shows the four parts in order, with their units', async () => {
    const { title, parts, labels } = await render(workedExample);

    expect(title()).toBe('This year');
    expect(parts()).toEqual([
      ['Bike rides', '1,230.5 km', '12,450 m'],
      ['Hikes', '20.4 km', '412 m'],
      ['Walks', '9.1 km', '1 h 12 min'],
      ['Weight training', '143'],
    ]);
    expect(labels()).toEqual(['Distance', 'Elevation gain', 'Distance', 'Elevation gain', 'Distance', 'Moving time']);
  });

  // AC-10
  it('shows them in Polish', async () => {
    const { title, parts, labels } = await render(workedExample, 'pl');

    expect(title()).toBe('Ten rok');
    expect(parts()).toEqual([
      ['Jazda na rowerze', '1230,5 km', '12 450 m'],
      ['Wędrówki', '20,4 km', '412 m'],
      ['Spacery', '9,1 km', '1 godz. 12 min'],
      ['Trening siłowy', '143'],
    ]);
    expect(labels()).toContain('Czas ruchu');
  });

  // AC-11
  it('writes a 0 in every part', async () => {
    const { parts } = await render({
      rides: { kilometers: 0, elevationGainMeters: 0 },
      hikes: { kilometers: 0, elevationGainMeters: 0 },
      walks: { kilometers: 0, movingTimeMinutes: 0 },
      weightTrainings: 0,
    });

    expect(parts()).toEqual([
      ['Bike rides', '0 km', '0 m'],
      ['Hikes', '0 km', '0 m'],
      ['Walks', '0 km', '0 min'],
      ['Weight training', '0'],
    ]);
  });

  // On a phone's narrow columns.
  it('keeps every number on the line of its unit, so a long time breaks only after the hours', async () => {
    const { rawValues } = await render({ ...workedExample, walks: { kilometers: 9.1, movingTimeMinutes: 7425 } });

    expect(rawValues()).toContain('123\u00a0h 45\u00a0min');
    expect(rawValues()).toContain('12,450\u00a0m');
  });
});
