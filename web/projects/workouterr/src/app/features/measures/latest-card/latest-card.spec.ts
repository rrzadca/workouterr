import { TestBed } from '@angular/core/testing';
import { configurePageTests, screenOf } from '../../../core/testing/page.testing';
import { type FtpView, LatestCard, type LastValueView, type WeekView } from './latest-card';
import type { LatestTile } from './latest-tile';

const week: WeekView = { title: null, average: '82.0 kg' };
const lastValues: LastValueView[] = [
  { name: 'waist', value: '86.5 cm', date: 'Dec 15' },
  { name: 'leg', value: null, date: null },
];
const ftp: FtpView = { value: '265 W', wattsPerKilogram: '3.22 W/kg', date: 'Sep 12' };

// What the card shows is tested through the page (`measures.spec.ts`); here, what it tells the page and where it puts
// the focus.
describe('LatestCard', () => {
  beforeEach(() => configurePageTests());
  afterEach(() => vi.useRealTimers());

  async function render(inputs: { week: WeekView | null; lastValues: LastValueView[]; ftp?: FtpView }) {
    const fixture = TestBed.createComponent(LatestCard);
    fixture.componentRef.setInput('week', inputs.week);
    fixture.componentRef.setInput('lastValues', inputs.lastValues);
    fixture.componentRef.setInput('ftp', inputs.ftp ?? null);
    const card = fixture.componentInstance;
    const said: string[] = [];
    card.addWeight.subscribe(() => said.push('add weight'));
    card.addMeasures.subscribe(() => said.push('add measures'));
    card.addFtp.subscribe(() => said.push('add FTP'));
    card.tileTapped.subscribe((tile: LatestTile) => said.push(tile));
    await fixture.whenStable();
    const element = fixture.nativeElement as HTMLElement;
    return { ...screenOf(fixture), card, element, said };
  }

  it('says which button or tile was tapped', async () => {
    const { clickButton, element, said } = await render({ week, lastValues, ftp });

    await clickButton('Add weight');
    await clickButton('Add measures');
    await clickButton('Add FTP');
    element.querySelectorAll<HTMLButtonElement>('button[data-tile]').forEach((tile) => tile.click());

    expect(said).toEqual(['add weight', 'add measures', 'add FTP', 'weight', 'waist', 'ftp']);
  });

  // Task 76, AC-10
  it("gives the weight's tile the look of the measures', and a measure never taken the same without a button", async () => {
    const { element } = await render({ week, lastValues });
    const classesOf = (selector: string) =>
      ['weight', 'waist'].map((tile) => element.querySelector(`[data-tile="${tile}"]${selector}`)!.className);

    for (const part of ['', ' [data-part="name"]', ' [data-part="value"]', ' [data-part="date"]']) {
      const [weight, waist] = classesOf(part);
      expect(weight, part).toBe(waist);
    }
    expect(element.querySelector('[data-tile="leg"]')!.tagName).not.toBe('BUTTON');
  });

  // Task 78, AC-12 and AC-24
  it('has the W/kg under the watts, only the watts without one, and no tile without a result', async () => {
    const partsOf = (element: HTMLElement) =>
      [...element.querySelectorAll('[data-tile="ftp"] [data-part]')].map((part) => part.textContent?.trim());

    expect(partsOf((await render({ week, lastValues, ftp })).element)).toEqual(['FTP', '265 W', '3.22 W/kg', 'Sep 12']);
    expect(partsOf((await render({ week, lastValues, ftp: { ...ftp, wattsPerKilogram: null } })).element)).toEqual([
      'FTP',
      '265 W',
      'Sep 12',
    ]);
    const { element } = await render({ week, lastValues });
    expect(element.querySelector('[data-tile="ftp"]')).toBeNull();
    expect(element.querySelector('[data-add="ftp"]')).not.toBeNull();
  });

  it('puts the focus on a tile', async () => {
    const { card, element } = await render({ week, lastValues, ftp });

    for (const tile of ['weight', 'waist', 'ftp'] as const) {
      card.focusTile(tile);
      expect(document.activeElement).toBe(element.querySelector(`button[data-tile="${tile}"]`));
    }
  });

  it.each([
    { tile: 'weight', button: 'Add weight' },
    { tile: 'waist', button: 'Add measures' },
    { tile: 'ftp', button: 'Add FTP' },
  ] as const)('puts the focus on "$button" when the tile of $tile is gone', async ({ tile, button }) => {
    const { card } = await render({ week: null, lastValues: [] });

    card.focusTile(tile);

    expect(document.activeElement?.tagName).toBe('BUTTON');
    expect(document.activeElement?.textContent).toContain(button);
  });
});
