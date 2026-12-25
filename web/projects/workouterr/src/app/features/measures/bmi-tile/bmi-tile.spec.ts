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
    await fixture.whenStable();
    const tile = (fixture.nativeElement as HTMLElement).querySelector<HTMLElement>('[data-tile="bmi"]')!;
    return {
      tile,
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
  it('names an earlier week, and has nothing to tap', async () => {
    const { tile, parts } = await render({ state: 'value', value: '25.4', range: 'OVERWEIGHT', week: 'Dec 7 – 13' });

    expect(parts.at(-1)).toBe('Dec 7 – 13');
    expect(tile.matches('a, button')).toBe(false);
    expect(tile.querySelector('a, button, rad-icon')).toBeNull();
  });

  // AC-14
  it('leads to Settings without a height', async () => {
    const { tile, parts } = await render({ state: 'noHeight' });

    expect(parts).toEqual(['BMI', '–', 'Add your height']);
    expect(tile.tagName).toBe('A');
    expect(tile.getAttribute('href')).toBe('/settings');
  });

  // AC-14
  it('asks for a weight without one, with nothing to tap', async () => {
    const { tile, parts } = await render({ state: 'noWeight' });

    expect(parts).toEqual(['BMI', '–', 'Add a weight first']);
    expect(tile.matches('a, button')).toBe(false);
    expect(tile.querySelector('a, button, rad-icon')).toBeNull();
  });
});
