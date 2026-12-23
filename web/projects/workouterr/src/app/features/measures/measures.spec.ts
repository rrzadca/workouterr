import { HttpTestingController } from '@angular/common/http/testing';
import { DeferBlockBehavior, TestBed } from '@angular/core/testing';
import { RadFormInputRadioGroupHarness } from '@rrzadca/radinf-ui/form-inputs/form-input-radio/testing';
import { TestbedHarnessEnvironment } from '@angular/cdk/testing/testbed';
import type { BodyChartResponse, BodyOverviewResponse } from '@workouterr/api-client';
import { LanguageService } from '../../core/i18n/language';
import { Measures } from './measures';
import { configureMeasuresTests, screenOf } from './measures.testing';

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
    configureMeasuresTests();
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
    return {
      ...screen,
      fixture,
      element,
      weightCard: () => text('[aria-labelledby="measures-weight"]'),
      measuresCard: () => text('[aria-labelledby="measures-body"]'),
      changesCard: () => text('[aria-labelledby="measures-changes"]'),
      async pickPeriod(label: string) {
        const loader = TestbedHarnessEnvironment.loader(fixture);
        await (await loader.getHarness(RadFormInputRadioGroupHarness)).checkRadio({ label });
      },
    };
  }

  // Task 71, AC-20
  it("shows the week's average, its count and difference, the last values and both lists", async () => {
    const { element, weightCard, measuresCard } = await render(filled);

    // One decimal even when it is a zero; an entry as it was typed.
    expect(weightCard()).toContain('This week');
    expect(weightCard()).toContain('82.0 kg');
    expect(weightCard()).toContain('from 3 entries');
    expect(weightCard()).toContain('0.4 kg less than the week before');
    const values = [...element.querySelectorAll('dl > div')].map((tile) =>
      [...tile.children].map((part) => part.textContent?.trim()),
    );
    expect(values).toEqual([
      ['Chest', '103.5 cm', 'Nov 20'],
      ['Arm', '36 cm', 'Dec 15'],
      ['Waist', '86.5 cm', 'Dec 15'],
      ['Leg', '–'],
    ]);
    const list = (label: string) =>
      [...element.querySelectorAll(`ul[aria-label="${label}"] li`)].map((row) =>
        [...row.querySelectorAll('span[data-part]')].map((part) => part.textContent?.replace(/\s+/g, ' ').trim()),
      );
    expect(list('Last added weights')).toEqual([
      ['81.85 kg', 'Dec 16'],
      ['84 kg', 'Dec 30, 2025'],
    ]);
    expect(list('Last added measures')).toEqual([['Arm 36 cm, Waist 86.5 cm', 'Dec 15']]);
    expect(measuresCard()).not.toContain('No measures yet');
  });

  // AC-20
  it("labels an earlier week's average with its dates", async () => {
    const { weightCard } = await render({
      ...filled,
      weightWeek: { from: '2026-12-07', to: '2026-12-13', averageKg: 82.3, entryCount: 1, changeKg: null },
    });

    expect(weightCard()).toMatch(/Dec 7\s*–\s*13/);
    expect(weightCard()).not.toContain('This week');
    expect(weightCard()).toContain('from 1 entry');
    expect(weightCard()).not.toContain('the week before');
  });

  it.each([
    { changeKg: 0.5, text: '0.5 kg more than the week before' },
    { changeKg: 0, text: 'The same as the week before' },
  ])('writes a difference of $changeKg', async ({ changeKg, text }) => {
    const { weightCard } = await render({ ...filled, weightWeek: { ...filled.weightWeek!, changeKg } });

    expect(weightCard()).toContain(text);
  });

  it('writes in Polish with decimal commas', async () => {
    await TestBed.inject(LanguageService).use('pl');
    const { weightCard, measuresCard } = await render(filled);

    expect(weightCard()).toContain('82,0 kg');
    expect(weightCard()).toContain('z 3 wpisów');
    expect(weightCard()).toContain('0,4 kg mniej niż tydzień wcześniej');
    expect(measuresCard()).toContain('86,5 cm');
  });

  // AC-21
  it('says so when there are no entries, and keeps both buttons', async () => {
    const { element, weightCard, measuresCard } = await render(empty);

    expect(weightCard()).toContain("No weight yet. Add one to see your week's average.");
    expect(weightCard()).toContain('Add weight');
    expect(measuresCard()).toContain('No measures yet. Add your chest, arm, waist or leg.');
    expect(measuresCard()).toContain('Add measures');
    expect(element.querySelectorAll('li')).toHaveLength(0);
  });

  // AC-21
  it('asks again after a failed load', async () => {
    const { alert, element, untilAsked, settle, weightCard } = await render(null);
    expect(alert()).toBe("Couldn't load your measures.");

    [...element.querySelectorAll('button')].find((button) => button.textContent?.includes('Try again'))!.click();
    await untilAsked();
    expectOverview().flush(filled);
    await settle();

    expect(weightCard()).toContain('82.0 kg');
  });

  // AC-22: the average is the API's, so the page asks for it again.
  it('shows the new average after a weight is added', async () => {
    const { clickButton, type, settle, untilAsked, weightCard, changesCard } = await render(empty);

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

    expect(weightCard()).toContain('82.0 kg');
    expect(changesCard()).toContain('77.7 kg');
  });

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
    expectChart().flush(chartOf(82));
    await settle();

    expect(measuresCard()).toContain('86.5 cm');
  });

  // AC-25
  it('deletes an entry once confirmed, and shows the page without it', async () => {
    const { clickIconButton, clickButton, settle, untilAsked, weightCard, changesCard } = await render(filled);

    await clickIconButton('Delete 81.85 kg, Dec 16');
    expect(document.querySelector('app-delete-entry-dialog')?.textContent).toContain('81.85 kg, Dec 16.');
    await clickButton('Delete');
    httpTesting
      .expectOne({ method: 'DELETE', url: `/api/body/weights/${weightId}` })
      .flush(null, { status: 204, statusText: 'No Content' });
    await untilAsked();
    expectOverview().flush({
      ...filled,
      weightWeek: { from: '2025-12-29', to: '2026-01-04', averageKg: 84, entryCount: 1, changeKg: null },
      recentWeights: filled.recentWeights.slice(1),
    });
    // Task 72, AC-18: the chart follows.
    expectChart().flush(chartOf(77.7));
    await settle();

    expect(document.querySelector('app-delete-entry-dialog')).toBeNull();
    expect(weightCard()).toContain('84.0 kg');
    expect(weightCard()).not.toContain('81.85 kg');
    expect(changesCard()).toContain('77.7 kg');
    expect(changesCard()).not.toContain('82.0 kg');
  });

  it('counts measures already deleted on another device as deleted', async () => {
    const { clickIconButton, clickButton, settle, untilAsked, changesCard } = await render(filled);

    await clickIconButton('Delete Arm 36 cm, Waist 86.5 cm, Dec 15');
    await clickButton('Delete');
    httpTesting
      .expectOne({ method: 'DELETE', url: `/api/body/measures/${measuresId}` })
      .flush(null, { status: 404, statusText: 'Not Found' });
    await untilAsked();

    expectOverview().flush({ ...filled, recentMeasures: [] });
    expectChart().flush(chartOf(77.7));
    await settle();
    expect(document.querySelector('app-delete-entry-dialog')).toBeNull();
    expect(changesCard()).toContain('77.7 kg');
    expect(changesCard()).not.toContain('82.0 kg');
  });

  // AC-25
  it('sends nothing when the delete is cancelled, and keeps the dialog open when it fails', async () => {
    const { clickIconButton, clickButton, settle, alert } = await render(filled);

    await clickIconButton('Delete 81.85 kg, Dec 16');
    await clickButton('Cancel');
    await settle();
    httpTesting.expectNone({ method: 'DELETE' });

    await clickIconButton('Delete 81.85 kg, Dec 16');
    await clickButton('Delete');
    httpTesting.expectOne({ method: 'DELETE' }).error(new ProgressEvent('error'));
    await settle();
    expect(alert()).toContain("Couldn't reach Workouterr.");
  });

  // AC-26
  it('asks for the new week when the page is shown again after a date change, not on the same day', async () => {
    const { settle, weightCard } = await render(filled);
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
    expect(weightCard()).toMatch(/Dec 14\s*–\s*20/);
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
    const { element, settle, untilAsked, weightCard, measuresCard, changesCard } = await render(filled, null);
    expect(element.querySelectorAll('[role="alert"]')).toHaveLength(1);
    expect(changesCard()).toContain("Couldn't load the chart.");
    expect(weightCard()).toContain('82.0 kg');
    expect(measuresCard()).toContain('86.5 cm');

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
