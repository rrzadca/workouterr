import { HttpTestingController } from '@angular/common/http/testing';
import { DeferBlockBehavior, TestBed } from '@angular/core/testing';
import { RadDialogHarness } from '@rrzadca/radinf-ui/dialog/testing';
import { TestbedHarnessEnvironment } from '@angular/cdk/testing/testbed';
import type { BodyChartResponse, BodyOverviewResponse, FtpPointResponse } from '@workouterr/api-client';
import { LanguageService } from '../../core/i18n/language';
import { Measures } from './measures';
import { configurePageTests, screenOf } from '../../core/testing/page.testing';

const weightId = '5c1d0a2e-0000-4000-8000-000000000001';

const empty: BodyOverviewResponse = {
  weightWeek: null,
  lastMeasures: { chest: null, arm: null, waist: null, leg: null },
  recentWeights: [],
  recentMeasures: [],
};
const filled: BodyOverviewResponse = {
  weightWeek: { from: '2026-12-14', to: '2026-12-20', averageKg: 82, entryCount: 3, changeKg: -0.4 },
  lastMeasures: {
    chest: { cm: 103.5, date: '2026-11-20' },
    arm: { cm: 36, date: '2026-12-15' },
    waist: { cm: 86.5, date: '2026-12-15' },
    leg: null,
  },
  recentWeights: [
    { id: weightId, date: '2026-12-16', weightKg: 81.85 },
    { id: '5c1d0a2e-0000-4000-8000-000000000002', date: '2025-12-30', weightKg: 84 },
  ],
  recentMeasures: [
    {
      id: '5c1d0a2e-0000-4000-8000-0000000000a1',
      date: '2026-12-15',
      chestCm: null,
      armCm: 36,
      waistCm: 86.5,
      legCm: null,
    },
  ],
};

// Task 78: with an FTP result, which gives the page its tile and its own chart.
const ftpId = '5c1d0a2e-0000-4000-8000-0000000000f1';
const olderFtpId = '5c1d0a2e-0000-4000-8000-0000000000f2';
const latestFtp: FtpPointResponse = { date: '2026-12-15', watts: 265, wattsPerKilogram: 3.23 };
const withFtp: BodyOverviewResponse = {
  ...filled,
  latestFtp,
  recentFtp: [
    { id: ftpId, date: '2026-12-15', watts: 265 },
    { id: olderFtpId, date: '2025-11-10', watts: 240 },
  ],
};

// Task 88: 82 kg at 181 cm.
const bmi = { bmi: { value: 25, range: 'OVERWEIGHT' as const }, hasHeight: true };
// Task 105: with the normal weights at 181 cm, which an API older than that doesn't answer.
const bmiWithNormalWeight = {
  ...bmi,
  bmi: { ...bmi.bmi, normalWeight: { lightestKg: 60.5, heaviestKg: 81.7, distanceKg: 0.3 } },
};

const chartOf = (weightKg: number, waistCm?: number): BodyChartResponse => ({
  weight: [{ date: '2026-12-19', value: weightKg, changePercent: 0 }],
  chest: [],
  arm: [],
  waist: waistCm === undefined ? [] : [{ date: '2026-12-15', value: waistCm, changePercent: 0 }],
  leg: [],
});

