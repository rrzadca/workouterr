import type { Page } from '@playwright/test';
import { expect, logIn, openFromSidebar, test } from './fixtures';

// Plan task 71's "done when": a new user opens Measures from the sidebar, adds two weights and a set of measures, and
// sees the average of the two and the measures. Once in English and the light theme, once in Polish and the dark one.
// Plan task 72's: with entries from a week earlier too, the chart shows the lines, and a tap the real values.
// Plan task 73's: one card holds the average and the last measures, its tiles open the entries, where a mistyped one is
// deleted, and a tap on the chart opens a box inside it.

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
  close: string;
  delete: string;
}

const phone = { width: 390, height: 844 };

// This device's date, some days ago, as a date input takes it.
function daysAgo(days: number) {
  const date = new Date();
  date.setDate(date.getDate() - days);
  const twoDigits = (value: number) => String(value).padStart(2, '0');
  return `${date.getFullYear()}-${twoDigits(date.getMonth() + 1)}-${twoDigits(date.getDate())}`;
}

// A tile of the card, which opens the entries of its kind: its name is what it says.
function tile(page: Page, card: string, name: string | RegExp) {
  return page.getByRole('region', { name: card }).getByRole('button', { name });
}

// The box at the tapped date, hidden from screen readers and so from roles, and its row of one line.
function chartBox(page: Page) {
  return page.getByTestId('changes-box');
}
function boxRow(page: Page, line: string) {
  return chartBox(page).locator('[data-row]').filter({ hasText: line });
}

async function expectBoxInsideCard(page: Page, card: string) {
  const edges = await page.getByRole('region', { name: card }).boundingBox();
  const box = await chartBox(page).boundingBox();
  expect(box!.x).toBeGreaterThanOrEqual(edges!.x);
  expect(box!.x + box!.width).toBeLessThanOrEqual(edges!.x + edges!.width);
  expect(box!.y).toBeGreaterThanOrEqual(edges!.y);
  expect(box!.y + box!.height).toBeLessThanOrEqual(edges!.y + edges!.height);
  // Nor over the legend, under the drawing.
  const drawing = await page.locator('app-changes-chart').boundingBox();
  expect(box!.y + box!.height).toBeLessThanOrEqual(drawing!.y + drawing!.height);
}

