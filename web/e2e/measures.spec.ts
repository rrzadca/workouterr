import type { Page } from '@playwright/test';
import { expect, logIn, openFromSidebar, test } from './fixtures';

// Plan task 71's "done when": a new user opens Measures from the sidebar, adds two weights and a set of measures, and
// sees the average of the two and the measures. Once in English and the light theme, once in Polish and the dark one.
// Plan task 72's: with entries from a week earlier too, the chart shows the lines, and a tap the real values.

// The screen's words in each language.
interface Words {
  addWeight: string;
  weight: string;
  addMeasures: string;
  waist: string;
  chest: string;
  save: string;
  page: string;
  date: string;
}

const phone = { width: 390, height: 844 };

// This device's date, some days ago, as a date input takes it.
function daysAgo(days: number) {
  const date = new Date();
  date.setDate(date.getDate() - days);
  const twoDigits = (value: number) => String(value).padStart(2, '0');
  return `${date.getFullYear()}-${twoDigits(date.getMonth() + 1)}-${twoDigits(date.getDate())}`;
}

// The chart's row of one line: its value and its change.
function chartRow(page: Page, card: string, line: string) {
  return page.getByRole('region', { name: card }).getByRole('listitem').filter({ hasText: line });
}

// Taps the drawing at its left or right end, where the first and the last date are.
async function tapChart(page: Page, end: 'first' | 'last') {
  const drawing = page.locator('app-changes-chart');
  await drawing.scrollIntoViewIfNeeded();
  const { width, height } = (await drawing.boundingBox())!;
  await drawing.click({ position: { x: end === 'first' ? 45 : width - 20, y: height / 3 } });
}

// The colours of the drawn lines and markers.
function drawnColours(page: Page) {
  return page
    .locator('app-changes-chart svg path')
    .evaluateAll((paths) => paths.map((path) => getComputedStyle(path).stroke));
}

async function addWeight(page: Page, words: Words, weight: string, date = daysAgo(0)) {
  await page.getByRole('button', { name: words.addWeight }).click();
  const dialog = page.getByRole('dialog');
  await dialog.getByLabel(words.weight).fill(weight);
  await dialog.getByLabel(words.date).fill(date);
  await dialog.getByRole('button', { name: words.save }).click();
  await expect(dialog).toBeHidden();
}

async function addMeasures(
  page: Page,
  words: Words,
  { chest, waist }: { chest: string; waist: string },
  date = daysAgo(0),
) {
  await page.getByRole('button', { name: words.addMeasures }).click();
  const dialog = page.getByRole('dialog');
  await dialog.getByLabel(words.chest).fill(chest);
  await dialog.getByLabel(words.waist).fill(waist);
  await dialog.getByLabel(words.date).fill(date);
  await dialog.getByRole('button', { name: words.save }).click();
  await expect(dialog).toBeHidden();
}