describe('Measures', () => {
  let httpTesting: HttpTestingController;

  beforeEach(() => {
    configurePageTests();
    // The drawing stays its placeholder: it has its own spec.
    TestBed.configureTestingModule({ deferBlockBehavior: DeferBlockBehavior.Manual });
    httpTesting = TestBed.inject(HttpTestingController);
  });

  afterEach(() => {
    vi.useRealTimers();
    httpTesting.verify();
  });

  const expectOverview = (today = '2026-12-17') => httpTesting.expectOne(`/api/body?today=${today}`);
  // Of one card, the only one on its period.
  const expectChart = (period: string, today = '2026-12-17') =>
    httpTesting.expectOne(`/api/body/chart?today=${today}&period=${period}`);
  // Of both cards, on the same period: one request each. Which is whose, their address doesn't tell.
  const expectCharts = (period = 'THREE_MONTHS', today = '2026-12-17') => {
    const requests = httpTesting.match(`/api/body/chart?today=${today}&period=${period}`);
    expect(requests).toHaveLength(2);
    return {
      flush: (chart: BodyChartResponse) => requests.forEach((request) => request.flush(chart)),
      error: () => requests.forEach((request) => request.error(new ProgressEvent('error'))),
    };
  };

  const expectFtpChart = (period = 'ONE_YEAR', today = '2026-12-17') =>
    httpTesting.expectOne(`/api/body/ftp/chart?today=${today}&period=${period}`);

  // `chart`: what the requests of the weight's and the measures' cards answer, null for a failure. `ftpPoints` the same, for an overview with an FTP, whose card
  // then asks.
  async function render(
    overview: BodyOverviewResponse | null,
    chart: BodyChartResponse | null = chartOf(82),
    ftpPoints?: FtpPointResponse[] | null,
  ) {
    const fixture = TestBed.createComponent(Measures);
    fixture.detectChanges();
    // The language service loads nothing before a login: only the page's own request.
    const request = expectOverview();
    if (overview) {
      request.flush(overview);
    } else {
      request.error(new ProgressEvent('error'));
    }
    if (chart) {
      expectCharts().flush(chart);
    } else {
      expectCharts().error();
    }
    const screen = screenOf(fixture);
    if (ftpPoints !== undefined) {
      await screen.untilAsked();
      if (ftpPoints) {
        expectFtpChart().flush({ points: ftpPoints });
      } else {
        expectFtpChart().error(new ProgressEvent('error'));
      }
    }
    await screen.settle();
    const element = fixture.nativeElement as HTMLElement;
    const text = (selector: string) =>
      element.querySelector(selector)?.textContent?.replace(/\s+/g, ' ').trim() ?? null;
    const tile = (name: string) => element.querySelector<HTMLElement>(`[data-tile="${name}"]`);
    // The choices of a card's switch, in their order.
    const periodsOf = (titleId: string) => [
      ...element.querySelectorAll<HTMLInputElement>(`[aria-labelledby="${titleId}"] input[type="radio"]`),
    ];
    return {
      ...screen,
      fixture,
      element,
      latestCard: () => text('[aria-labelledby="measures-latest"]'),
      // The cards with a chart: their values are in the screen readers' tables.
      weightCard: () => text('[aria-labelledby="measures-weight-chart"]'),
      measuresCard: () => text('[aria-labelledby="measures-measures-chart"]'),
      ftpCard: () => text('[aria-labelledby="measures-ftp"]'),
      weightPeriods: () => periodsOf('measures-weight-chart'),
      measuresPeriods: () => periodsOf('measures-measures-chart'),
      ftpPeriods: () => periodsOf('measures-ftp'),
      tile,
      partsOf: (name: string) =>
        [...tile(name)!.querySelectorAll('[data-part]')].map((part) => part.textContent?.trim()),
      async openList(name: string) {
        (tile(name) as HTMLButtonElement).click();
        await screen.settle();
      },
      // The open list: its title and the parts of each row; null when none is open.
      list() {
        const dialog = document.querySelector('app-entries-dialog');
        return (
          dialog && {
            title: dialog.querySelector('h2')?.textContent?.trim(),
            rows: [...dialog.querySelectorAll('li')].map((row) =>
              [...row.querySelectorAll('span[data-part]')].map((part) => part.textContent?.replace(/\s+/g, ' ').trim()),
            ),
          }
        );
      },
      // The open dialog of the BMI: its parts above the ranges by name, and the ranges; null when it isn't open.
      bmiDialog() {
        const dialog = document.querySelector('app-bmi-dialog');
        const textOf = (part: Element) => part.textContent?.replace(/\s+/g, ' ').trim();
        return (
          dialog && {
            title: textOf(dialog.querySelector('h2')!),
            parts: Object.fromEntries(
              [...dialog.querySelectorAll<HTMLElement>('[data-part]')]
                .filter((part) => !part.closest('li'))
                .map((part) => [part.dataset['part'], textOf(part)]),
            ),
            rows: [...dialog.querySelectorAll('li')].map((row) => [...row.querySelectorAll('[data-part]')].map(textOf)),
          }
        );
      },
    };
  }

  // Task 88, AC-12 and AC-13: `filled` is also an answer of an API older than the BMI, which gives it no tile.
  it.each([
    { kind: 'an FTP, a weight and a height', overview: { ...withFtp, ...bmi }, tiles: ['ftp', 'weight', 'bmi'] },
    { kind: 'a weight and a height', overview: { ...filled, ...bmi }, tiles: ['weight', 'bmi'] },
    { kind: 'a weight', overview: { ...filled, bmi: null, hasHeight: false }, tiles: ['weight', 'bmi'] },
    { kind: 'a height', overview: { ...empty, bmi: null, hasHeight: true }, tiles: ['bmi'] },
    { kind: 'nothing', overview: { ...empty, bmi: null, hasHeight: false }, tiles: ['bmi'] },
    { kind: 'an API without the BMI', overview: withFtp, tiles: ['ftp', 'weight'] },
  ])('has its tiles in order with $kind, and none of a measure', async ({ overview, tiles }) => {
    const { element } = await render(overview, chartOf(82), overview.latestFtp ? [latestFtp] : undefined);

    expect([...element.querySelectorAll<HTMLElement>('[data-tile]')].map((tile) => tile.dataset['tile'])).toEqual(
      tiles,
    );
  });

  // Task 73, AC-1; without the measures since task 88
  it("shows the week's average and its BMI, without a list of entries", async () => {
    const { latestCard, partsOf } = await render({ ...filled, ...bmi });

    // Both have one decimal even when it is a zero.
    expect(partsOf('weight')).toEqual(['Weight', '82.0 kg', 'This week']);
    expect(partsOf('bmi')).toEqual(['BMI', '25.0', 'Overweight', 'This week']);
    expect(latestCard()).not.toMatch(/entries|the week before|cm|81\.85 kg|No measures yet/);
  });

  // Task 88, AC-14
  it.each([
    { missing: 'the height', overview: { ...filled, bmi: null, hasHeight: false }, hint: 'Add your height', tag: 'A' },
    { missing: 'both', overview: { ...empty, bmi: null, hasHeight: false }, hint: 'Add your height', tag: 'A' },
    {
      missing: 'the weight',
      overview: { ...empty, bmi: null, hasHeight: true },
      hint: 'Add a weight first',
      tag: 'DIV',
    },
  ])('says that $missing is missing for the BMI', async ({ overview, hint, tag }) => {
    const { tile, partsOf } = await render(overview);

    expect(partsOf('bmi')).toEqual(['BMI', '–', hint]);
    expect(tile('bmi')!.tagName).toBe(tag);
  });

  // Task 73, AC-5
  it("opens the last added weights from the weight's tile", async () => {
    const { openList, list, clickButton, settle } = await render(filled);

    await openList('weight');
    // An entry as it was typed.
    expect(list()).toEqual({
      title: 'Last added weights',
      rows: [
        ['81.85 kg', 'Dec 16'],
        ['84 kg', 'Dec 30, 2025'],
      ],
    });

    await clickButton('Close');
    await settle();
    expect(list()).toBeNull();
  });

  // Task 107, AC-12, and task 104, AC-1 to AC-3: no list opens from a chart.
  it.each([
    { kind: 'weights and measures', overview: filled, periodCounts: [3, 3] },
    { kind: 'only weights', overview: { ...filled, recentMeasures: [] }, periodCounts: [3, 0] },
    { kind: 'only measures', overview: { ...filled, weightWeek: null, recentWeights: [] }, periodCounts: [0, 3] },
    { kind: 'no entries', overview: empty, periodCounts: [0, 0] },
  ])('has periods on the chart of each kind, and a sentence on the other, with $kind', async (expected) => {
    const { element, weightCard, measuresCard, weightPeriods, measuresPeriods } = await render(expected.overview);

    expect([weightPeriods().length, measuresPeriods().length]).toEqual(expected.periodCounts);
    expect(weightCard()!.includes('Add a weight, and this chart will show how it changes.')).toBe(
      expected.periodCounts[0] === 0,
    );
    expect(measuresCard()!.includes('Add measures, and this chart will show how they change.')).toBe(
      expected.periodCounts[1] === 0,
    );
    expect(element.querySelectorAll('app-chart-card button')).toHaveLength(0);
  });

  // Task 107, AC-8
  it.each([
    { kind: 'an FTP', overview: withFtp, titles: ['Latest', 'Weight over time', 'Measures over time', 'FTP'] },
    { kind: 'no FTP', overview: filled, titles: ['Latest', 'Weight over time', 'Measures over time'] },
  ])('has its cards in order with $kind', async ({ overview, titles }) => {
    const { element } = await render(overview, chartOf(82), overview.latestFtp ? [latestFtp] : undefined);

    expect([...element.querySelectorAll('h2')].map((title) => title.textContent?.trim())).toEqual(titles);
  });

  // Task 107, AC-13: the weight of 4 months ago is in no answer for 3 months, but in the overview.
  it("says that the period has no weight, beside the measures' points", async () => {
    const { weightCard, weightPeriods, measuresCard } = await render(filled, { ...chartOf(0, 86.5), weight: [] });

    expect(weightCard()).toContain('Nothing in this period.');
    expect(weightPeriods()).toHaveLength(3);
    expect(measuresCard()).toContain('86.5 cm');
  });

  // Task 73, AC-6 and AC-7
  it('makes a button of the tile of the weight, named by what it says', async () => {
    const { tile } = await render(filled);

    expect(tile('weight')!.tagName).toBe('BUTTON');
    expect(tile('weight')!.getAttribute('aria-haspopup')).toBe('dialog');
    // No label of its own, which would replace the values.
    expect(tile('weight')!.hasAttribute('aria-label')).toBe(false);
    expect(tile('weight')!.textContent).toContain('82.0 kg');
  });

  // Task 105, AC-6 and AC-9
  it("opens the BMI's ranges from its tile, with the kilograms to the normal one", async () => {
    const { openList, bmiDialog, list } = await render({ ...filled, ...bmiWithNormalWeight });

    await openList('bmi');

    expect(list()).toBeNull();
    expect(bmiDialog()!.title).toBe('Your BMI');
    expect(bmiDialog()!.parts).toEqual({
      value: '25.0',
      range: 'Overweight',
      average: 'Average weight: 82.0 kg, This week',
      distance: '0.3 kg to lose to reach the normal range',
      normalWeights: 'Normal weight for your height: 60.5–81.7 kg',
      note: expect.stringContaining('WHO') as string,
    });
    expect(bmiDialog()!.rows.map((row) => row.includes('Your range'))).toEqual([false, false, true, false]);
  });

  // Task 105, AC-10
  it("names a past week by its dates in the BMI's dialog", async () => {
    const { openList, bmiDialog } = await render({
      ...filled,
      ...bmiWithNormalWeight,
      weightWeek: { from: '2026-12-07', to: '2026-12-13', averageKg: 82, entryCount: 1, changeKg: null },
    });

    await openList('bmi');

    expect(bmiDialog()!.parts['average']).toMatch(/^Average weight: 82\.0 kg, Dec 7\s*–\s*13$/);
  });

  // Task 105, AC-5 and AC-11: `bmi` is an answer of an API older than the kilograms.
  it.each([
    { api: 'an API without them', answer: bmi },
    { api: 'none answered', answer: { ...bmi, bmi: { ...bmi.bmi, normalWeight: null } } },
  ])('has the ranges alone, without kilograms, with $api', async ({ answer }) => {
    const { openList, bmiDialog } = await render({ ...filled, ...answer });

    await openList('bmi');

    expect(Object.keys(bmiDialog()!.parts)).toEqual(['value', 'range', 'average', 'note']);
    expect(bmiDialog()!.rows).toHaveLength(4);
    expect(bmiDialog()!.rows[2]).toContain('Your range');
  });

  // Task 105, AC-13
  it("has the BMI's dialog in Polish, with decimal commas", async () => {
    await TestBed.inject(LanguageService).use('pl');
    const { openList, bmiDialog } = await render({ ...filled, ...bmiWithNormalWeight });

    await openList('bmi');

    expect(bmiDialog()).toEqual({
      title: 'Twoje BMI',
      parts: {
        value: '25,0',
        range: 'Nadwaga',
        average: 'Średnia waga: 82,0 kg, Ten tydzień',
        distance: '0,3 kg do zrzucenia, by wejść w zakres prawidłowy',
        normalWeights: 'Prawidłowa waga dla Twojego wzrostu: 60,5–81,7 kg',
        note: 'To zakresy WHO dla dorosłych. BMI nie odróżnia mięśni od tłuszczu, więc u osób trenujących siłowo bywa zawyżone.',
      },
      rows: [
        ['Niedowaga', 'poniżej 18,5', 'Waga jest niska w stosunku do wzrostu.'],
        ['Waga prawidłowa', '18,5–24,9', 'Waga mieści się w typowym zakresie dla wzrostu.'],
        ['Nadwaga', '25,0–29,9', 'Waga jest powyżej typowego zakresu dla wzrostu.', 'Twój zakres'],
        ['Otyłość', '30,0 lub więcej', 'Waga jest znacznie powyżej typowego zakresu dla wzrostu.'],
      ],
    });
  });

  // Task 105, AC-14: the tile isn't focused by the tap here, as in Safari.
  it.each(['Close', 'Escape'])("puts the focus on the BMI's tile after %s", async (way) => {
    const { fixture, openList, bmiDialog, tile, clickButton, settle } = await render({
      ...filled,
      ...bmiWithNormalWeight,
    });
    await openList('bmi');
    expect(bmiDialog()).not.toBeNull();

    if (way === 'Close') {
      await clickButton('Close');
    } else {
      // The harness's `close` presses Escape.
      await (await TestbedHarnessEnvironment.documentRootLoader(fixture).getHarness(RadDialogHarness)).close();
    }
    await settle();

    expect(bmiDialog()).toBeNull();
    expect(document.activeElement).toBe(tile('bmi'));
  });

  // Task 73, AC-2
  it("labels an earlier week's average with its dates", async () => {
    const { latestCard, partsOf } = await render({
      ...filled,
      ...bmi,
      weightWeek: { from: '2026-12-07', to: '2026-12-13', averageKg: 82.3, entryCount: 1, changeKg: null },
    });

    expect(partsOf('weight').at(-1)).toMatch(/Dec 7\s*–\s*13/);
    // Task 88, AC-15
    expect(partsOf('bmi').at(-1)).toMatch(/Dec 7\s*–\s*13/);
    expect(latestCard()).not.toContain('This week');
  });

  it('writes in Polish with decimal commas', async () => {
    await TestBed.inject(LanguageService).use('pl');
    const { latestCard, weightCard, partsOf } = await render({ ...filled, ...bmi });

    expect(latestCard()).toContain('82,0 kg');
    expect(latestCard()).toContain('Ten tydzień');
    expect(partsOf('bmi')).toEqual(['BMI', '25,0', 'Nadwaga', 'Ten tydzień']);
    expect(weightCard()).toContain('82,0 kg');
  });

  // Task 73, AC-3
  it.each([
    { kind: 'nothing', overview: empty, hasWeight: false },
    { kind: 'only weights', overview: { ...filled, recentMeasures: [] }, hasWeight: true },
    { kind: 'only measures', overview: { ...filled, weightWeek: null, recentWeights: [] }, hasWeight: false },
  ])('says that the weight is missing with $kind, and keeps the buttons', async ({ overview, hasWeight }) => {
    const { latestCard, tile } = await render(overview);

    expect(latestCard()!.includes("No weight yet. Add one to see your week's average.")).toBe(!hasWeight);
    expect(tile('weight') !== null).toBe(hasWeight);
    expect(latestCard()).not.toContain('No measures yet');
    // Task 88, AC-16
    expect(latestCard()).toMatch(/Add FTP.*Add weight.*Add measures/);
  });

  // AC-21
  it('asks again after a failed load', async () => {
    const { alert, element, untilAsked, settle, latestCard } = await render(null);
    expect(alert()).toBe("Couldn't load your measures.");

    [...element.querySelectorAll('button')].find((button) => button.textContent?.includes('Try again'))!.click();
    await untilAsked();
    expectOverview().flush(filled);
    await settle();

    expect(latestCard()).toContain('82.0 kg');
  });

  // AC-22: the average is the API's, so the page asks for it again.
  it('shows the new average after a weight is added', async () => {
    const { clickButton, type, settle, untilAsked, latestCard, weightCard } = await render(empty);

    await clickButton('Add weight');
    await type('Weight (kg)', '82,4');
    await clickButton('Save');
    httpTesting
      .expectOne('/api/body/weights')
      .flush({ id: weightId, date: '2026-12-17', weightKg: 82.4 }, { status: 201, statusText: 'Created' });
    await untilAsked();
    expect(document.querySelector('app-add-weight-dialog')).toBeNull();
    expectOverview().flush(filled);
    // Task 72, AC-18: the chart follows.
    expectCharts().flush(chartOf(77.7));
    await settle();

    expect(latestCard()).toContain('82.0 kg');
    expect(weightCard()).toContain('77.7 kg');
  });

  // Task 73, AC-4
  it('shows the new values after measures are added, and asks nothing when the dialog is cancelled', async () => {
    const { clickButton, type, settle, untilAsked, measuresCard } = await render(empty);
    await clickButton('Add measures');
    await clickButton('Cancel');
    await settle();

    await clickButton('Add measures');
    await type('Waist (cm)', '86,5');
    await clickButton('Save');
    httpTesting.expectOne('/api/body/measures').flush(filled.recentMeasures[0], { status: 201, statusText: 'Created' });
    await untilAsked();
    expectOverview().flush(filled);
    expectCharts().flush(chartOf(82, 86.5));
    await settle();

    expect(measuresCard()).toContain('86.5 cm');
  });

  // What the API answers once the first weight is gone.
  const withoutFirstWeight: BodyOverviewResponse = {
    ...filled,
    weightWeek: { from: '2025-12-29', to: '2026-01-04', averageKg: 84, entryCount: 1, changeKg: null },
    recentWeights: filled.recentWeights.slice(1),
  };

  const flushDelete = (url: string) =>
    httpTesting.expectOne({ method: 'DELETE', url }).flush(null, { status: 204, statusText: 'No Content' });

  // Task 73, AC-8
  it('deletes an entry once confirmed, and keeps the list open without it', async () => {
    const { openList, list, clickIconButton, clickButton, settle, untilAsked, latestCard, weightCard } =
      await render(filled);
    await openList('weight');

    await clickIconButton('Delete 81.85 kg, Dec 16');
    // Task 83, AC-9 and AC-16: `filled` is also an answer of an API older than `ftpResults`, which names none.
    expect(document.querySelector('app-delete-entry-dialog p')?.textContent?.trim()).toBe('81.85 kg, Dec 16.');
    await clickButton('Delete');
    flushDelete(`/api/body/weights/${weightId}`);
    await untilAsked();
    expectOverview().flush(withoutFirstWeight);
    // Task 72, AC-18: the chart follows.
    expectCharts().flush(chartOf(77.7));
    await settle();

    expect(document.querySelector('app-delete-entry-dialog')).toBeNull();
    expect(list()!.rows).toEqual([['84 kg', 'Dec 30, 2025']]);
    expect(latestCard()).toContain('84.0 kg');
    expect(weightCard()).toContain('77.7 kg');
    expect(weightCard()).not.toContain('82.0 kg');
  });

  // Task 73, AC-8: the first delete after midnight asks for another day, and the list must not lose its entries
  // meanwhile.
  it('keeps the list open when a delete moves the page on to a new day', async () => {
    const { openList, list, clickIconButton, clickButton, settle, untilAsked } = await render(filled);
    await openList('weight');
    vi.setSystemTime(new Date(2026, 11, 18, 0, 5));

    await clickIconButton('Delete 81.85 kg, Dec 16');
    await clickButton('Delete');
    flushDelete(`/api/body/weights/${weightId}`);
    await untilAsked();
    const overviewRequest = expectOverview('2026-12-18');
    const chartRequests = expectCharts('THREE_MONTHS', '2026-12-18');
    expect(list()!.rows).toHaveLength(2);
    overviewRequest.flush(withoutFirstWeight);
    chartRequests.flush(chartOf(77.7));
    await settle();

    expect(list()!.rows).toEqual([['84 kg', 'Dec 30, 2025']]);
  });

  // Task 73, AC-8 and AC-10; task 104, AC-6
  it('counts an entry already deleted on another device as deleted, and closes the list with its last one', async () => {
    const { openList, list, clickIconButton, clickButton, settle, untilAsked, tile, weightCard, measuresCard } =
      await render({
        ...filled,
        recentWeights: filled.recentWeights.slice(0, 1),
      });
    await openList('weight');

    await clickIconButton('Delete 81.85 kg, Dec 16');
    await clickButton('Delete');
    httpTesting
      .expectOne({ method: 'DELETE', url: `/api/body/weights/${weightId}` })
      .flush(null, { status: 404, statusText: 'Not Found' });
    await untilAsked();
    expectOverview().flush({ ...filled, weightWeek: null, recentWeights: [] });
    expectCharts().flush({ ...chartOf(0, 86.5), weight: [] });
    await settle();

    expect(document.querySelector('app-delete-entry-dialog')).toBeNull();
    expect(list()).toBeNull();
    // The tile is gone with the last entry.
    expect(tile('weight')).toBeNull();
    expect(document.activeElement?.textContent).toContain('Add weight');
    // Task 107, AC-12: nor is there a weight to chart, and the measures stay.
    expect(weightCard()).toContain('Add a weight, and this chart');
    expect(measuresCard()).toContain('86.5 cm');
  });

  // Task 73, AC-11
  it("closes the list when the page can't be loaded after a delete, and offers another try", async () => {
    const { openList, list, clickIconButton, clickButton, settle, untilAsked, alert, latestCard } =
      await render(filled);
    await openList('weight');

    await clickIconButton('Delete 81.85 kg, Dec 16');
    await clickButton('Delete');
    flushDelete(`/api/body/weights/${weightId}`);
    await untilAsked();
    expectOverview().error(new ProgressEvent('error'));
    expectCharts().flush(chartOf(77.7));
    await settle();

    expect(list()).toBeNull();
    expect(alert()).toBe("Couldn't load your measures.");
    const retried = clickButton('Try again');
    await untilAsked();
    // The values from before the delete don't come back meanwhile.
    expect(latestCard()).toBeNull();
    expectOverview().flush(withoutFirstWeight);
    await retried;
    await settle();
    expect(latestCard()).toContain('84.0 kg');
  });

  // Task 73, AC-9
  it('sends nothing when the delete is cancelled, and keeps the entry when it fails', async () => {
    const { openList, list, clickIconButton, clickButton, settle, alert } = await render(filled);
    await openList('weight');

    await clickIconButton('Delete 81.85 kg, Dec 16');
    await clickButton('Cancel');
    await settle();
    httpTesting.expectNone({ method: 'DELETE' });
    expect(list()!.rows).toHaveLength(2);

    await clickIconButton('Delete 81.85 kg, Dec 16');
    await clickButton('Delete');
    httpTesting.expectOne({ method: 'DELETE' }).error(new ProgressEvent('error'));
    await settle();
    expect(alert()).toContain("Couldn't reach Workouterr.");
    expect(list()!.rows).toHaveLength(2);
  });

  // AC-26
  it('asks for the new week when the page is shown again after a date change, not on the same day', async () => {
    const { settle, latestCard } = await render(filled);
    document.dispatchEvent(new Event('visibilitychange'));
    await settle();
    httpTesting.expectNone('/api/body?today=2026-12-17');

    vi.setSystemTime(new Date(2026, 11, 21, 8));
    document.dispatchEvent(new Event('visibilitychange'));
    TestBed.tick();
    expectOverview('2026-12-21').flush(filled);
    expectCharts('THREE_MONTHS', '2026-12-21').flush(chartOf(82));
    await settle();

    // Last week now: its dates instead of "This week".
    expect(latestCard()).toMatch(/Dec 14\s*–\s*20/);
  });

  const renderWithFtp = (points: FtpPointResponse[] | null = [latestFtp]) => render(withFtp, chartOf(82), points);

  // The weight's and the measures' cards, each with the period and the values of its own.
  const cards = [
    { card: 'weight', other: 'measures', changed: '77.7 kg', first: '82.0 kg', others: '86 cm' },
    { card: 'measures', other: 'weight', changed: '70 cm', first: '86 cm', others: '82.0 kg' },
  ] as const;
  const renderBoth = async () => {
    const screen = await render(filled, chartOf(82, 86));
    return {
      ...screen,
      textOf: { weight: screen.weightCard, measures: screen.measuresCard },
      periodsOf: { weight: screen.weightPeriods, measures: screen.measuresPeriods },
    };
  };
  const checkedOf = (periods: HTMLInputElement[]) => periods.map(({ checked }) => checked);

  // Task 107, AC-9; task 72, AC-17, and tasks 82 and 95: `verify` finds any other request.
  it.each(cards)(
    'asks for another period of the $card chart alone, and keeps its old lines until the answer',
    async ({ card, other, changed, first, others }) => {
      const { textOf, periodsOf, settle, untilAsked } = await renderBoth();
      for (const kind of [card, other]) {
        expect(checkedOf(periodsOf[kind]())).toEqual([true, false, false]);
        expect(periodsOf[kind]().map((radio) => radio.closest('rad-form-input-radio')?.textContent?.trim())).toEqual([
          '3 months',
          '1 year',
          'All',
        ]);
      }

      for (const [index, period] of [
        [1, 'ONE_YEAR'],
        [2, 'ALL'],
      ] as const) {
        periodsOf[card]()[index].click();
        await untilAsked();
        const request = expectChart(period);
        expect(textOf[card]()).toContain(index === 1 ? first : changed);
        expect(textOf[other]()).toContain(others);
        request.flush(chartOf(77.7, 70));
        await settle();

        expect(textOf[card]()).toContain(changed);
        expect(textOf[card]()).not.toContain(first);
        expect(checkedOf(periodsOf[card]())).toEqual([0, 1, 2].map((place) => place === index));
        expect(textOf[other]()).toContain(others);
        expect(checkedOf(periodsOf[other]())).toEqual([true, false, false]);
      }
    },
  );

  // Task 107, AC-11
  it.each(cards)(
    "says so on the $card card alone when its points can't be loaded, and asks for them alone",
    async ({ card, other, changed, others }) => {
      const { element, textOf, periodsOf, clickButton, settle, untilAsked, latestCard } = await renderBoth();
      periodsOf[card]()[1].click();
      await untilAsked();
      expectChart('ONE_YEAR').error(new ProgressEvent('error'));
      await settle();

      expect(element.querySelectorAll('[role="alert"]')).toHaveLength(1);
      expect(textOf[card]()).toContain("Couldn't load the chart.");
      expect(textOf[other]()).toContain(others);
      expect(latestCard()).toContain('82.0 kg');

      const retried = clickButton('Try again');
      await untilAsked();
      expectChart('ONE_YEAR').flush(chartOf(77.7, 70));
      await retried;
      await settle();
      expect(textOf[card]()).toContain(changed);
      expect(textOf[other]()).toContain(others);
    },
  );

  // Task 72, AC-20
  it("says so on both cards when neither's points can be loaded", async () => {
    const { element, latestCard, weightCard, measuresCard } = await render(filled, null);

    expect(element.querySelectorAll('[role="alert"]')).toHaveLength(2);
    expect(weightCard()).toContain("Couldn't load the chart.");
    expect(measuresCard()).toContain("Couldn't load the chart.");
    expect(latestCard()).toContain('82.0 kg');
  });

  // Task 78, AC-12
  it('has the FTP tile and its chart once there is a result', async () => {
    const { tile, ftpCard } = await renderWithFtp();

    expect([...tile('ftp')!.querySelectorAll('[data-part]')].map((part) => part.textContent?.trim())).toEqual([
      'FTP',
      '265 W',
      '3.23 W/kg',
      'Dec 15',
    ]);
    expect(ftpCard()).toContain('265 W · 3.23 W/kg');
  });

  // Task 78, AC-11 and AC-12: `filled` is an answer from an API that doesn't have the FTP yet. `verify` finds a request
  // for its chart.
  it.each([
    { api: 'an API without the FTP', overview: filled },
    { api: 'no result', overview: { ...filled, latestFtp: null, recentFtp: [] } },
  ])('has only the button with $api', async ({ overview }) => {
    const { tile, ftpCard, latestCard } = await render(overview);

    expect(tile('ftp')).toBeNull();
    expect(ftpCard()).toBeNull();
    expect(latestCard()).toContain('Add FTP');
  });

  // Task 78, AC-14
  it('shows the tile and the chart after the first result is added', async () => {
    const { clickButton, type, settle, untilAsked, tile, ftpCard } = await render(filled);

    // Task 83: the form asks for today's weight as it opens.
    const opened = clickButton('Add FTP');
    await untilAsked();
    httpTesting.expectOne('/api/body/weights?date=2026-12-17').flush({ weightKg: 82.1 });
    await opened;
    await settle();
    await type('FTP (W)', '265');
    await clickButton('Save');
    httpTesting
      .expectOne('/api/body/ftp')
      .flush({ id: ftpId, date: '2026-12-17', watts: 265 }, { status: 201, statusText: 'Created' });
    await untilAsked();
    expectOverview().flush(withFtp);
    expectCharts().flush(chartOf(82));
    await untilAsked();
    expectFtpChart().flush({ points: [latestFtp] });
    await settle();

    expect(tile('ftp')!.textContent).toContain('265 W');
    expect(ftpCard()).toContain('265 W');
  });

  // Task 78, AC-14
  it('follows a deleted result, and closes the list, the tile and the chart with the last one', async () => {
    const { openList, list, clickIconButton, clickButton, settle, untilAsked, tile, ftpCard } = await renderWithFtp();
    await openList('ftp');
    expect(list()).toEqual({
      title: 'Last added FTP results',
      rows: [
        ['265 W', 'Dec 15'],
        ['240 W', 'Nov 10, 2025'],
      ],
    });

    await clickIconButton('Delete 265 W, Dec 15');
    await clickButton('Delete');
    flushDelete(`/api/body/ftp/${ftpId}`);
    await untilAsked();
    const older = { date: '2025-11-10', watts: 240, wattsPerKilogram: null };
    expectOverview().flush({ ...withFtp, latestFtp: older, recentFtp: withFtp.recentFtp!.slice(1) });
    expectCharts().flush(chartOf(82));
    // The older one is from before the last year.
    expectFtpChart().flush({ points: [] });
    await settle();
    expect(list()!.rows).toEqual([['240 W', 'Nov 10, 2025']]);
    expect(tile('ftp')!.textContent).toContain('240 W');
    expect(tile('ftp')!.textContent).not.toContain('W/kg');
    // Task 94: the card stays, as there is a result.
    expect(ftpCard()).toContain('Nothing in this period.');
    expect(ftpCard()).not.toContain('265 W');

    await clickIconButton('Delete 240 W, Nov 10, 2025');
    await clickButton('Delete');
    flushDelete(`/api/body/ftp/${olderFtpId}`);
    await untilAsked();
    expectFtpChart().flush({ points: [] });
    expectOverview().flush({ ...filled, latestFtp: null, recentFtp: [] });
    expectCharts().flush(chartOf(82));
    await settle();

    expect(list()).toBeNull();
    expect(tile('ftp')).toBeNull();
    expect(ftpCard()).toBeNull();
    expect(document.activeElement?.textContent).toContain('Add FTP');
  });

  // Task 78, AC-24
  it('asks for the W/kg again after a weight is added', async () => {
    const { clickButton, type, settle, untilAsked, tile, ftpCard } = await renderWithFtp();

    await clickButton('Add weight');
    await type('Weight (kg)', '80');
    await clickButton('Save');
    httpTesting
      .expectOne('/api/body/weights')
      .flush({ id: weightId, date: '2026-12-17', weightKg: 80 }, { status: 201, statusText: 'Created' });
    await untilAsked();
    const heavier = { ...latestFtp, wattsPerKilogram: 3.31 };
    expectOverview().flush({ ...withFtp, latestFtp: heavier });
    expectCharts().flush(chartOf(82));
    expectFtpChart().flush({ points: [heavier] });
    await settle();

    expect(tile('ftp')!.textContent).toContain('3.31 W/kg');
    expect(ftpCard()).toContain('3.31 W/kg');
  });

  // Task 78, AC-24
  it('asks for the W/kg again after a weight is deleted', async () => {
    const { openList, clickIconButton, clickButton, settle, untilAsked, tile, ftpCard } = await renderWithFtp();

    await openList('weight');
    await clickIconButton('Delete 81.85 kg, Dec 16');
    await clickButton('Delete');
    flushDelete(`/api/body/weights/${weightId}`);
    await untilAsked();
    const without = { ...latestFtp, wattsPerKilogram: null };
    expectOverview().flush({ ...withFtp, latestFtp: without });
    expectCharts().flush(chartOf(82));
    expectFtpChart().flush({ points: [without] });
    await settle();

    expect(tile('ftp')!.textContent).not.toContain('W/kg');
    expect(ftpCard()).not.toContain('W/kg');
  });

  // Task 83, AC-16
  it("deletes a date's only weighing with its FTP, and shows neither any more", async () => {
    const [weight, olderWeight] = filled.recentWeights;
    const { openList, list, clickIconButton, clickButton, settle, untilAsked, latestCard, weightCard, tile, ftpCard } =
      await render(
        {
          ...withFtp,
          recentWeights: [
            { ...weight, ftpResults: [withFtp.recentFtp![0]] },
            { ...olderWeight, ftpResults: [] },
          ],
        },
        chartOf(82),
        [latestFtp],
      );
    await openList('weight');

    await clickIconButton('Delete 81.85 kg, Dec 16');
    expect(document.querySelector('app-delete-entry-dialog p')?.textContent?.trim()).toBe(
      '81.85 kg, Dec 16. The FTP result of that day will be deleted too: 265 W.',
    );
    await clickButton('Delete');
    flushDelete(`/api/body/weights/${weightId}?ftpResultIds=${ftpId}`);
    await untilAsked();
    const older = { date: '2025-11-10', watts: 240, wattsPerKilogram: null };
    expectOverview().flush({ ...withoutFirstWeight, latestFtp: older, recentFtp: withFtp.recentFtp!.slice(1) });
    expectCharts().flush(chartOf(77.7));
    expectFtpChart().flush({ points: [] });
    await settle();

    expect(list()!.rows).toEqual([['84 kg', 'Dec 30, 2025']]);
    expect(latestCard()).toContain('84.0 kg');
    expect(weightCard()).toContain('77.7 kg');
    expect(tile('ftp')!.textContent).toContain('240 W');
    expect(ftpCard()).not.toContain('265 W');
  });

  // Task 78, AC-16, and task 94, AC-3: `verify` finds any other request.
  it("opens the FTP chart on 1 year and the weight's on 3 months, and switches its period alone", async () => {
    const { weightPeriods, ftpPeriods, settle, untilAsked } = await renderWithFtp();
    expect(ftpPeriods().map(({ checked }) => checked)).toEqual([true, false]);
    expect(weightPeriods().map(({ checked }) => checked)).toEqual([true, false, false]);

    ftpPeriods()[1].click();
    await untilAsked();
    expectFtpChart('ALL').flush({ points: [latestFtp] });
    await settle();

    expect(ftpPeriods().map(({ checked }) => checked)).toEqual([false, true]);
    expect(weightPeriods().map(({ checked }) => checked)).toEqual([true, false, false]);
  });

  // Task 107, AC-10; task 82, AC-4, and task 95, AC-3
  it.each(['added', 'deleted'])(
    'asks for the periods picked, not the first ones, after an entry is %s',
    async (change) => {
      const { weightCard, measuresCard, weightPeriods, measuresPeriods, ftpPeriods, openList, ...screen } =
        await renderWithFtp();
      const { clickButton, clickIconButton, type, settle, untilAsked } = screen;
      weightPeriods()[1].click();
      await untilAsked();
      expectChart('ONE_YEAR').flush(chartOf(82));
      await settle();
      measuresPeriods()[2].click();
      await untilAsked();
      expectChart('ALL').flush(chartOf(82, 86));
      await settle();
      ftpPeriods()[1].click();
      await untilAsked();
      expectFtpChart('ALL').flush({ points: [latestFtp] });
      await settle();

      if (change === 'added') {
        await clickButton('Add weight');
        await type('Weight (kg)', '80');
        await clickButton('Save');
        httpTesting
          .expectOne('/api/body/weights')
          .flush({ id: weightId, date: '2026-12-17', weightKg: 80 }, { status: 201, statusText: 'Created' });
      } else {
        await openList('weight');
        await clickIconButton('Delete 81.85 kg, Dec 16');
        await clickButton('Delete');
        flushDelete(`/api/body/weights/${weightId}`);
      }
      await untilAsked();
      expectOverview().flush(withFtp);
      expectChart('ONE_YEAR').flush(chartOf(77.7));
      expectChart('ALL').flush(chartOf(77.7, 70));
      expectFtpChart('ALL').flush({ points: [latestFtp] });
      await settle();

      expect(weightCard()).toContain('77.7 kg');
      expect(measuresCard()).toContain('70 cm');
      expect(checkedOf(weightPeriods())).toEqual([false, true, false]);
      expect(checkedOf(measuresPeriods())).toEqual([false, false, true]);
      expect(checkedOf(ftpPeriods())).toEqual([false, true]);
    },
  );

  // Task 78, AC-18
  it("says so on the FTP card alone when its points can't be loaded, and asks only for them again", async () => {
    const { element, settle, untilAsked, latestCard, weightCard, ftpCard } = await renderWithFtp(null);
    expect(element.querySelectorAll('[role="alert"]')).toHaveLength(1);
    expect(ftpCard()).toContain("Couldn't load the chart.");
    expect(latestCard()).toContain('265 W');
    expect(weightCard()).toContain('82.0 kg');

    [...element.querySelectorAll('button')].find((button) => button.textContent?.includes('Try again'))!.click();
    await untilAsked();
    expectFtpChart().flush({ points: [latestFtp] });
    await settle();

    expect(ftpCard()).toContain('265 W');
  });
});
