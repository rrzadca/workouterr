import { HttpTestingController } from '@angular/common/http/testing';
import { DeferBlockState, TestBed } from '@angular/core/testing';
import type { BikeYearsResponse } from '@workouterr/api-client';
import { LanguageService } from '../../../core/i18n/language';
import { configurePageTests, screenOf } from '../../../core/testing/page.testing';
import { FakeLinesChart, useFakeLinesChart } from '../../charts/charts.testing';
import { barLook, barTrendLook } from '../../charts/line-looks';
import { YearlyDistanceCard } from './yearly-distance-card';

const answer = (...years: [number, number][]): BikeYearsResponse => ({
  years: years.map(([year, kilometers]) => ({ year, kilometers })),
});
// The spec's worked example.
const fourYears = answer([2023, 65.1], [2024, 0], [2025, 1230], [2026, 64]);

// Task 87
describe('YearlyDistanceCard', () => {
  let httpTesting: HttpTestingController;

  beforeEach(async () => {
    configurePageTests();
    await useFakeLinesChart();
    httpTesting = TestBed.inject(HttpTestingController);
  });

  afterEach(() => {
    httpTesting.verify();
    vi.useRealTimers();
  });

  const expectYears = (today = '2026-12-17') =>
    httpTesting.expectOne(`/api/progress/distances/bike/years?today=${today}`);

  async function render(response: BikeYearsResponse) {
    const fixture = TestBed.createComponent(YearlyDistanceCard);
    fixture.componentRef.setInput('today', Date.UTC(2026, 11, 17));
    fixture.detectChanges();
    expectYears().flush(response);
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
      title: () => clean(element.querySelector('h2')?.textContent),
      legend: () => [...element.querySelectorAll('li')].map((item) => clean(item.textContent)),
      box() {
        const box = element.querySelector('app-lines-chart [data-testid="chart-box"]');
        return (
          box && {
            heading: clean(box.querySelector('[data-part="heading"]')?.textContent),
            rows: cells('[data-testid="chart-box"] [data-row]', '[data-part]'),
          }
        );
      },
      tableRows: () => cells('tbody tr', 'th, td'),
      async draw() {
        await (await fixture.getDeferBlocks())[0].render(DeferBlockState.Complete);
        await fixture.whenStable();
        return fixture.debugElement.query((node) => node.componentInstance instanceof FakeLinesChart)
          .componentInstance as FakeLinesChart;
      },
    };
  }

  // AC-12
  it('has one line of bars, a year a point, and no period switch', async () => {
    const { title, text, legend, element, draw } = await render(fourYears);

    expect(title()).toBe('Bike distance by year');
    expect(text()).toContain('All rides together in each calendar year.');
    expect(legend()).toEqual(['All rides']);
    expect(element.querySelector('li svg path')?.getAttribute('d')).toBe(barLook.marker);
    expect(element.querySelectorAll('input[type="radio"]')).toHaveLength(0);

    const drawing = await draw();
    const [bars, ...others] = drawing.lines()!;
    expect(others).toEqual([]);
    expect(bars).toMatchObject({ isBars: true, token: barLook.token });
    expect(drawing.scale()!.pointSpan).toBe('year');
    const points = drawing.chart()![bars.id];
    expect(points.map(({ date }) => date)).toEqual(['2023-01-01', '2024-01-01', '2025-01-01', '2026-01-01']);
    expect(points.map((point) => drawing.scale()!.height(point))).toEqual([65.1, 0, 1230, 64]);
  });

  // Task 93, AC-15 and AC-17
  it('has the trend of the whole years, in a grey of its own, and says 0 km for an end below', async () => {
    const { legend, element, draw, text, fixture } = await render({
      ...answer([2023, 900.5], [2024, 0], [2025, 0], [2026, 64]),
      trend: { from: { year: 2023, kilometers: 750.4 }, to: { year: 2025, kilometers: -150.1 } },
    });

    expect(legend()).toEqual(['All rides', 'Trend']);
    expect(element.querySelector('li:last-child svg')?.classList).toContain('text-chart-total-trend');
    expect((await draw()).trend()).toMatchObject({
      look: barTrendLook,
      from: { date: '2023-01-01', height: 750.4 },
      to: { date: '2025-01-01', height: -150.1 },
    });
    expect(text()).toContain('Trend: from 750.4 km to 0 km.');

    await TestBed.inject(LanguageService).use('pl');
    await fixture.whenStable();
    expect(text()).toContain('Trend: od 750,4 km do 0 km.');
  });

  // Task 93, AC-15
  it.each([
    ['a null', { ...fourYears, trend: null }],
    ['an answer without the field', fourYears],
  ])('has no trend with %s', async (_, response) => {
    const { legend, draw, text } = await render(response);

    expect(legend()).toEqual(['All rides']);
    expect((await draw()).trend()).toBeNull();
    expect(text()).not.toContain('Trend');
  });

  // AC-13
  it('names a tapped or hovered year alone, the current one too, with its km', async () => {
    const { box, draw, fixture } = await render(fourYears);
    const drawing = await draw();
    expect(box()).toBeNull();

    drawing.datePicked.emit('2026-01-01');
    await fixture.whenStable();
    expect(box()).toEqual({ heading: '2026', rows: [['All rides', '64 km']] });
    drawing.datePicked.emit('2026-01-01');
    await fixture.whenStable();
    expect(box()).toBeNull();

    drawing.dateHovered.emit('2024-01-01');
    await fixture.whenStable();
    expect(box()).toEqual({ heading: '2024', rows: [['All rides', '0 km']] });
    drawing.dateHovered.emit(null);
    await fixture.whenStable();
    expect(box()).toBeNull();
  });

  // AC-14
  it('shows a single year', async () => {
    const { tableRows, draw } = await render(answer([2026, 34.7]));

    expect(tableRows()).toEqual([['All rides', '2026', '34.7 km']]);
    expect((await draw()).chart()).toEqual({ total: [{ date: '2026-01-01', kilometers: 34.7 }] });
  });

  // AC-14
  it("isn't there without a year, and leaves no gap", async () => {
    const { element } = await render(answer());

    expect(element.children).toHaveLength(0);
    expect(element.classList).toContain('contents');
  });

  // AC-16
  it('gives screen readers a table of every year, 0 km too, in the language on screen', async () => {
    const { element, fixture, tableRows } = await render(fourYears);

    expect([...element.querySelectorAll('thead th')].map((heading) => heading.textContent?.trim())).toEqual([
      'Sport',
      'Date',
      'Value',
    ]);
    expect(tableRows()).toEqual([
      ['All rides', '2023', '65.1 km'],
      ['All rides', '2024', '0 km'],
      ['All rides', '2025', '1230 km'],
      ['All rides', '2026', '64 km'],
    ]);

    await TestBed.inject(LanguageService).use('pl');
    await fixture.whenStable();
    expect(tableRows()[0]).toEqual(['Wszystkie jazdy', '2023', '65,1 km']);
  });

  it('keeps the bars while the answer of a new day loads', async () => {
    const { fixture, tableRows, untilAsked, settle } = await render(answer([2026, 10]));

    fixture.componentRef.setInput('today', Date.UTC(2027, 0, 1));
    await untilAsked();
    expect(tableRows()).toEqual([['All rides', '2026', '10 km']]);

    expectYears('2027-01-01').flush(answer([2026, 10], [2027, 0]));
    await settle();
    expect(tableRows()).toHaveLength(2);
  });
});
