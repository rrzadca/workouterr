import type { Page } from '@playwright/test';
import { expect, logIn, openFromSidebar, test } from './fixtures';

// Plan task 71's "done when": a new user opens Measures from the sidebar, adds two weights and a set of measures, and
// sees the average of the two and the measures. Once in English and the light theme, once in Polish and the dark one.

// The screen's words in each language.
interface Words {
  addWeight: string;
  weight: string;
  addMeasures: string;
  waist: string;
  neck: string;
  save: string;
  page: string;
}

async function addWeight(page: Page, words: Words, weight: string) {
  await page.getByRole('button', { name: words.addWeight }).click();
  const dialog = page.getByRole('dialog');
  await dialog.getByLabel(words.weight).fill(weight);
  await dialog.getByRole('button', { name: words.save }).click();
  await expect(dialog).toBeHidden();
}

async function addMeasures(page: Page, words: Words, { neck, waist }: { neck: string; waist: string }) {
  await page.getByRole('button', { name: words.addMeasures }).click();
  const dialog = page.getByRole('dialog');
  await dialog.getByLabel(words.neck).fill(neck);
  await dialog.getByLabel(words.waist).fill(waist);
  await dialog.getByRole('button', { name: words.save }).click();
  await expect(dialog).toBeHidden();
}

test("shows the week's average and the last measures, in English and the light theme", async ({ page, user }) => {
  const words: Words = {
    page: 'Measures',
    addWeight: 'Add weight',
    weight: 'Weight (kg)',
    addMeasures: 'Add measures',
    neck: 'Neck (cm)',
    waist: 'Waist (cm)',
    save: 'Save',
  };
  await page.emulateMedia({ colorScheme: 'light' });
  await logIn(page, user);
  await openFromSidebar(page, words.page);
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'light');
  const weightCard = page.getByRole('region', { name: 'Weight' });
  const measuresCard = page.getByRole('region', { name: words.page });
  await expect(weightCard).toContainText('No weight yet.');
  await expect(measuresCard).toContainText('No measures yet.');

  await addWeight(page, words, '82.2');
  await addWeight(page, words, '82.3');
  await addMeasures(page, words, { neck: '38.5', waist: '86' });

  // 82.25, rounded away from zero.
  await expect(weightCard).toContainText('This week');
  await expect(weightCard).toContainText('82.3 kg');
  await expect(weightCard).toContainText('from 2 entries');
  await expect(measuresCard.getByRole('definition').filter({ hasText: '38.5 cm' })).toBeVisible();
  await expect(measuresCard.getByRole('definition').filter({ hasText: '86 cm' })).toBeVisible();

  // A mistyped entry goes, and the average with it.
  await weightCard.getByRole('button', { name: /^Delete 82\.3 kg/ }).click();
  await page.getByRole('alertdialog').getByRole('button', { name: 'Delete' }).click();
  await expect(weightCard).toContainText('from 1 entry');
  await expect(weightCard).toContainText('82.2 kg');
});

test('works in Polish, with decimal commas, in the dark theme', async ({ page, user }) => {
  const words: Words = {
    page: 'Pomiary',
    addWeight: 'Dodaj wagę',
    weight: 'Waga (kg)',
    addMeasures: 'Dodaj pomiary',
    neck: 'Szyja (cm)',
    waist: 'Talia (cm)',
    save: 'Zapisz',
  };
  await page.emulateMedia({ colorScheme: 'dark' });
  await logIn(page, user);
  await page.goto('/settings');
  await page.getByRole('radio', { name: 'Polski' }).check();
  await expect(page.getByRole('heading', { name: 'Ustawienia' })).toBeVisible();
  // `openFromSidebar` finds the menu button by its English name: the address opens the page here.
  await page.goto('/measures');
  await expect(page.getByRole('heading', { name: words.page, level: 1 })).toBeVisible();
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');

  await addWeight(page, words, '82,4');
  await addWeight(page, words, '81,85');
  await addMeasures(page, words, { neck: '38,5', waist: '86,5' });

  const weightCard = page.getByRole('region', { name: 'Waga' });
  await expect(weightCard).toContainText('Ten tydzień');
  // 82.125
  await expect(weightCard).toContainText('82,1 kg');
  await expect(weightCard).toContainText('z 2 wpisów');
  await expect(weightCard.getByRole('listitem').filter({ hasText: '81,85 kg' })).toBeVisible();
  const measuresCard = page.getByRole('region', { name: words.page });
  await expect(measuresCard.getByRole('definition').filter({ hasText: '38,5 cm' })).toBeVisible();
  await expect(measuresCard.getByRole('definition').filter({ hasText: '86,5 cm' })).toBeVisible();
});
