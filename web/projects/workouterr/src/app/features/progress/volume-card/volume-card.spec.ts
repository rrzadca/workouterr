import { HttpTestingController } from '@angular/common/http/testing';
import { Component, input, output } from '@angular/core';
import { DeferBlockBehavior, DeferBlockState, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import type { VolumeChartResponse, VolumeLineResponse } from '@workouterr/api-client';
import { LanguageService } from '../../../core/i18n/language';
import { ChartCard } from '../../charts/chart-card/chart-card';
import type { ChartLine } from '../../charts/chart-line';
import { ChangesChart } from '../../charts/changes-chart/changes-chart';
import { lineLooks } from '../../charts/line-looks';
import { configureMeasuresTests, screenOf } from '../../measures/measures.testing';
import { VolumeCard } from './volume-card';

const idOf = (number: number) => `0c1d2e3f-0000-4000-8000-00000000000${number}`;
const line = (number: number, name: string, points: [string, number, number][] = [], isArchived = false) => ({
  exerciseId: idOf(number),
  name,
  isArchived,
  points: points.map(([date, volume, changePercent]) => ({ date, volume, changePercent })),
});
const squat = line(1, 'Squat', [
  ['2026-12-05', 1080, 0],
  ['2026-12-12', 1440, 33.3],
]);
const bench = line(2, 'Bench press', [['2025-12-30', 612.5, 0]]);
const oldPress = line(3, 'Press', [['2026-12-15', 500, 0]], true);
const neverDone = line(4, 'Curl');

// Stands in for the drawing, which has its own spec. It shows the box it is given, as the drawing does.
@Component({ selector: 'app-changes-chart', template: '<ng-content />' })
class FakeChangesChart {
  readonly chart = input<Record<string, unknown[]>>();
  readonly lines = input<readonly ChartLine[]>();
  readonly markedDate = input<string | null>();
  readonly language = input<string>();
  readonly datePicked = output<string>();
}

describe('VolumeCard', () => {
  let httpTesting: HttpTestingController;

  beforeEach(async () => {
    configureMeasuresTests();
    TestBed.configureTestingModule({
      deferBlockBehavior: DeferBlockBehavior.Manual,
      providers: [provideRouter([])],
    });
    TestBed.overrideComponent(ChartCard, {
      remove: { imports: [ChangesChart] },
      add: { imports: [FakeChangesChart] },
    });
    await TestBed.compileComponents();
    httpTesting = TestBed.inject(HttpTestingController);
  });

  afterEach(() => {
    httpTesting.verify();
    vi.useRealTimers();
  });

  const expectChart = (period = 'THREE_MONTHS', today = '2026-12-17') =>
    httpTesting.expectOne(`/api/progress/volumes?today=${today}&period=${period}`);
  const answer = (...lines: VolumeLineResponse[]): VolumeChartResponse => ({ lines });

  async function render(...lines: VolumeLineResponse[]) {
    const fixture = TestBed.createComponent(VolumeCard);
    // Thursday 17 December 2026.
    fixture.componentRef.setInput('today', Date.UTC(2026, 11, 17));
    fixture.detectChanges();
    expectChart().flush(answer(...lines));
    const screen = screenOf(fixture);
    await screen.settle();
    const element = fixture.nativeElement as HTMLElement;
    const clean = (text: string | null | undefined) => text?.replace(/\s+/g, ' ').trim();
    const cells = (selector: string, cell: string) =>
      [...element.querySelectorAll(selector)].map((row) =>
        [...row.querySelectorAll(cell)].map((part) => clean(part.textContent)),
      );
    return {
      ...screen,
      fixture,
      element,
      text: () => clean(element.textContent),
      legend: () => [...element.querySelectorAll('li')].map((item) => clean(item.textContent)),
      markers: () => [...element.querySelectorAll('li svg path')].map((path) => path.getAttribute('d')),
      box() {
        const box = element.querySelector('app-changes-chart [data-testid="changes-box"]');
        return (
          box && {
            heading: clean(box.querySelector('[data-part="heading"]')?.textContent),
            rows: cells('[data-testid="changes-box"] [data-row]', '[data-part]'),
          }
        );
      },
      tableRows: () => cells('tbody tr', 'th, td'),
      periods: () => [...element.querySelectorAll<HTMLInputElement>('input[type="radio"]')],
      async draw() {
        await (await fixture.getDeferBlocks())[0].render(DeferBlockState.Complete);
        await fixture.whenStable();
        return fixture.debugElement.query((node) => node.componentInstance instanceof FakeChangesChart)
          .componentInstance as FakeChangesChart;
      },
    };
  }

  // AC-21
  it('has a line for every chosen exercise, by name, each with its own colour and marker', async () => {
    const { element, legend, markers, draw } = await render(squat, neverDone, oldPress, bench);

    expect(legend()).toEqual(['Bench press', 'Curl', 'Press (archived)', 'Squat']);
    const looks = Object.values(lineLooks).slice(0, 4);
    expect(markers()).toEqual(looks.map(({ marker }) => marker));
    expect(element.querySelector('rad-form-input-select, select')).toBeNull();
    // The real values are only in the box and the screen readers' table.
    expect(legend().join(' ')).not.toMatch(/kg|%/);

    const drawing = await draw();
    expect(drawing.lines()!.map(({ name, token }) => [name, token])).toEqual(
      [2, 4, 3, 1].map((number, index) => [idOf(number), looks[index].token]),
    );
    expect(drawing.chart()![idOf(1)]).toEqual(squat.points);
  });

  it('has six looks, all different', () => {
    const looks = Object.values(lineLooks);
    expect(looks).toHaveLength(6);
    for (const key of ['token', 'colourClass', 'marker'] as const) {
      expect(new Set(looks.map((look) => look[key])).size).toBe(6);
    }
  });

  // AC-22
  it("shows each started line's volume and change at a tapped date, with its own date when earlier", async () => {
    const { fixture, box, draw } = await render(squat, neverDone, oldPress, bench);
    const drawing = await draw();
    expect(box()).toBeNull();

    drawing.datePicked.emit('2026-12-12');
    await fixture.whenStable();
    expect(box()).toEqual({
      heading: 'Dec 12',
      rows: [
        ['Bench press', 'Dec 30, 2025', '612.5 kg', '0.0%'],
        ['Squat', '1440 kg', '+33.3%'],
      ],
    });

    drawing.datePicked.emit('2026-12-12');
    await fixture.whenStable();
    expect(box()).toBeNull();
  });

  // AC-22
  it('closes the box for another period, and keeps the old lines until its points come', async () => {
    const { fixture, box, draw, periods, untilAsked, settle, legend, tableRows } = await render(squat);
    const drawing = await draw();
    drawing.datePicked.emit('2026-12-12');
    await fixture.whenStable();
    expect(box()).not.toBeNull();
    expect(periods().map((period) => period.checked)).toEqual([true, false, false]);

    periods()[1].click();
    await untilAsked();
    expect(box()).toBeNull();
    expect(legend()).toEqual(['Squat']);
    expect(tableRows()).toHaveLength(2);

    expectChart('ONE_YEAR').flush(answer(line(1, 'Squat', [['2026-01-05', 900, 0]])));
    await settle();
    expect(tableRows()).toEqual([['Squat', 'Jan 5', '900 kg', '0.0%']]);
  });

  // AC-23
  it('says how to choose an exercise when none is, with a link, and no switch or legend', async () => {
    const { element, text, legend, periods } = await render();

    expect(text()).toContain(
      'No exercise is shown here yet. Turn on “Show in progress” in an exercise to add its line.',
    );
    expect(element.querySelector('a')?.getAttribute('href')).toBe('/exercises');
    expect(legend()).toEqual([]);
    expect(periods()).toHaveLength(0);
  });

  // AC-23
  it('says so when no chosen exercise has a point in the period, with the switch and the legend', async () => {
    const { element, text, legend, periods } = await render(neverDone);

    expect(text()).toContain('Nothing in this period.');
    expect(element.querySelector('a')).toBeNull();
    expect(legend()).toEqual(['Curl']);
    expect(periods()).toHaveLength(3);
  });

  // AC-23
  it('shows a single point at 0%', async () => {
    const { tableRows } = await render(oldPress);

    expect(tableRows()).toEqual([['Press (archived)', 'Dec 15', '500 kg', '0.0%']]);
  });

  // AC-25
  it('gives screen readers a table of every point, in the language on screen', async () => {
    const { element, fixture, tableRows, legend } = await render(squat, oldPress, bench);

    expect([...element.querySelectorAll('thead th')].map((heading) => heading.textContent?.trim())).toEqual([
      'Exercise',
      'Date',
      'Value',
      'Change',
    ]);
    expect(tableRows()).toEqual([
      ['Bench press', 'Dec 30, 2025', '612.5 kg', '0.0%'],
      ['Press (archived)', 'Dec 15', '500 kg', '0.0%'],
      ['Squat', 'Dec 5', '1080 kg', '0.0%'],
      ['Squat', 'Dec 12', '1440 kg', '+33.3%'],
    ]);

    await TestBed.inject(LanguageService).use('pl');
    await fixture.whenStable();
    expect(tableRows()[0]).toEqual(['Bench press', '30 gru 2025', '612,5 kg', '0,0%']);
    expect(legend()[1]).toBe('Press (zarchiwizowane)');
  });

  it('asks again when the day changes', async () => {
    const { fixture, untilAsked, settle, tableRows } = await render(squat);

    fixture.componentRef.setInput('today', Date.UTC(2026, 11, 18));
    await untilAsked();
    expectChart('THREE_MONTHS', '2026-12-18').flush(answer(bench));
    await settle();

    expect(tableRows()).toHaveLength(1);
  });
});