// The drawing follows the size of the page.
async function resizeTo(page: Page, viewport: { width: number; height: number }) {
  await page.setViewportSize(viewport);
  await expect
    .poll(async () => {
      const drawing = page.locator('app-changes-chart');
      const [place, drawn] = [await drawing.boundingBox(), await drawing.locator('svg').first().boundingBox()];
      return Math.abs(place!.width - drawn!.width);
    })
    .toBeLessThan(1);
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
    .locator('app-changes-chart [data-testid="drawn-lines"] svg path')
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

// Entries made with the page's login, for a test that isn't about adding them.
async function addThroughApi(page: Page, kind: 'weights' | 'measures', entries: Record<string, string | number>[]) {
  for (const data of entries) {
    const response = await page.request.post(`/api/body/${kind}`, {
      data,
      // The API's CSRF guard wants the app's own Origin, which a browser sends by itself.
      headers: { Origin: new URL(page.url()).origin },
    });
    expect(response.ok()).toBe(true);
  }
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
    close: 'Close',
    delete: 'Delete',
  };
  await page.emulateMedia({ colorScheme: 'light' });
  await logIn(page, user);
  await openFromSidebar(page, words.page);
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'light');
  const latest = page.getByRole('region', { name: 'Latest' });
  await expect(latest).toContainText('No weight yet.');
  await expect(latest).toContainText('No measures yet.');

  await addWeight(page, words, '82.2');
  await addWeight(page, words, '82.3');
  await addMeasures(page, words, { chest: '103.5', waist: '86' });

  // 82.25, rounded away from zero.
  const weightTile = tile(page, 'Latest', /^This week/);
  await expect(weightTile).toHaveAccessibleName(/82\.3 kg from 2 entries/);
  await expect(tile(page, 'Latest', /^Chest 103\.5 cm/)).toBeVisible();
  await expect(tile(page, 'Latest', /^Waist 86 cm/)).toBeVisible();
  // Never taken: a dash, and nothing to tap.
  await expect(latest.getByRole('listitem').filter({ hasText: 'Arm' })).toContainText('–');
  await expect(tile(page, 'Latest', /^Arm/)).toHaveCount(0);

  // A mistyped entry goes, and the average with it; the list stays.
  await weightTile.click();
  const weights = page.getByRole('dialog', { name: 'Last added weights' });
  await expect(weights.getByRole('listitem')).toHaveCount(2);
  await weights.getByRole('button', { name: /^Delete 82\.3 kg/ }).click();
  await page.getByRole('alertdialog').getByRole('button', { name: words.delete }).click();
  await expect(weights.getByRole('listitem')).toHaveCount(1);
  await expect(weights).toContainText('82.2 kg');
  await weights.getByRole('button', { name: words.close }).click();
  await expect(weightTile).toHaveAccessibleName(/82\.2 kg from 1 entry/);

  await tile(page, 'Latest', /^Waist/).click();
  const measures = page.getByRole('dialog', { name: 'Last added measures' });
  await expect(measures.getByRole('listitem')).toContainText(/Chest 103\.5 cm,\s*Waist 86 cm/);
  await measures.getByRole('button', { name: words.close }).click();
  await expect(measures).toBeHidden();

  // Task 72, AC-26
  const card = 'Changes over time';
  await addWeight(page, words, '83', daysAgo(7));
  await addMeasures(page, words, { chest: '103.5', waist: '88' }, daysAgo(7));
  await expect(page.getByRole('region', { name: card }).getByRole('listitem')).toHaveText([
    'Weight',
    'Chest',
    'Arm',
    'Waist',
    'Leg',
  ]);
  await expect.poll(() => drawnColours(page)).toContain('rgb(184, 50, 95)');
  expect(await drawnColours(page)).toContain('rgb(94, 165, 41)');
  await expect(chartBox(page)).toHaveCount(0);

  for (const viewport of [page.viewportSize()!, phone]) {
    await resizeTo(page, viewport);
    await tapChart(page, 'first');
    await expect(boxRow(page, 'Waist')).toContainText(/88 cm\s*0\.0%/);
    await expectBoxInsideCard(page, card);
    // (82.2 - 83) / 83 and (86 - 88) / 88.
    await tapChart(page, 'last');
    await expect(boxRow(page, 'Weight')).toContainText(/This week\s*82\.2 kg\s*-1\.0%/);
    await expect(boxRow(page, 'Waist')).toContainText(/86 cm\s*-2\.3%/);
    await expect(boxRow(page, 'Chest')).toContainText(/103\.5 cm\s*0\.0%/);
    await expect(boxRow(page, 'Arm')).toHaveCount(0);
    await expectBoxInsideCard(page, card);
    // The marked date again.
    await tapChart(page, 'last');
    await expect(chartBox(page)).toHaveCount(0);
  }

  await tapChart(page, 'last');
  await page.getByRole('radio', { name: 'All' }).check();
  await expect(chartBox(page)).toHaveCount(0);
});

