import { Component } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { RadDialog } from '@rrzadca/radinf-ui/dialog';
import { configurePageTests, screenOf } from '../../../core/testing/page.testing';
import { BmiDialog, type BmiDialogData } from './bmi-dialog';

@Component({ template: '' })
class TestPage {}

const overweight: BmiDialogData = {
  value: '25.8',
  range: 'OVERWEIGHT',
  average: '82.3 kg',
  week: null,
  normalWeight: { lightest: '58.8', heaviest: '79.4', distance: '2.9 kg' },
};

describe('BmiDialog', () => {
  beforeEach(() => configurePageTests());
  afterEach(() => vi.useRealTimers());

  async function open(data: BmiDialogData) {
    const fixture = TestBed.createComponent(TestPage);
    TestBed.inject(RadDialog).open<unknown, BmiDialogData>(BmiDialog, { data });
    const screen = screenOf(fixture);
    await screen.settle();
    const dialog = () => document.querySelector('app-bmi-dialog');
    const textOf = (element: Element) => element.textContent?.replace(/\s+/g, ' ').trim();
    return {
      ...screen,
      dialog,
      part: (name: string) => {
        const part = dialog()!.querySelector(`:scope [data-part="${name}"]`);
        return part && textOf(part);
      },
      rows: () =>
        [...dialog()!.querySelectorAll('li')].map((row) => [...row.querySelectorAll('[data-part]')].map(textOf)),
    };
  }

  // Task 105, AC-8
  it.each([
    { range: 'UNDERWEIGHT', name: 'Underweight', index: 0 },
    { range: 'NORMAL_WEIGHT', name: 'Normal weight', index: 1 },
    { range: 'OVERWEIGHT', name: 'Overweight', index: 2 },
    { range: 'OBESITY', name: 'Obesity', index: 3 },
  ] as const)('has the four ranges, and marks only $range, in words', async ({ range, name, index }) => {
    const { dialog, part, rows } = await open({ ...overweight, range });

    expect(dialog()!.querySelector('h2')?.textContent?.trim()).toBe('Your BMI');
    expect(part('value')).toBe('25.8');
    expect(part('range')).toBe(name);
    const expected = [
      ['Underweight', 'below 18.5', 'The weight is low for the height.'],
      ['Normal weight', '18.5–24.9', 'The weight is in the usual range for the height.'],
      ['Overweight', '25.0–29.9', 'The weight is above the usual range for the height.'],
      ['Obesity', '30.0 or more', 'The weight is well above the usual range for the height.'],
    ];
    expected[index].push('Your range');
    expect(rows()).toEqual(expected);
    // Neither good nor bad.
    expect(dialog()!.innerHTML).not.toMatch(/success|danger|warn/);
    expect(part('note')).toMatch(/^These are the WHO's ranges for adults\. A BMI can't tell muscle from fat/);
  });

  // Task 105, AC-9
  it.each([
    { range: 'UNDERWEIGHT', distance: '3.8 kg', sentence: '3.8 kg to gain to reach the normal range' },
    { range: 'NORMAL_WEIGHT', distance: '0.0 kg', sentence: 'Your weight is in the normal range' },
    { range: 'OVERWEIGHT', distance: '2.9 kg', sentence: '2.9 kg to lose to reach the normal range' },
    { range: 'OBESITY', distance: '20.6 kg', sentence: '20.6 kg to lose to reach the normal range' },
  ] as const)('says "$sentence", and names the normal weights', async ({ range, distance, sentence }) => {
    const { part } = await open({
      ...overweight,
      range,
      normalWeight: { lightest: '58.8', heaviest: '79.4', distance },
    });

    expect(part('distance')).toBe(sentence);
    expect(part('normalWeights')).toBe('Normal weight for your height: 58.8–79.4 kg');
  });

  it('closes on Close', async () => {
    const { dialog, clickButton, settle } = await open(overweight);

    await clickButton('Close');
    await settle();

    expect(dialog()).toBeNull();
  });
});
