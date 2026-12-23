import { HttpTestingController } from '@angular/common/http/testing';
import { DeferBlockBehavior, TestBed } from '@angular/core/testing';
import { RadFormInputRadioGroupHarness } from '@rrzadca/radinf-ui/form-inputs/form-input-radio/testing';
import { TestbedHarnessEnvironment } from '@angular/cdk/testing/testbed';
import type { BodyChartResponse, BodyOverviewResponse } from '@workouterr/api-client';
import { LanguageService } from '../../core/i18n/language';
import { Measures } from './measures';
import { configurePageTests, screenOf } from '../../core/testing/page.testing';

const weightId = '5c1d0a2e-0000-4000-8000-000000000001';
const measuresId = '5c1d0a2e-0000-4000-8000-0000000000a1';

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
  recentMeasures: [{ id: measuresId, date: '2026-12-15', chestCm: null, armCm: 36, waistCm: 86.5, legCm: null }],
};

const chartOf = (weightKg: number): BodyChartResponse => ({
  weight: [{ date: '2026-12-19', value: weightKg, changePercent: 0 }],
  chest: [],
  arm: [],
  waist: [],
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
  const expectChart = (period = 'THREE_MONTHS', today = '2026-12-17') =>
    httpTesting.expectOne(`/api/body/chart?today=${today}&period=${period}`);

  // `chart`: what its request answers, null for a failure.
  async function render(overview: BodyOverviewResponse | null, chart: BodyChartResponse | null = chartOf(82)) {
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
      expectChart().flush(chart);
    } else {
      expectChart().error(new ProgressEvent('error'));
    }
    const screen = screenOf(fixture);
    await screen.settle();
    const element = fixture.nativeElement as HTMLElement;
    const text = (selector: string) =>
      element.querySelector(selector)?.textContent?.replace(/\s+/g, ' ').trim() ?? null;
    const tile = (name: string) => element.querySelector<HTMLElement>(`[data-tile="${name}"]`);
    return {
      ...screen,
      fixture,
      element,
      latestCard: () => text('[aria-labelledby="measures-latest"]'),
      // The card with the chart: its values are in the screen readers' table.
      changesCard: () => text('[aria-labelledby="measures-changes"]'),
      tile,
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
      async pickPeriod(label: string) {
        const loader = TestbedHarnessEnvironment.loader(fixture);
        await (await loader.getHarness(RadFormInputRadioGroupHarness)).checkRadio({ label });
      },
    };
  }

  // Task 73, AC-1
  it("shows the week's average and the last measures in one card, without a list of entries", async () => {
    const { element, latestCard } = await render(filled);

    // One decimal even when it is a zero.
    expect(latestCard()).toContain('This week');
    expect(latestCard()).toContain('82.0 kg');
    expect(latestCard()).toContain('from 3 entries');
    expect(latestCard()).toContain('0.4 kg less than the week before');
    const values = [...element.querySelectorAll('[data-tile]:not([data-tile="weight"])')].map((tile) =>
      [...tile.querySelectorAll('[data-part]')].map((part) => part.textContent?.trim()),
    );
    expect(values).toEqual([
      ['Chest', '103.5 cm', 'Nov 20'],
      ['Arm', '36 cm', 'Dec 15'],
      ['Waist', '86.5 cm', 'Dec 15'],
      ['Leg', '–'],
    ]);
    expect(element.textContent).not.toContain('81.85 kg');
    expect(element.textContent).not.toContain('No measures yet');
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

  // Task 73, AC-5
  it.each(['chest', 'arm', 'waist'])(
    'opens the last added measures, whole entries, from the tile of %s',
    async (name) => {
      const { openList, list } = await render(filled);

      await openList(name);

      expect(list()).toEqual({ title: 'Last added measures', rows: [['Arm 36 cm, Waist 86.5 cm', 'Dec 15']] });
    },
  );

  // Task 73, AC-6 and AC-7
  it('makes a button of every tile with a value, named by what it says, and not of a dash', async () => {
    const { tile } = await render(filled);

    for (const name of ['weight', 'chest', 'arm', 'waist']) {
      expect(tile(name)!.tagName).toBe('BUTTON');
      expect(tile(name)!.getAttribute('aria-haspopup')).toBe('dialog');
      // No label of its own, which would replace the values.
      expect(tile(name)!.hasAttribute('aria-label')).toBe(false);
    }
    expect(tile('weight')!.textContent).toContain('82.0 kg');
    expect(tile('waist')!.textContent).toContain('86.5 cm');
    expect(tile('leg')!.tagName).not.toBe('BUTTON');
    expect(tile('leg')!.querySelector('button, rad-icon')).toBeNull();
  });

  // Task 73, AC-2
  it("labels an earlier week's average with its dates", async () => {
    const { latestCard } = await render({
      ...filled,
      weightWeek: { from: '2026-12-07', to: '2026-12-13', averageKg: 82.3, entryCount: 1, changeKg: null },
    });

    expect(latestCard()).toMatch(/Dec 7\s*–\s*13/);
    expect(latestCard()).not.toContain('This week');
    expect(latestCard()).toContain('from 1 entry');
    expect(latestCard()).not.toContain('the week before');
  });

  it.each([
    { changeKg: 0.5, text: '0.5 kg more than the week before' },
    { changeKg: 0, text: 'The same as the week before' },
  ])('writes a difference of $changeKg', async ({ changeKg, text }) => {
    const { latestCard } = await render({ ...filled, weightWeek: { ...filled.weightWeek!, changeKg } });

    expect(latestCard()).toContain(text);
  });

  it('writes in Polish with decimal commas', async () => {
    await TestBed.inject(LanguageService).use('pl');
    const { latestCard } = await render(filled);

    expect(latestCard()).toContain('82,0 kg');
    expect(latestCard()).toContain('z 3 wpisów');
    expect(latestCard()).toContain('0,4 kg mniej niż tydzień wcześniej');
    expect(latestCard()).toContain('86,5 cm');
  });

  // Task 73, AC-3
  it.each([
    { kind: 'neither', overview: empty, weightTile: false, measuresTiles: 0 },
    {
      kind: 'only weights',
      overview: { ...filled, lastMeasures: empty.lastMeasures, recentMeasures: [] },
      weightTile: true,
      measuresTiles: 0,
    },
    {
      kind: 'only measures',
      overview: { ...filled, weightWeek: null, recentWeights: [] },
      weightTile: false,
      measuresTiles: 4,
    },
  ])('says what is missing with $kind, and keeps both buttons', async ({ overview, weightTile, measuresTiles }) => {
    const { element, latestCard, tile } = await render(overview);

    const noWeight = "No weight yet. Add one to see your week's average.";
    const noMeasures = 'No measures yet. Add your chest, arm, waist or leg.';
    expect(latestCard()!.includes(noWeight)).toBe(!weightTile);
    expect(tile('weight') !== null).toBe(weightTile);
    expect(latestCard()!.includes(noMeasures)).toBe(measuresTiles === 0);
    expect(element.querySelectorAll('[data-tile]:not([data-tile="weight"])')).toHaveLength(measuresTiles);
    expect(latestCard()).toContain('Add weight');
    expect(latestCard()).toContain('Add measures');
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
    const { clickButton, type, settle, untilAsked, latestCard, changesCard } = await render(empty);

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
    expectChart().flush(chartOf(77.7));
    await settle();

    expect(latestCard()).toContain('82.0 kg');
    expect(changesCard()).toContain('77.7 kg');
  });

  // Task 73, AC-4
  it('shows the new values after measures are added, and asks nothing when the dialog is cancelled', async () => {
    const { clickButton, type, settle, untilAsked, latestCard, changesCard } = await render(empty);
    await clickButton('Add measures');
    await clickButton('Cancel');
    await settle();

    await clickButton('Add measures');
    await type('Waist (cm)', '86,5');
    await clickButton('Save');
    httpTesting.expectOne('/api/body/measures').flush(filled.recentMeasures[0], { status: 201, statusText: 'Created' });
    await untilAsked();
    expectOverview().flush(filled);
    expectChart().flush({ ...chartOf(82), waist: [{ date: '2026-12-15', value: 86.5, changePercent: 0 }] });
    await settle();

    expect(latestCard()).toContain('86.5 cm');
    expect(changesCard()).toContain('86.5 cm');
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
    const { openList, list, clickIconButton, clickButton, settle, untilAsked, latestCard, changesCard } =
      await render(filled);
    await openList('weight');

    await clickIconButton('Delete 81.85 kg, Dec 16');
    expect(document.querySelector('app-delete-entry-dialog')?.textContent).toContain('81.85 kg, Dec 16.');
    await clickButton('Delete');
    flushDelete(`/api/body/weights/${weightId}`);
    await untilAsked();
    expectOverview().flush(withoutFirstWeight);
    // Task 72, AC-18: the chart follows.
    expectChart().flush(chartOf(77.7));
    await settle();

    expect(document.querySelector('app-delete-entry-dialog')).toBeNull();
    expect(list()!.rows).toEqual([['84 kg', 'Dec 30, 2025']]);
    expect(latestCard()).toContain('84.0 kg');
    expect(changesCard()).toContain('77.7 kg');
    expect(changesCard()).not.toContain('82.0 kg');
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
    const chartRequest = expectChart('THREE_MONTHS', '2026-12-18');
    expect(list()!.rows).toHaveLength(2);
    overviewRequest.flush(withoutFirstWeight);
    chartRequest.flush(chartOf(77.7));
    await settle();

    expect(list()!.rows).toEqual([['84 kg', 'Dec 30, 2025']]);
  });

  // Task 73, AC-8 and AC-10
  it('counts an entry already deleted on another device as deleted, and closes the list with its last one', async () => {
    const { openList, list, clickIconButton, clickButton, settle, untilAsked, latestCard, changesCard } =
      await render(filled);
    await openList('waist');

    await clickIconButton('Delete Arm 36 cm, Waist 86.5 cm, Dec 15');
    await clickButton('Delete');
    httpTesting
      .expectOne({ method: 'DELETE', url: `/api/body/measures/${measuresId}` })
      .flush(null, { status: 404, statusText: 'Not Found' });
    await untilAsked();
    expectOverview().flush({ ...filled, lastMeasures: empty.lastMeasures, recentMeasures: [] });
    expectChart().flush(chartOf(77.7));
    await settle();

    expect(document.querySelector('app-delete-entry-dialog')).toBeNull();
    expect(list()).toBeNull();
    expect(latestCard()).toContain('No measures yet.');
    expect(changesCard()).toContain('77.7 kg');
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
    expectChart().flush(chartOf(77.7));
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
    expectChart('THREE_MONTHS', '2026-12-21').flush(chartOf(82));
    await settle();

    // Last week now: its dates instead of "This week".
    expect(latestCard()).toMatch(/Dec 14\s*–\s*20/);
  });

  // Task 72, AC-17
  it('asks for another period, and keeps the old lines until it is answered', async () => {
    const { pickPeriod, settle, untilAsked, changesCard } = await render(filled);
    expect(changesCard()).toContain('82.0 kg');

    // The harness waits for the page, which isn't stable until the answer comes.
    const picked = pickPeriod('1 year');
    await untilAsked();
    const request = expectChart('ONE_YEAR');
    expect(changesCard()).toContain('82.0 kg');
    request.flush(chartOf(77.7));
    await picked;
    await settle();

    expect(changesCard()).toContain('77.7 kg');
    expect(changesCard()).not.toContain('82.0 kg');
  });

  // Task 72, AC-20
  it("says so on the chart's card alone when its points can't be loaded, and asks again", async () => {
    const { element, settle, untilAsked, latestCard, changesCard } = await render(filled, null);
    expect(element.querySelectorAll('[role="alert"]')).toHaveLength(1);
    expect(changesCard()).toContain("Couldn't load the chart.");
    expect(latestCard()).toContain('82.0 kg');
    expect(latestCard()).toContain('86.5 cm');

    [...element.querySelectorAll('button')].find((button) => button.textContent?.includes('Try again'))!.click();
    await untilAsked();
    expectChart().flush(chartOf(77.7));
    await settle();

    expect(changesCard()).toContain('77.7 kg');
  });

  // Task 72, AC-19
  it('takes "no entries at all" from the overview, not from an empty period', async () => {
    const { changesCard } = await render(empty, { ...chartOf(0), weight: [] });

    expect(changesCard()).toContain('Add a weight or measures');
  });
});
