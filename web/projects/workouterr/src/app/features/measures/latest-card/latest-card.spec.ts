import { TestBed } from '@angular/core/testing';
import { configurePageTests, screenOf } from '../../../core/testing/page.testing';
import { LatestCard, type LastValueView, type WeekView } from './latest-card';
import type { LatestTile } from './latest-tile';

const week: WeekView = { title: null, average: '82.0 kg' };
const lastValues: LastValueView[] = [
  { name: 'waist', value: '86.5 cm', date: 'Dec 15' },
  { name: 'leg', value: null, date: null },
];

// What the card shows is tested through the page (`measures.spec.ts`); here, what it tells the page and where it puts
// the focus.
describe('LatestCard', () => {
  beforeEach(() => configurePageTests());
  afterEach(() => vi.useRealTimers());

  async function render(inputs: { week: WeekView | null; lastValues: LastValueView[] }) {
    const fixture = TestBed.createComponent(LatestCard);
    fixture.componentRef.setInput('week', inputs.week);
    fixture.componentRef.setInput('lastValues', inputs.lastValues);
    const card = fixture.componentInstance;
    const said: string[] = [];
    card.addWeight.subscribe(() => said.push('add weight'));
    card.addMeasures.subscribe(() => said.push('add measures'));
    card.tileTapped.subscribe((tile: LatestTile) => said.push(tile));
    await fixture.whenStable();
    const element = fixture.nativeElement as HTMLElement;
    return { ...screenOf(fixture), card, element, said };
  }

  it('says which button or tile was tapped', async () => {
    const { clickButton, element, said } = await render({ week, lastValues });

    await clickButton('Add weight');
    await clickButton('Add measures');
    element.querySelectorAll<HTMLButtonElement>('button[data-tile]').forEach((tile) => tile.click());

    expect(said).toEqual(['add weight', 'add measures', 'weight', 'waist']);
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

  it('puts the focus on a tile', async () => {
    const { card, element } = await render({ week, lastValues });

    for (const tile of ['weight', 'waist'] as const) {
      card.focusTile(tile);
      expect(document.activeElement).toBe(element.querySelector(`button[data-tile="${tile}"]`));
    }
  });

  it.each([
    { tile: 'weight', button: 'Add weight' },
    { tile: 'waist', button: 'Add measures' },
  ] as const)('puts the focus on "$button" when the tile of $tile is gone', async ({ tile, button }) => {
    const { card } = await render({ week: null, lastValues: [] });

    card.focusTile(tile);

    expect(document.activeElement?.tagName).toBe('BUTTON');
    expect(document.activeElement?.textContent).toContain(button);
  });
});
