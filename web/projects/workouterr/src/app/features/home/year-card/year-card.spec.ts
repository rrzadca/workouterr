import { HttpTestingController, type TestRequest } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import type { YearSummaryResponse } from '@workouterr/api-client';
import { LanguageService } from '../../../core/i18n/language';
import { configurePageTests, screenOf } from '../../../core/testing/page.testing';
import { PageDate } from '../../../core/utils/page-date';
import { YearCard } from './year-card';

// Task 99, and moving between years since task 110
describe('YearCard', () => {
  let httpTesting: HttpTestingController;

  beforeEach(() => {
    configurePageTests();
    vi.setSystemTime(new Date(2026, 11, 27, 12));
    TestBed.configureTestingModule({ providers: [PageDate] });
    httpTesting = TestBed.inject(HttpTestingController);
  });

  afterEach(() => {
    httpTesting.verify();
    vi.useRealTimers();
  });

  type Language = 'en' | 'pl';

  // The card as the page opens it, with its first request not answered yet.
  async function open(language: Language = 'en') {
    await TestBed.inject(LanguageService).use(language);
    const fixture = TestBed.createComponent(YearCard);
    fixture.detectChanges();
    const { settle, untilAsked } = screenOf(fixture);
    const element = fixture.nativeElement as HTMLElement;
    const clean = (text: string | null | undefined) => text?.replace(/\s+/g, ' ').trim();
    const buttons = () => [...element.querySelectorAll('button')];
    const nameOf = (button: HTMLElement) => button.getAttribute('aria-label') ?? clean(button.textContent);
    return {
      element,
      title: () => clean(element.querySelector('h2')?.textContent),
      buttons: () => buttons().map((button) => (button.disabled ? `${nameOf(button)} (disabled)` : nameOf(button))),
      // The element's own click: a harness waits for the page to be stable, which an open request keeps it from.
      async press(name: string) {
        buttons()
          .find((button) => nameOf(button) === name)!
          .click();
        await untilAsked();
      },
      // The one request the card has open, by its query.
      request: (query: string) => httpTesting.expectOne(`/api/progress/year-summary?${query}`),
      async answer(request: TestRequest, year: YearSummaryResponse) {
        request.flush(year);
        await settle();
      },
      async refuse(request: TestRequest) {
        request.error(new ProgressEvent('error'));
        await settle();
      },
      isBusy: () => element.querySelector('section')?.getAttribute('aria-busy') === 'true',
      spinner: () => element.querySelector('rad-spinner'),
      alert: () => clean(element.querySelector('[role="alert"]')?.textContent),
      names: () => [...element.querySelectorAll('dt')].map((name) => clean(name.textContent)),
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

  async function render(year: YearSummaryResponse, language: Language = 'en') {
    const card = await open(language);
    await card.answer(card.request('today=2026-12-27'), year);
    return card;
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

  // Moving between years (task 110)

  const texts = {
    en: { thisYear: 'This year', previous: 'Previous year', next: 'Next year' },
    pl: { thisYear: 'Ten rok', previous: 'Poprzedni rok', next: 'Następny rok' },
  } as const;
  const { thisYear, previous, next } = texts.en;
  const partNames = ['Bike rides', 'Hikes', 'Walks', 'Weight training'];
  const trainings = (weightTrainings: number): YearSummaryResponse => ({ ...workedExample, weightTrainings });

  // Task 110, AC-7
  it('opens on the current year, with next disabled and no way back to it', async () => {
    const { title, buttons } = await render(workedExample);

    expect(title()).toBe('This year');
    expect(buttons()).toEqual([previous, `${next} (disabled)`]);
  });

  // Task 110, AC-8: the spec's worked example.
  it.each(['en', 'pl'] as const)('moves to earlier years and back (%s)', async (language) => {
    const words = texts[language];
    const card = await render(trainings(143), language);
    const onCurrent = [words.previous, `${words.next} (disabled)`];
    const onEarlier = [words.thisYear, words.previous, words.next];

    for (const step of [
      { press: words.previous, title: '2025', buttons: onEarlier, query: 'today=2026-12-27&year=2025', trainings: 25 },
      { press: words.previous, title: '2024', buttons: onEarlier, query: 'today=2026-12-27&year=2024', trainings: 0 },
      { press: words.next, title: '2025', buttons: onEarlier, query: 'today=2026-12-27&year=2025', trainings: 25 },
      { press: words.thisYear, title: words.thisYear, buttons: onCurrent, query: 'today=2026-12-27', trainings: 143 },
      // Next leads back to the current year too.
      { press: words.previous, title: '2025', buttons: onEarlier, query: 'today=2026-12-27&year=2025', trainings: 25 },
      { press: words.next, title: words.thisYear, buttons: onCurrent, query: 'today=2026-12-27', trainings: 143 },
    ]) {
      await card.press(step.press);
      expect(card.title()).toBe(step.title);
      expect(card.buttons()).toEqual(step.buttons);
      await card.answer(card.request(step.query), trainings(step.trainings));
      expect(card.parts().at(-1)?.at(-1)).toBe(String(step.trainings));
    }
  });

  // Task 110, AC-9
  it('keeps the names of the parts while a year loads, with a spinner and no number', async () => {
    const card = await open();
    const expectLoading = () => {
      expect(card.names()).toEqual(partNames);
      expect(card.rawValues()).toEqual([]);
      // A name of a number that isn't there would be read out with nothing after it.
      expect(card.labels()).toEqual([]);
      expect(card.spinner()).not.toBeNull();
      expect(card.isBusy()).toBe(true);
    };

    expectLoading();
    expect(card.buttons()).toEqual([previous, `${next} (disabled)`]);
    await card.answer(card.request('today=2026-12-27'), workedExample);
    expect(card.spinner()).toBeNull();
    expect(card.isBusy()).toBe(false);

    await card.press(previous);
    expect(card.title()).toBe('2025');
    expectLoading();
    expect(card.buttons()).toEqual([thisYear, previous, next]);
    await card.answer(card.request('today=2026-12-27&year=2025'), workedExample);
    expect(card.rawValues()).toHaveLength(7);
  });

  // Task 110, AC-10
  it('drops the request for a year already left', async () => {
    const card = await render(trainings(143));

    await card.press(previous);
    const left = card.request('today=2026-12-27&year=2025');
    await card.press(previous);
    const shown = card.request('today=2026-12-27&year=2024');

    expect(left.cancelled).toBe(true);
    await card.answer(shown, trainings(24));
    expect(card.title()).toBe('2024');
    expect(card.parts().at(-1)).toEqual(['Weight training', '24']);
  });

  // Task 110, AC-11
  it("says when an earlier year can't be loaded, and asks again for that year", async () => {
    const card = await render(workedExample);
    await card.press(previous);
    await card.refuse(card.request('today=2026-12-27&year=2025'));
    expect(card.title()).toBe('2025');
    expect(card.alert()).toBe("Couldn't load the year's numbers.");
    expect(card.isBusy()).toBe(false);
    expect(card.rawValues()).toEqual([]);

    await card.press('Try again');

    expect(card.title()).toBe('2025');
    // Gone at once, not only with the answer.
    expect(card.alert()).toBeUndefined();
    expect(card.spinner()).not.toBeNull();
    await card.answer(card.request('today=2026-12-27&year=2025'), trainings(25));
    expect(card.parts().at(-1)).toEqual(['Weight training', '25']);
  });

  // Task 110, AC-11
  it.each([
    { button: previous, title: '2023', query: 'today=2026-12-27&year=2023' },
    { button: next, title: '2025', query: 'today=2026-12-27&year=2025' },
    { button: thisYear, title: 'This year', query: 'today=2026-12-27' },
  ])("moves on with $button from a year that can't be loaded", async ({ button, title, query }) => {
    const card = await render(workedExample);
    await card.press(previous);
    await card.answer(card.request('today=2026-12-27&year=2025'), workedExample);
    await card.press(previous);
    await card.refuse(card.request('today=2026-12-27&year=2024'));

    await card.press(button);

    expect(card.title()).toBe(title);
    expect(card.alert()).toBeUndefined();
    await card.answer(card.request(query), workedExample);
    expect(card.rawValues()).toHaveLength(7);
  });

  // Task 110, AC-12
  it('counts back from the new year when previous is pressed after midnight', async () => {
    const card = await render(workedExample);
    vi.setSystemTime(new Date(2027, 0, 1, 0, 5));

    await card.press(previous);

    expect(card.title()).toBe('2026');
    expect(card.buttons()).toEqual([thisYear, previous, next]);
    await card.answer(card.request('today=2027-01-01&year=2026'), workedExample);
  });

  // Task 110, AC-13
  it('announces the title, which names the card', async () => {
    const card = await render(workedExample);
    const title = card.element.querySelector('h2')!;

    expect(title.getAttribute('aria-live')).toBe('polite');
    expect(card.element.querySelector('section')?.getAttribute('aria-labelledby')).toBe(title.id);
    await card.press(previous);
    // The same element, or a screen reader wouldn't hear it change.
    expect(card.element.querySelector('h2')).toBe(title);
    expect(card.title()).toBe('2025');
    await card.answer(card.request('today=2026-12-27&year=2025'), workedExample);
  });
});
