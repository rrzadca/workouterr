import { TestBed } from '@angular/core/testing';
import { LanguageService } from '../../../core/i18n/language';
import { configurePageTests } from '../../../core/testing/page.testing';
import { BmiTile, type BmiView } from './bmi-tile';

describe('BmiTile', () => {
  beforeEach(() => configurePageTests());
  afterEach(() => vi.useRealTimers());

  async function render(bmi: BmiView, language: 'en' | 'pl' = 'en') {
    await TestBed.inject(LanguageService).use(language);
    const fixture = TestBed.createComponent(BmiTile);
    fixture.componentRef.setInput('bmi', bmi);
    const tapped = vi.fn<() => void>();
    fixture.componentInstance.tapped.subscribe(tapped);
    await fixture.whenStable();
    const tile = (fixture.nativeElement as HTMLElement).querySelector<HTMLElement>('[data-tile="bmi"]')!;
    return {
      tile,
      tapped,
      parts: [...tile.querySelectorAll('[data-part]')].map((part) => part.textContent?.trim()),
    };
  }

  // AC-15
  it.each([
    { range: 'UNDERWEIGHT', english: 'Underweight', polish: 'Niedowaga' },
    { range: 'NORMAL_WEIGHT', english: 'Normal weight', polish: 'Waga prawidłowa' },
    { range: 'OVERWEIGHT', english: 'Overweight', polish: 'Nadwaga' },
    { range: 'OBESITY', english: 'Obesity', polish: 'Otyłość' },
  ] as const)('describes $range in each language, in the same colour', async ({ range, english, polish }) => {
    const bmi: BmiView = { state: 'value', value: '25.4', range, week: null };

    const shown = await render(bmi);
    expect(shown.parts).toEqual(['BMI', '25.4', english, 'This week']);
    // Neither good nor bad.
    expect(shown.tile.querySelector('[data-part="detail"]')!.className).not.toMatch(/success|danger|warning/);

    TestBed.resetTestingModule();
    configurePageTests();
    expect((await render(bmi, 'pl')).parts).toEqual(['BMI', '25.4', polish, 'Ten tydzień']);
  });

  // AC-15
  it('names an earlier week', async () => {
    const { parts } = await render({ state: 'value', value: '25.4', range: 'OVERWEIGHT', week: 'Dec 7 – 13' });

    expect(parts.at(-1)).toBe('Dec 7 – 13');
  });

  // Task 105, AC-6
  it('is a button that opens a dialog, named by what it says, and says when it is tapped', async () => {
    const { tile, tapped } = await render({ state: 'value', value: '25.4', range: 'OVERWEIGHT', week: null });

    expect(tile.tagName).toBe('BUTTON');
    expect(tile.getAttribute('aria-haspopup')).toBe('dialog');
    expect(tile.hasAttribute('aria-label')).toBe(false);
    expect(tile.textContent?.replace(/\s+/g, ' ').trim()).toMatch(/^BMI ?25\.4 ?Overweight ?This week$/);
    expect(tile.querySelector('rad-icon')).not.toBeNull();
    // Words, not a number: in the text font, and they may take a second line.
    expect(tile.querySelector('[data-part="detail"]')!.className).not.toMatch(/font-mono|whitespace-nowrap/);
    tile.click();
    expect(tapped).toHaveBeenCalledOnce();
  });

  // AC-14
  it('leads to Settings without a height', async () => {
    const { tile, parts } = await render({ state: 'noHeight' });

    expect(parts).toEqual(['BMI', '–', 'Add your height']);
    expect(tile.tagName).toBe('A');
    expect(tile.getAttribute('href')).toBe('/settings#body-details');
  });

  // AC-14
  it('asks for a weight without one, with nothing to tap', async () => {
    const { tile, parts } = await render({ state: 'noWeight' });

    expect(parts).toEqual(['BMI', '–', 'Add a weight first']);
    expect(tile.matches('a, button')).toBe(false);
    expect(tile.querySelector('a, button, rad-icon')).toBeNull();
  });
});
