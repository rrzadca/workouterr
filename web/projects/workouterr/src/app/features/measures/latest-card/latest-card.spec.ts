import { TestBed } from '@angular/core/testing';
import { configurePageTests, screenOf } from '../../../core/testing/page.testing';
import type { BmiView } from '../bmi-tile/bmi-tile';
import { type FtpView, LatestCard, type WeekView } from './latest-card';

const week: WeekView = { title: null, average: '82.0 kg' };
const ftp: FtpView = { value: '265 W', wattsPerKilogram: '3.22 W/kg', date: 'Sep 12' };
const bmi: BmiView = { state: 'value', value: '25.4', range: 'OVERWEIGHT', week: null };

// What the card shows is tested through the page (`measures.spec.ts`); here, what it tells the page and where it puts
// the focus.
describe('LatestCard', () => {
  beforeEach(() => configurePageTests());
  afterEach(() => vi.useRealTimers());

  async function render(inputs: { week: WeekView | null; ftp?: FtpView; bmi?: BmiView }) {
    const fixture = TestBed.createComponent(LatestCard);
    fixture.componentRef.setInput('week', inputs.week);
    fixture.componentRef.setInput('ftp', inputs.ftp ?? null);
    fixture.componentRef.setInput('bmi', inputs.bmi ?? null);
    const card = fixture.componentInstance;
    const said: string[] = [];
    card.addWeight.subscribe(() => said.push('add weight'));
    card.addMeasures.subscribe(() => said.push('add measures'));
    card.addFtp.subscribe(() => said.push('add FTP'));
    card.tileTapped.subscribe((tile) => said.push(tile));
    card.bmiTapped.subscribe(() => said.push('BMI'));
    await fixture.whenStable();
    const element = fixture.nativeElement as HTMLElement;
    return { ...screenOf(fixture), card, element, said };
  }

  // The order of both: task 88, AC-13 and AC-16; the BMI: task 105, AC-6.
  it('says which button or tile was tapped', async () => {
    const { element, said } = await render({ week, ftp, bmi });

    element.querySelectorAll<HTMLButtonElement>('[data-add] button').forEach((button) => button.click());
    element.querySelectorAll<HTMLButtonElement>('button[data-tile]').forEach((tile) => tile.click());

    expect(said).toEqual(['add FTP', 'add weight', 'add measures', 'ftp', 'weight', 'BMI']);
  });

  // Task 78, AC-12 and AC-24
  it('has the W/kg under the watts, only the watts without one, and no tile without a result', async () => {
    const partsOf = (element: HTMLElement) =>
      [...element.querySelectorAll('[data-tile="ftp"] [data-part]')].map((part) => part.textContent?.trim());

    expect(partsOf((await render({ week, ftp })).element)).toEqual(['FTP', '265 W', '3.22 W/kg', 'Sep 12']);
    expect(partsOf((await render({ week, ftp: { ...ftp, wattsPerKilogram: null } })).element)).toEqual([
      'FTP',
      '265 W',
      'Sep 12',
    ]);
    const { element } = await render({ week });
    expect(element.querySelector('[data-tile="ftp"]')).toBeNull();
    expect(element.querySelector('[data-add="ftp"]')).not.toBeNull();
  });

  // Task 88: the sentence would otherwise split the two tiles into two rows.
  it('has the sentence about a missing weight above the tiles', async () => {
    const { element } = await render({ week: null, ftp, bmi: { state: 'noWeight' } });

    expect(
      [...element.querySelectorAll('li')].map(
        (item) => item.querySelector<HTMLElement>('[data-tile]')?.dataset['tile'] ?? item.textContent?.trim(),
      ),
    ).toEqual(["No weight yet. Add one to see your week's average.", 'ftp', 'bmi']);
  });

  it('puts the focus on a tile', async () => {
    const { card, element } = await render({ week, ftp, bmi });

    for (const tile of ['weight', 'ftp', 'bmi'] as const) {
      card.focusTile(tile);
      expect(document.activeElement?.tagName).toBe('BUTTON');
      expect(document.activeElement).toBe(element.querySelector(`button[data-tile="${tile}"]`));
    }
  });

  it.each([
    { tile: 'weight', button: 'Add weight' },
    { tile: 'ftp', button: 'Add FTP' },
    { tile: 'bmi', button: 'Add weight' },
  ] as const)('puts the focus on "$button" when the tile of $tile is gone', async ({ tile, button }) => {
    const { card } = await render({ week: null });

    card.focusTile(tile);

    expect(document.activeElement?.tagName).toBe('BUTTON');
    expect(document.activeElement?.textContent).toContain(button);
  });
});