// Task 73, AC-6 and AC-12
test('the lists open by keyboard, and the focus never leaves for the page behind', async ({ page, user }) => {
  await logIn(page, user);
  await addThroughApi(page, 'weights', [
    { date: daysAgo(1), weightKg: 83 },
    { date: daysAgo(0), weightKg: 82 },
  ]);
  await addThroughApi(page, 'measures', [{ date: daysAgo(0), waistCm: 86 }]);
  await page.goto('/measures');
  const weightTile = page.locator('button[data-tile="weight"]');
  const waistTile = tile(page, 'Latest', /^Waist/);
  const dialog = page.getByRole('dialog');

  await weightTile.focus();
  await page.keyboard.press('Enter');
  await expect(dialog).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(dialog).toBeHidden();
  await expect(weightTile).toBeFocused();

  // After a delete the focus stays in the list, and goes back to the tile with it, by tap too.
  await weightTile.click();
  await dialog.getByRole('button', { name: /^Delete 83 kg/ }).click();
  await page.getByRole('alertdialog').getByRole('button', { name: 'Delete' }).click();
  await expect(dialog.getByRole('listitem')).toHaveCount(1);
  await expect(dialog.locator(':focus')).toHaveCount(1);
  await dialog.getByRole('button', { name: 'Close' }).click();
  await expect(weightTile).toBeFocused();

  // The last entry: the list and its tile are gone.
  await waistTile.focus();
  await page.keyboard.press('Space');
  await dialog.getByRole('button', { name: /^Delete Waist 86 cm/ }).click();
  await page.getByRole('alertdialog').getByRole('button', { name: 'Delete' }).click();
  await expect(dialog).toBeHidden();
  await expect(page.getByRole('region', { name: 'Latest' })).toContainText('No measures yet.');
  await expect(page.getByRole('button', { name: 'Add measures' })).toBeFocused();
});

// Task 73: the longest usual values, on every size, in the language with the longer words.
test('the card holds its values and buttons without cutting or breaking them', async ({ page, user }) => {
  await logIn(page, user);
  await addThroughApi(page, 'weights', [{ date: daysAgo(0), weightKg: 102.5 }]);
  await addThroughApi(page, 'measures', [
    { date: daysAgo(0), chestCm: 103.5, armCm: 100.5, waistCm: 100.5, legCm: 100.5 },
  ]);
  await page.goto('/settings');
  await page.getByRole('radio', { name: 'Polski' }).check();
  await expect(page.getByRole('heading', { name: 'Ustawienia' })).toBeVisible();
  await page.goto('/measures');
  const card = page.getByRole('region', { name: 'Ostatnie wyniki' });

  for (const viewport of [page.viewportSize()!, phone]) {
    await resizeTo(page, viewport);
    const cut = await card
      .getByRole('button')
      .evaluateAll((buttons) =>
        buttons.filter((button) => button.scrollWidth > button.clientWidth).map((button) => button.textContent),
      );
    expect(cut).toEqual([]);
    for (const text of ['102,5 kg', '103,5 cm', 'Dodaj wagę', 'Dodaj pomiary']) {
      const lines = await card.getByText(text, { exact: true }).evaluate((element) => {
        const range = document.createRange();
        range.selectNodeContents(element);
        return new Set([...range.getClientRects()].map(({ top }) => Math.round(top))).size;
      });
      expect(lines, text).toBe(1);
    }
    const [cardEdges, lastButton] = [
      await card.boundingBox(),
      await card.getByRole('button', { name: 'Dodaj pomiary' }).boundingBox(),
    ];
    expect(lastButton!.x + lastButton!.width).toBeLessThan(cardEdges!.x + cardEdges!.width);
  }
});

// Task 73, AC-16: the box at its tallest, a row per line and a date under each name, in the longer language.
test('the box holds all five lines inside the drawing', async ({ page, user }) => {
  await logIn(page, user);
  await addThroughApi(page, 'weights', [{ date: daysAgo(0), weightKg: 102.5 }]);
  await addThroughApi(page, 'measures', [
    { date: daysAgo(14), chestCm: 103.5, armCm: 100.5, waistCm: 100.5, legCm: 100.5 },
  ]);
  await page.goto('/settings');
  await page.getByRole('radio', { name: 'Polski' }).check();
  await expect(page.getByRole('heading', { name: 'Ustawienia' })).toBeVisible();
  await page.goto('/measures');
  await expect(page.getByTestId('drawn-lines').locator('svg')).toBeVisible();

  for (const viewport of [page.viewportSize()!, phone]) {
    await resizeTo(page, viewport);
    // The weight's date, so every measure has its own, earlier one.
    await tapChart(page, 'last');
    await expect(chartBox(page).locator('[data-row]')).toHaveCount(5);
    await expect(chartBox(page).locator('[data-part="date"]')).toHaveCount(5);
    await expectBoxInsideCard(page, 'Zmiany w czasie');
    await tapChart(page, 'last');
    await expect(chartBox(page)).toHaveCount(0);
  }
});

