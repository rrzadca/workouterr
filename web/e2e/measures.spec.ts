import type { Page } from '@playwright/test';
import {
  boxRow,
  chartBox,
  drawnColours,
  drawnLabels,
  expectBoxInsideCard,
  expectNoSidewaysScroll,
  phone,
  resizeTo,
  hoverChart,
  hoverFirstBox,
  leaveChart,
  tapChart,
} from './charts';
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
async function addThroughApi(
  page: Page,
  kind: 'weights' | 'measures' | 'ftp',
  entries: Record<string, string | number>[],
) {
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
  const weightTile = tile(page, 'Latest', /^Weight/);
  await expect(weightTile).toHaveAccessibleName(/^Weight 82\.3 kg This week$/);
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
  await expect(weightTile).toHaveAccessibleName(/^Weight 82\.2 kg This week$/);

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
    // Task 79, AC-9: with a mouse.
    await hoverChart(page, 'first');
    await expect(boxRow(page, 'Waist')).toContainText(/88 cm\s*0\.0%/);
    await expectBoxInsideCard(page, card);
    await hoverFirstBox(page);
    await expect(boxRow(page, 'Waist')).toContainText(/88 cm\s*0\.0%/);
    await hoverChart(page, 'last');
    await expect(boxRow(page, 'Waist')).toContainText(/86 cm\s*-2\.3%/);
    await expectBoxInsideCard(page, card);
    await leaveChart(page);
    await expect(chartBox(page)).toHaveCount(0);
    // With a finger.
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
  // Task 82, AC-8: the chart opens on 3 months.
  await page.getByRole('radio', { name: '1 year' }).check();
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
  await addThroughApi(page, 'ftp', [{ date: daysAgo(0), watts: 365 }]);
  await page.goto('/settings');
  await page.getByRole('radio', { name: 'Polski' }).check();
  await expect(page.getByRole('heading', { name: 'Ustawienia' })).toBeVisible();
  await page.goto('/measures');
  const card = page.getByRole('region', { name: 'Ostatnie wyniki' });

  for (const viewport of [page.viewportSize()!, phone]) {
    await resizeTo(page, viewport, 'FTP');
    const cut = await card
      .getByRole('button')
      .evaluateAll((buttons) =>
        buttons.filter((button) => button.scrollWidth > button.clientWidth).map((button) => button.textContent),
      );
    expect(cut).toEqual([]);
    // Task 76, AC-10, and task 78, AC-19: six equal tiles, in one row in landscape and three a row in portrait; on a
    // phone the weight's row, then the measures two by two, then the FTP's row.
    const tiles = await card
      .locator('button[data-tile]')
      .evaluateAll((tiles) => tiles.map((tile) => tile.getBoundingClientRect().toJSON() as DOMRect));
    expect(tiles).toHaveLength(6);
    const rows: DOMRect[][] = [];
    for (const tile of tiles) {
      const row = rows.find(([first]) => Math.abs(first.top - tile.top) < 1);
      if (row) {
        row.push(tile);
      } else {
        rows.push([tile]);
      }
    }
    const isPortrait = viewport.height > viewport.width;
    expect(rows.map((row) => row.length)).toEqual(viewport === phone ? [1, 2, 2, 1] : isPortrait ? [3, 3] : [6]);
    const [cardLeft, cardRight] = [tiles[0].left, Math.max(...tiles.map(({ right }) => right))];
    for (const row of rows) {
      const widths = row.map(({ width }) => width);
      expect(Math.max(...widths) - Math.min(...widths)).toBeLessThan(1);
      expect(row[0].left).toBeCloseTo(cardLeft, 0);
      expect(row.at(-1)!.right).toBeCloseTo(cardRight, 0);
    }
    for (const text of ['102,5 kg', '103,5 cm', '365 W', '3,56 W/kg', 'Dodaj wagę', 'Dodaj pomiary', 'Dodaj FTP']) {
      const lines = await card.getByText(text, { exact: true }).evaluate((element) => {
        const range = document.createRange();
        range.selectNodeContents(element);
        return new Set([...range.getClientRects()].map(({ top }) => Math.round(top))).size;
      });
      expect(lines, text).toBe(1);
    }
    const cardEdges = (await card.boundingBox())!;
    for (const name of ['Dodaj pomiary', 'Dodaj FTP']) {
      const button = (await card.getByRole('button', { name }).boundingBox())!;
      expect(button.x + button.width).toBeLessThan(cardEdges.x + cardEdges.width);
    }
    await expectNoSidewaysScroll(page, 'Ostatnie wyniki');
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
  await page.route(/echarts|lines-chart/, async (route) => {
    held++;
    await released;
    await route.continue();
  });

  await page.goto('/measures');
  const card = page.getByRole('region', { name: 'Changes over time' });
  // The legend doesn't need the drawing.
  await expect(card.getByRole('listitem').filter({ hasText: 'Weight' })).toBeVisible();
  await expect.poll(() => held).toBeGreaterThan(0);
  await expect(page.locator('app-lines-chart')).toHaveCount(0);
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
  const weightTile = tile(page, latest, /^Waga/);
  await expect(weightTile).toHaveAccessibleName(/^Waga 82,1 kg Ten tydzień$/);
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
  await expect(weightTile).toHaveAccessibleName(/^Waga 81,9 kg Ten tydzień$/);
});