test("shows the week's average and the last measures, in English and the light theme", async ({ page, user }) => {
  const words: Words = {
    page: 'Measures',
    addWeight: 'Add weight',
    weight: 'Weight (kg)',
    addMeasures: 'Add measures',
    chest: 'Chest (cm)',
    waist: 'Waist (cm)',
    save: 'Save',
    date: 'Date',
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
  await addMeasures(page, words, { chest: '103.5', waist: '86' });

  // 82.25, rounded away from zero.
  await expect(weightCard).toContainText('This week');
  await expect(weightCard).toContainText('82.3 kg');
  await expect(weightCard).toContainText('from 2 entries');
  await expect(measuresCard.getByRole('definition').filter({ hasText: '103.5 cm' })).toBeVisible();
  await expect(measuresCard.getByRole('definition').filter({ hasText: '86 cm' })).toBeVisible();

  // A mistyped entry goes, and the average with it.
  await weightCard.getByRole('button', { name: /^Delete 82\.3 kg/ }).click();
  await page.getByRole('alertdialog').getByRole('button', { name: 'Delete' }).click();
  await expect(weightCard).toContainText('from 1 entry');
  await expect(weightCard).toContainText('82.2 kg');

  // Task 72, AC-26
  const card = 'Changes over time';
  await addWeight(page, words, '83', daysAgo(7));
  await addMeasures(page, words, { chest: '103.5', waist: '88' }, daysAgo(7));
  // (82.2 - 83) / 83 and (86 - 88) / 88.
  await expect(chartRow(page, card, 'Weight')).toContainText(/This week\s*82\.2 kg\s*-1\.0%/);
  await expect(chartRow(page, card, 'Waist')).toContainText(/86 cm\s*-2\.3%/);
  await expect(chartRow(page, card, 'Chest')).toContainText(/103\.5 cm\s*0\.0%/);
  await expect(chartRow(page, card, 'Arm')).toContainText('–');
  await expect.poll(() => drawnColours(page)).toContain('rgb(184, 50, 95)');
  expect(await drawnColours(page)).toContain('rgb(94, 165, 41)');

  for (const viewport of [page.viewportSize()!, phone]) {
    await page.setViewportSize(viewport);
    // The drawing follows the new size.
    await expect
      .poll(async () => {
        const drawing = page.locator('app-changes-chart');
        const [place, drawn] = [await drawing.boundingBox(), await drawing.locator('svg').boundingBox()];
        return Math.abs(place!.width - drawn!.width);
      })
      .toBeLessThan(1);
    await tapChart(page, 'first');
    await expect(chartRow(page, card, 'Waist')).toContainText(/88 cm\s*0\.0%/);
    await tapChart(page, 'last');
    await expect(chartRow(page, card, 'Waist')).toContainText(/86 cm\s*-2\.3%/);
    await expect(chartRow(page, card, 'Weight')).toContainText('82.2 kg');
  }

  await page.getByRole('radio', { name: 'All' }).check();
  await expect(chartRow(page, card, 'Weight')).toContainText('82.2 kg');
});

// Task 72, AC-24: ECharts is a file of its own, held back here until the page has been measured without it.
// The route finds it by name: `namedChunks` (angular.json) names it on CI, where Angular doesn't prebundle packages.
test("the page doesn't jump when the drawing arrives", async ({ page, user }) => {
  await logIn(page, user);
  await page.evaluate(
    (entries) =>
      Promise.all(
        entries.map(([date, weightKg]) =>
          fetch('/api/body/weights', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ date, weightKg }),
          }),
        ),
      ),
    [
      [daysAgo(7), 83],
      [daysAgo(0), 82],
    ] as const,
  );
  let release = () => undefined as void;
  const released = new Promise<void>((resolve) => (release = resolve));
  let held = 0;
  await page.route(/echarts|changes-chart/, async (route) => {
    held++;
    await released;
    await route.continue();
  });

  await page.goto('/measures');
  const card = page.getByRole('region', { name: 'Changes over time' });
  // The rows don't need the drawing.
  await expect(chartRow(page, 'Changes over time', 'Weight')).toContainText('82.0 kg');
  await expect.poll(() => held).toBeGreaterThan(0);
  await expect(page.locator('app-changes-chart')).toHaveCount(0);
  const before = await card.boundingBox();

  release();
  await expect(page.locator('app-changes-chart svg')).toBeVisible();
  expect(await card.boundingBox()).toEqual(before);
});

test('works in Polish, with decimal commas, in the dark theme', async ({ page, user }) => {
  const words: Words = {
    page: 'Pomiary',
    addWeight: 'Dodaj wagę',
    weight: 'Waga (kg)',
    addMeasures: 'Dodaj pomiary',
    chest: 'Klatka piersiowa (cm)',
    waist: 'Talia (cm)',
    save: 'Zapisz',
    date: 'Data',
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
  await addMeasures(page, words, { chest: '103,5', waist: '86,5' });

  const weightCard = page.getByRole('region', { name: 'Waga' });
  await expect(weightCard).toContainText('Ten tydzień');
  // 82.125
  await expect(weightCard).toContainText('82,1 kg');
  await expect(weightCard).toContainText('z 2 wpisów');
  await expect(weightCard.getByRole('listitem').filter({ hasText: '81,85 kg' })).toBeVisible();
  const measuresCard = page.getByRole('region', { name: words.page });
  await expect(measuresCard.getByRole('definition').filter({ hasText: '103,5 cm' })).toBeVisible();
  await expect(measuresCard.getByRole('definition').filter({ hasText: '86,5 cm' })).toBeVisible();

  // Task 72, AC-26
  const card = 'Zmiany w czasie';
  await addWeight(page, words, '83', daysAgo(7));
  await addMeasures(page, words, { chest: '103,5', waist: '88' }, daysAgo(7));
  // (82.1 - 83) / 83 and (86.5 - 88) / 88.
  await expect(chartRow(page, card, 'Waga')).toContainText(/Ten tydzień\s*82,1 kg\s*-1,1%/);
  await expect(chartRow(page, card, 'Talia')).toContainText(/86,5 cm\s*-1,7%/);
  await expect.poll(() => drawnColours(page)).toContain('rgb(210, 77, 117)');
  await tapChart(page, 'first');
  await expect(chartRow(page, card, 'Talia')).toContainText(/88 cm\s*0,0%/);
});