// Task 72, AC-24: ECharts is a file of its own, held back here until the page has been measured without it.
// The route finds it by name: `namedChunks` (angular.json) names it on CI, where Angular doesn't prebundle packages.
test("the page doesn't jump when the drawing arrives", async ({ page, user }) => {
  await logIn(page, user);
  await addThroughApi(page, 'weights', [
    { date: daysAgo(7), weightKg: 83 },
    { date: daysAgo(0), weightKg: 82 },
  ]);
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
  // The legend doesn't need the drawing.
  await expect(card.getByRole('listitem').filter({ hasText: 'Weight' })).toBeVisible();
  await expect.poll(() => held).toBeGreaterThan(0);
  await expect(page.locator('app-changes-chart')).toHaveCount(0);
  const before = await card.boundingBox();

  release();
  await expect(page.getByTestId('drawn-lines').locator('svg')).toBeVisible();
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
    close: 'Zamknij',
    delete: 'Usuń',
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

  const latest = 'Ostatnie wyniki';
  // 82.125
  const weightTile = tile(page, latest, /^Ten tydzień/);
  await expect(weightTile).toHaveAccessibleName(/82,1 kg z 2 wpisów/);
  await expect(tile(page, latest, /^Klatka piersiowa 103,5 cm/)).toBeVisible();
  await expect(tile(page, latest, /^Talia 86,5 cm/)).toBeVisible();

  // Task 72, AC-26
  const card = 'Zmiany w czasie';
  await addWeight(page, words, '83', daysAgo(7));
  await addMeasures(page, words, { chest: '103,5', waist: '88' }, daysAgo(7));
  await expect.poll(() => drawnColours(page)).toContain('rgb(210, 77, 117)');

  for (const viewport of [page.viewportSize()!, phone]) {
    await resizeTo(page, viewport);
    await tapChart(page, 'first');
    await expect(boxRow(page, 'Talia')).toContainText(/88 cm\s*0,0%/);
    await expectBoxInsideCard(page, card);
    // (82.1 - 83) / 83 and (86.5 - 88) / 88.
    await tapChart(page, 'last');
    await expect(boxRow(page, 'Waga')).toContainText(/Ten tydzień\s*82,1 kg\s*-1,1%/);
    await expect(boxRow(page, 'Talia')).toContainText(/86,5 cm\s*-1,7%/);
    await expectBoxInsideCard(page, card);
  }

  // On the phone still: both lists, and a mistyped entry deleted.
  await tile(page, latest, /^Klatka piersiowa/).click();
  const measures = page.getByRole('dialog', { name: 'Ostatnio dodane pomiary' });
  await expect(measures.getByRole('listitem')).toHaveCount(2);
  await measures.getByRole('button', { name: words.close }).click();
  await weightTile.click();
  const weights = page.getByRole('dialog', { name: 'Ostatnio dodane wagi' });
  await weights.getByRole('button', { name: /^Usuń 82,4 kg/ }).click();
  await page.getByRole('alertdialog').getByRole('button', { name: words.delete }).click();
  await expect(weights.getByRole('listitem')).toHaveCount(2);
  await weights.getByRole('button', { name: words.close }).click();
  // 81.85, rounded away from zero.
  await expect(weightTile).toHaveAccessibleName(/81,9 kg z 1 wpisu/);
});