// Task 78, AC-20, and task 83, AC-19: a result is added with its weight, seen on the tile and the chart, its weighing in
// the list of weights, and deleted, through the weighing too, on the iPad and on a phone.
// Task 82, AC-7: every result is on the chart at first. Task 85, AC-9: its axis is in W/kg, the box has both values.
for (const words of [
  {
    title: 'in English and the light theme',
    colorScheme: 'light',
    language: 'English',
    settings: 'Settings',
    add: 'Add FTP',
    save: 'Save',
    date: 'Date',
    weight: 'Weight (kg)',
    olderWeight: '84.5',
    weights: 'Last added weights',
    close: 'Close',
    warning: /^80 kg, .+\. The FTP result of that day will be deleted too: 265 W\.$/,
    latest: 'Latest',
    list: 'Last added FTP results',
    delete: 'Delete',
    year: '1 year',
    perKilogram: '3.31 W/kg',
    olderPerKilogram: '2.84 W/kg',
    axisLabels: ['2.8 W/kg', '2.9 W/kg', '3.0 W/kg', '3.1 W/kg', '3.2 W/kg', '3.3 W/kg', '3.4 W/kg'],
    colour: 'rgb(148, 77, 211)',
  },
  {
    title: 'in Polish and the dark theme',
    colorScheme: 'dark',
    language: 'Polski',
    settings: 'Ustawienia',
    add: 'Dodaj FTP',
    save: 'Zapisz',
    date: 'Data',
    weight: 'Waga (kg)',
    olderWeight: '84,5',
    weights: 'Ostatnio dodane wagi',
    close: 'Zamknij',
    warning: /^80 kg, .+\. Wynik FTP z tego dnia też zostanie usunięty: 265 W\.$/,
    latest: 'Ostatnie wyniki',
    list: 'Ostatnio dodane wyniki FTP',
    delete: 'Usuń',
    year: '1 rok',
    perKilogram: '3,31 W/kg',
    olderPerKilogram: '2,84 W/kg',
    axisLabels: ['2,8 W/kg', '2,9 W/kg', '3,0 W/kg', '3,1 W/kg', '3,2 W/kg', '3,3 W/kg', '3,4 W/kg'],
    colour: 'rgb(185, 116, 253)',
  },
] as const) {
  test(`an FTP result is added, charted and deleted, ${words.title}`, async ({ page, user }) => {
    await page.emulateMedia({ colorScheme: words.colorScheme });
    await logIn(page, user);
    await page.goto('/settings');
    await page.getByRole('radio', { name: words.language }).check();
    await expect(page.getByRole('heading', { name: words.settings })).toBeVisible();
    await page.goto('/measures');
    await expect(page.locator('html')).toHaveAttribute('data-theme', words.colorScheme);
    const ftpTile = tile(page, words.latest, /^FTP/);
    const card = page.getByRole('region', { name: 'FTP', exact: true });
    const weightTile = page.locator('button[data-tile="weight"]');
    const confirmation = page.getByRole('alertdialog');
    const addFtp = page.getByRole('button', { name: words.add });

    for (const viewport of [page.viewportSize()!, phone]) {
      await page.setViewportSize(viewport);
      await expect(addFtp).toBeVisible();
      await expect(ftpTile).toHaveCount(0);
      await expect(card).toHaveCount(0);

      // The older one is before the last year, so 1 year doesn't have it. Its weighing stays when it is deleted, so on the
      // phone its weight is there already.
      for (const { watts, date, weight, isFilledIn } of [
        { watts: '240', date: daysAgo(400), weight: words.olderWeight, isFilledIn: viewport === phone },
        { watts: '265', date: daysAgo(0), weight: '80', isFilledIn: false },
      ]) {
        await addFtp.click();
        const dialog = page.getByRole('dialog');
        await dialog.getByLabel('FTP (W)').fill(watts);
        await dialog.getByLabel(words.date).fill(date);
        await expect(dialog.getByLabel(words.weight)).toHaveValue(isFilledIn ? weight : '');
        if (!isFilledIn) {
          await dialog.getByLabel(words.weight).fill(weight);
        }
        await dialog.getByRole('button', { name: words.save }).click();
        await expect(dialog).toBeHidden();
      }
      await expect(ftpTile).toContainText(/265 W\s*3[.,]31 W\/kg/);
      await expect(card.locator('tbody tr')).toHaveCount(2);
      await expect.poll(() => drawnColours(page, 'FTP')).toContain(words.colour);
      await resizeTo(page, viewport, 'FTP');
      // Each once: the other labels are the dates'.
      await expect
        .poll(async () => (await drawnLabels(page, 'FTP')).filter((label) => label.includes('W')).sort())
        .toEqual(words.axisLabels);
      await tapChart(page, 'first', 'FTP');
      await expect(boxRow(page, 'FTP', 'FTP')).toContainText(`240 W · ${words.olderPerKilogram}`);
      await expectBoxInsideCard(page, 'FTP');

      await card.getByRole('radio', { name: words.year }).check();
      await expect(card.locator('tbody tr')).toHaveCount(1);
      await tapChart(page, 'last', 'FTP');
      await expect(boxRow(page, 'FTP', 'FTP')).toContainText(`265 W · ${words.perKilogram}`);
      await expect(chartBox(page, 'FTP')).not.toContainText('%');
      await expectBoxInsideCard(page, 'FTP');
      await expectNoSidewaysScroll(page, 'FTP');

      // One weighing a date, on the phone too: the filled-in weight added no second one.
      await weightTile.click();
      const weights = page.getByRole('dialog', { name: words.weights });
      await expect(weights.getByRole('listitem')).toHaveText([/80 kg/, new RegExp(`${words.olderWeight} kg`)]);
      await weights.getByRole('button', { name: new RegExp(`^${words.delete} 80 kg`) }).click();
      await expect(confirmation.getByText(words.warning)).toBeVisible();
      await confirmation.getByRole('button', { name: words.delete }).click();
      await expect(confirmation).toBeHidden();
      await expect(weights.getByRole('listitem')).toHaveCount(1);
      await weights.getByRole('button', { name: words.close }).click();
      await expect(ftpTile).toContainText('240 W');
      await expect(ftpTile).toContainText(words.olderPerKilogram);

      await ftpTile.click();
      const list = page.getByRole('dialog', { name: words.list });
      await expect(list.getByRole('listitem')).toHaveCount(1);
      await list.getByRole('button', { name: new RegExp(`^${words.delete} 240 W`) }).click();
      await confirmation.getByRole('button', { name: words.delete }).click();
      await expect(confirmation).toBeHidden();
      await expect(list).toBeHidden();
      await expect(addFtp).toBeFocused();
      await expect(weightTile).toContainText(words.olderWeight);
    }
  });
}
