import type { Page } from '@playwright/test';
import {
  boxRow,
  chartBox,
  drawnColours,
  drawnLabels,
  drawnTrend,
  expectBoxInsideCard,
  expectHeaderInsideCard,
  expectLineColours,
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
// Plan task 73's: one card holds the average, its tile opens the entries, where a mistyped one is deleted, and a tap on
// the chart opens a box inside it. Plan task 88's: the measures are on the chart alone, and the card has
// the BMI once Settings has a height. Plan task 107's: the weight and the measures have a chart each. Plan task 104's: a mistyped measure is corrected by adding the right one on its date.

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
  { chest, waist }: { chest?: string; waist: string },
  date = daysAgo(0),
) {
  await page.getByRole('button', { name: words.addMeasures }).click();
  const dialog = page.getByRole('dialog');
  if (chest !== undefined) {
    await dialog.getByLabel(words.chest).fill(chest);
  }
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

async function saveHeight(page: Page, heightCm: number) {
  const response = await page.request.patch('/api/settings/body-details', {
    data: { heightCm },
    headers: { Origin: new URL(page.url()).origin },
  });
  expect(response.ok()).toBe(true);
}

test("shows the week's average and the measures over time, in English and the light theme", async ({ page, user }) => {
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
  // Task 107, AC-14: the first entry of a kind gives its chart a point and a switch.
  const weightCard = 'Weight over time';
  const card = 'Measures over time';
  const weightChart = page.getByRole('region', { name: weightCard });
  const measuresChart = page.getByRole('region', { name: card });
  await expect(weightChart).toContainText('Add a weight, and this chart will show how it changes.');
  await expect(weightChart.getByRole('radio')).toHaveCount(0);
  await addWeight(page, words, '82.2');
  await expect(weightChart.locator('tbody tr')).toHaveText([/This week\s*82\.2 kg/]);
  await expect(weightChart.getByRole('radio')).toHaveCount(3);
  await expect(measuresChart).toContainText('Add measures, and this chart will show how they change.');
  await expect(measuresChart.getByRole('radio')).toHaveCount(0);
  await addWeight(page, words, '82.3');
  await addMeasures(page, words, { chest: '103.5', waist: '68' });
  await expect(measuresChart.getByRole('radio')).toHaveCount(3);

  // 82.25, rounded away from zero.
  const weightTile = tile(page, 'Latest', /^Weight/);
  await expect(weightTile).toHaveAccessibleName(/^Weight 82\.3 kg This week$/);
  await expect(latest.getByRole('listitem')).toHaveText([/^\s*Weight/, /^\s*BMI/]);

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

  // Task 104, AC-4: the right value on the same date replaces the mistyped one, and the chest stays.
  const points = measuresChart.locator('tbody tr');
  await expect(points.filter({ hasText: 'Waist' })).toContainText('68 cm');
  await addMeasures(page, words, { waist: '86' });
  await expect(points.filter({ hasText: 'Waist' })).toContainText('86 cm');
  await expect(points.filter({ hasText: 'Waist' })).toHaveCount(1);
  await expect(points.filter({ hasText: 'Chest' })).toHaveCount(1);
  await expect(points.filter({ hasText: 'Chest' })).toContainText('103.5 cm');

  // Task 72, AC-26
  await addWeight(page, words, '83', daysAgo(7));
  await addMeasures(page, words, { chest: '103.5', waist: '88' }, daysAgo(7));
  await expect(weightChart.getByRole('listitem')).toHaveText(['Weight']);
  await expect(measuresChart.getByRole('listitem')).toHaveText(['Chest', 'Arm', 'Waist', 'Leg']);
  await expect.poll(() => drawnColours(page, weightCard)).toContain('rgb(184, 50, 95)');
  await expect.poll(() => drawnColours(page, card)).toContain('rgb(240, 100, 16)');
  await expect(chartBox(page)).toHaveCount(0);

  for (const viewport of [page.viewportSize()!, phone]) {
    await resizeTo(page, viewport, card);
    // Task 79, AC-9: with a mouse.
    await hoverChart(page, 'first', card);
    await expect(boxRow(page, 'Waist', card)).toContainText(/88 cm\s*0\.0%/);
    await expectBoxInsideCard(page, card);
    await hoverFirstBox(page, card);
    await expect(boxRow(page, 'Waist', card)).toContainText(/88 cm\s*0\.0%/);
    await hoverChart(page, 'last', card);
    await expect(boxRow(page, 'Waist', card)).toContainText(/86 cm\s*-2\.3%/);
    await expectBoxInsideCard(page, card);
    await leaveChart(page, card);
    await expect(chartBox(page)).toHaveCount(0);
    // With a finger.
    await tapChart(page, 'first', card);
    await expect(boxRow(page, 'Waist', card)).toContainText(/88 cm\s*0\.0%/);
    await expectBoxInsideCard(page, card);
    // (86 - 88) / 88.
    await tapChart(page, 'last', card);
    await expect(boxRow(page, 'Waist', card)).toContainText(/86 cm\s*-2\.3%/);
    await expect(boxRow(page, 'Chest', card)).toContainText(/103\.5 cm\s*0\.0%/);
    await expect(boxRow(page, 'Arm', card)).toHaveCount(0);
    await expectBoxInsideCard(page, card);
    // The marked date again.
    await tapChart(page, 'last', card);
    await expect(chartBox(page)).toHaveCount(0);

    // Task 107, AC-5 and AC-15: the weight's box, headed by the week, with a mouse and a finger. (82.2 - 83) / 83.
    await resizeTo(page, viewport, weightCard);
    await hoverChart(page, 'last', weightCard);
    await expect(boxRow(page, 'Weight', weightCard)).toContainText(/82\.2 kg\s*-1\.0%/);
    await expectBoxInsideCard(page, weightCard);
    await leaveChart(page, weightCard);
    await expect(chartBox(page)).toHaveCount(0);
    await tapChart(page, 'first', weightCard);
    await expect(boxRow(page, 'Weight', weightCard)).toContainText(/83\.0 kg\s*0\.0%/);
    await tapChart(page, 'last', weightCard);
    await expect(chartBox(page, weightCard)).toHaveText(/^\s*This week\s*Weight\s*82\.2 kg\s*-1\.0%\s*$/);
    await expectBoxInsideCard(page, weightCard);
    await tapChart(page, 'last', weightCard);
    await expect(chartBox(page)).toHaveCount(0);
  }

  // Another period closes the box of its own chart alone. On a screen that holds both charts: a scroll between the two taps
  // can bring the second chart under the mouse, and the tap then closes the box that hover opened (see `resizeTo`).
  await resizeTo(page, { width: phone.width, height: 2000 }, card);
  await tapChart(page, 'last', card);
  await tapChart(page, 'last', weightCard);
  await expect(chartBox(page)).toHaveCount(2);
  await weightChart.getByRole('radio', { name: '1 year' }).check();
  await expect(chartBox(page, weightCard)).toHaveCount(0);
  await expect(chartBox(page, card)).toHaveCount(1);
  await expect(measuresChart.getByRole('radio', { name: '3 months' })).toBeChecked();
});

// Task 73, AC-6 and AC-12
test('the lists open by keyboard, and the focus never leaves for the page behind', async ({ page, user }) => {
  await logIn(page, user);
  await addThroughApi(page, 'weights', [
    { date: daysAgo(1), weightKg: 83 },
    { date: daysAgo(0), weightKg: 82 },
  ]);
  await page.goto('/measures');
  const weightTile = page.locator('button[data-tile="weight"]');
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

  // The last entry: the list and the tile are gone.
  await page.keyboard.press('Space');
  await dialog.getByRole('button', { name: /^Delete 82 kg/ }).click();
  await page.getByRole('alertdialog').getByRole('button', { name: 'Delete' }).click();
  await expect(dialog).toBeHidden();
  await expect(weightTile).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Add weight' })).toBeFocused();
});

// Task 73: the longest usual values, on every size, in the language with the longer words. Task 88, AC-17: with and
// without an FTP, and with each hint in the BMI's tile.
test('the card holds its values and buttons without cutting or breaking them', async ({ page, user }) => {
  await logIn(page, user);
  await page.goto('/settings');
  await page.getByRole('radio', { name: 'Polski' }).check();
  await expect(page.getByRole('heading', { name: 'Ustawienia' })).toBeVisible();
  const card = page.getByRole('region', { name: 'Ostatnie wyniki' });
  const ipad = page.viewportSize()!;
  const buttons = ['Dodaj FTP', 'Dodaj wagę', 'Dodaj pomiary'];

  async function expectRows(rowsOnIpad: number[], rowsOnPhone: number[], texts: string[]) {
    await page.goto('/measures');
    for (const viewport of [ipad, phone]) {
      await page.setViewportSize(viewport);
      for (const text of [...texts, ...buttons]) {
        const lines = await card.getByText(text, { exact: true }).evaluate((element) => {
          const range = document.createRange();
          range.selectNodeContents(element);
          return new Set([...range.getClientRects()].map(({ top }) => Math.round(top))).size;
        });
        expect(lines, text).toBe(1);
      }
      const cut = await card
        .locator('button, [data-tile]')
        .evaluateAll((parts) =>
          parts.filter((part) => part.scrollWidth > part.clientWidth).map((part) => part.textContent),
        );
      expect(cut).toEqual([]);

      const tiles = await card
        .locator('[data-tile]')
        .evaluateAll((tiles) => tiles.map((tile) => tile.getBoundingClientRect().toJSON() as DOMRect));
      const rows: DOMRect[][] = [];
      for (const tile of tiles) {
        const row = rows.find(([first]) => Math.abs(first.top - tile.top) < 1);
        if (row) {
          row.push(tile);
        } else {
          rows.push([tile]);
        }
      }
      expect(rows.map((row) => row.length)).toEqual(viewport === phone ? rowsOnPhone : rowsOnIpad);
      // The values and the dates of a row stand in line, though the weight has a line less.
      for (const part of ['value', 'date']) {
        const tops = await card
          .locator(`[data-tile] [data-part="${part}"]`)
          .evaluateAll((parts) => parts.map((part) => Math.round(part.getBoundingClientRect().top)));
        expect(new Set(tops).size).toBeLessThanOrEqual(rows.length);
      }
      const list = (await card.getByRole('list').boundingBox())!;
      for (const row of rows) {
        const widths = row.map(({ width }) => width);
        expect(Math.max(...widths) - Math.min(...widths)).toBeLessThan(1);
        expect(row[0].left).toBeCloseTo(list.x, 0);
        expect(row.at(-1)!.right).toBeCloseTo(list.x + list.width, 0);
      }
      const cardEdges = (await card.boundingBox())!;
      for (const name of buttons) {
        const button = (await card.getByRole('button', { name }).boundingBox())!;
        expect(button.x + button.width).toBeLessThan(cardEdges.x + cardEdges.width);
      }
      await expectNoSidewaysScroll(page, 'Ostatnie wyniki');
    }
    await page.setViewportSize(ipad);
  }

  await expectRows([1], [1], ['Dodaj wzrost']);
  await saveHeight(page, 201.5);
  await expectRows([1], [1], ['Najpierw dodaj wagę']);
  await addThroughApi(page, 'weights', [{ date: daysAgo(0), weightKg: 100.5 }]);
  await expectRows([2], [2], ['100,5 kg', '24,8', 'Waga prawidłowa']);
  await addThroughApi(page, 'ftp', [{ date: daysAgo(0), watts: 365 }]);
  await expectRows([3], [1, 2], ['365 W', '3,63 W/kg', '100,5 kg', '24,8', 'Waga prawidłowa']);
  // Task 104, AC-9: on a phone the switch stands under the title, with no button between them.
  await addThroughApi(page, 'measures', [{ date: daysAgo(0), waistCm: 100.5 }]);
  await page.goto('/measures');
  await page.setViewportSize(phone);
  for (const [name, line] of [
    ['Waga w czasie', 'Waga'],
    ['Pomiary w czasie', 'Talia'],
  ]) {
    const chart = page.getByRole('region', { name });
    await expect(chart.locator('tbody tr', { hasText: line })).toHaveCount(1);
    await expect(chart.getByRole('button')).toHaveCount(0);
    const [title, period] = await Promise.all(
      [chart.getByRole('heading'), chart.getByRole('radiogroup')].map(async (part) => (await part.boundingBox())!),
    );
    expect(period.y).toBeGreaterThan(title.y + title.height);
    await expectNoSidewaysScroll(page, name);
  }
});

// Task 95, AC-5 and AC-6, and task 107, AC-15: an entry from before the last year is on All alone, and each header has
// room for three periods.
for (const words of [
  {
    title: 'in English and the light theme',
    colorScheme: 'light',
    language: 'English',
    settings: 'Settings',
    periods: ['3 months', '1 year', 'All'],
    charts: [
      { card: 'Weight over time', line: 'Weight', first: /82\.0 kg\s*0\.0%/, last: /80\.0 kg\s*-2\.4%/ },
      { card: 'Measures over time', line: 'Waist', first: /88 cm\s*0\.0%/, last: /86\.5 cm\s*-1\.7%/ },
    ],
  },
  {
    title: 'in Polish and the dark theme',
    colorScheme: 'dark',
    language: 'Polski',
    settings: 'Ustawienia',
    periods: ['3 miesiące', '1 rok', 'Wszystko'],
    charts: [
      { card: 'Waga w czasie', line: 'Waga', first: /82,0 kg\s*0,0%/, last: /80,0 kg\s*-2,4%/ },
      { card: 'Pomiary w czasie', line: 'Talia', first: /88 cm\s*0,0%/, last: /86,5 cm\s*-1,7%/ },
    ],
  },
] as const) {
  test(`the whole history is on All of each chart, ${words.title}`, async ({ page, user }) => {
    const { charts, periods } = words;
    await page.emulateMedia({ colorScheme: words.colorScheme });
    await logIn(page, user);
    await addThroughApi(page, 'weights', [
      { date: daysAgo(400), weightKg: 82 },
      { date: daysAgo(0), weightKg: 80 },
    ]);
    await addThroughApi(page, 'measures', [
      { date: daysAgo(400), waistCm: 88 },
      { date: daysAgo(0), waistCm: 86.5 },
    ]);
    await page.goto('/settings');
    await page.getByRole('radio', { name: words.language }).check();
    await expect(page.getByRole('heading', { name: words.settings })).toBeVisible();

    for (const viewport of [page.viewportSize()!, phone]) {
      await page.goto('/measures');
      await expect(page.locator('html')).toHaveAttribute('data-theme', words.colorScheme);
      for (const { card, line, first, last } of charts) {
        const region = page.getByRole('region', { name: card });
        const points = region.locator('tbody tr', { hasText: line });
        await expect(region.getByRole('radio')).toHaveCount(3);
        await expect(region.getByRole('radio', { name: periods[0] })).toBeChecked();
        await resizeTo(page, viewport, card);
        // Task 104, AC-9
        await expect(region.getByRole('button')).toHaveCount(0);
        await expectHeaderInsideCard(page, card, null);
        for (const [index, count] of [1, 1, 2].entries()) {
          const answer = index === 0 ? null : page.waitForResponse(/body\/chart/);
          await region.getByRole('radio', { name: periods[index] }).check();
          await answer;
          await expect(points).toHaveCount(count);
        }
        // The mouse is still on the switch, where scrolling can bring the chart under it.
        await resizeTo(page, viewport, card);
        await tapChart(page, 'first', card);
        await expect(boxRow(page, line, card)).toContainText(first);
        await expectBoxInsideCard(page, card);
        await tapChart(page, 'last', card);
        await expect(boxRow(page, line, card)).toContainText(last);
        await expectBoxInsideCard(page, card);
        await expectNoSidewaysScroll(page, card);
      }
    }
  });
}

// Task 73, AC-16: the box at its tallest, a row per measure and a date under each name but one, in the longer
// language.
test('the box holds all four measures inside the drawing', async ({ page, user }) => {
  await logIn(page, user);
  await addThroughApi(page, 'measures', [
    { date: daysAgo(14), chestCm: 103.5, armCm: 100.5, waistCm: 100.5, legCm: 100.5 },
    { date: daysAgo(0), chestCm: 104.5 },
  ]);
  await page.goto('/settings');
  await page.getByRole('radio', { name: 'Polski' }).check();
  await expect(page.getByRole('heading', { name: 'Ustawienia' })).toBeVisible();
  await page.goto('/measures');
  await expect(page.getByTestId('drawn-lines').locator('svg')).toBeVisible();

  for (const viewport of [page.viewportSize()!, phone]) {
    await resizeTo(page, viewport);
    // The chest's date, so every other measure has its own, earlier one.
    await tapChart(page, 'last');
    await expect(chartBox(page).locator('[data-row]')).toHaveCount(4);
    await expect(chartBox(page).locator('[data-part="date"]')).toHaveCount(3);
    await expectBoxInsideCard(page, 'Pomiary w czasie');
    await tapChart(page, 'last');
    await expect(chartBox(page)).toHaveCount(0);
  }
});

// Task 109, AC-6 and AC-7
for (const words of [
  {
    title: 'in English and the light theme',
    colorScheme: 'light',
    language: 'English',
    settings: 'Settings',
    card: 'Measures over time',
    lines: ['Chest', 'Arm', 'Waist', 'Leg'],
  },
  {
    title: 'in Polish and the dark theme',
    colorScheme: 'dark',
    language: 'Polski',
    settings: 'Ustawienia',
    card: 'Pomiary w czasie',
    lines: ['Klatka piersiowa', 'Ramię', 'Talia', 'Noga'],
  },
] as const) {
  test(`the measures' colours can be told apart, ${words.title}`, async ({ page, user }) => {
    await page.emulateMedia({ colorScheme: words.colorScheme });
    await logIn(page, user);
    await addThroughApi(page, 'measures', [
      { date: daysAgo(14), chestCm: 103.5, armCm: 35, waistCm: 88, legCm: 58 },
      { date: daysAgo(0), chestCm: 104.5, armCm: 36, waistCm: 86, legCm: 59 },
    ]);
    await page.goto('/settings');
    await page.getByRole('radio', { name: words.language }).check();
    await expect(page.getByRole('heading', { name: words.settings })).toBeVisible();
    await page.goto('/measures');
    await expect(page.locator('html')).toHaveAttribute('data-theme', words.colorScheme);
    await expect(
      page.getByRole('region', { name: words.card }).getByTestId('drawn-lines').locator('svg'),
    ).toBeVisible();

    for (const viewport of [page.viewportSize()!, phone]) {
      await resizeTo(page, viewport, words.card);
      await expectLineColours(page, words.card, [...words.lines]);
    }
  });
}

// Task 72, AC-24: ECharts is a file of its own, held back here until the page has been measured without it.
// The route finds it by name: `namedChunks` (angular.json) names it on CI, where Angular doesn't prebundle packages.
test("the page doesn't jump when the drawings arrive", async ({ page, user }) => {
  await logIn(page, user);
  await addThroughApi(page, 'weights', [
    { date: daysAgo(7), weightKg: 83 },
    { date: daysAgo(0), weightKg: 82 },
  ]);
  await addThroughApi(page, 'measures', [{ date: daysAgo(0), waistCm: 86 }]);
  let release = () => undefined as void;
  const released = new Promise<void>((resolve) => (release = resolve));
  let held = 0;
  await page.route(/echarts|lines-chart/, async (route) => {
    held++;
    await released;
    await route.continue();
  });

  await page.goto('/measures');
  const cards = ['Weight over time', 'Measures over time'].map((name) => page.getByRole('region', { name }));
  const places = () => Promise.all(cards.map((card) => card.boundingBox()));
  // The legends don't need the drawings.
  await expect(cards[0].getByRole('listitem').filter({ hasText: 'Weight' })).toBeVisible();
  await expect(cards[1].getByRole('listitem').filter({ hasText: 'Waist' })).toBeVisible();
  await expect.poll(() => held).toBeGreaterThan(0);
  await expect(page.locator('app-lines-chart')).toHaveCount(0);
  const before = await places();

  release();
  for (const card of cards) {
    await expect(card.getByTestId('drawn-lines').locator('svg')).toBeVisible();
  }
  expect(await places()).toEqual(before);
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

  // Task 72, AC-26
  const weightCard = 'Waga w czasie';
  const card = 'Pomiary w czasie';
  await addWeight(page, words, '83', daysAgo(7));
  await addMeasures(page, words, { chest: '103,5', waist: '88' }, daysAgo(7));
  await expect.poll(() => drawnColours(page, weightCard)).toContain('rgb(210, 77, 117)');

  for (const viewport of [page.viewportSize()!, phone]) {
    await resizeTo(page, viewport, card);
    await tapChart(page, 'first', card);
    await expect(boxRow(page, 'Talia', card)).toContainText(/88 cm\s*0,0%/);
    await expectBoxInsideCard(page, card);
    // (86.5 - 88) / 88 and (82.1 - 83) / 83.
    await tapChart(page, 'last', card);
    await expect(boxRow(page, 'Talia', card)).toContainText(/86,5 cm\s*-1,7%/);
    await expectBoxInsideCard(page, card);
    await resizeTo(page, viewport, weightCard);
    await tapChart(page, 'last', weightCard);
    await expect(chartBox(page, weightCard)).toHaveText(/^\s*Ten tydzień\s*Waga\s*82,1 kg\s*-1,1%\s*$/);
    await expectBoxInsideCard(page, weightCard);
    await tapChart(page, 'last', weightCard);
  }

  // On the phone still: a mistyped entry deleted.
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
// Task 94, AC-9: the chart opens on 1 year, and All has every result. Task 85, AC-9: its axis is in W/kg, the box has both values.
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
    all: 'All',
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
    all: 'Wszystko',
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
      await expect(card.getByRole('radio', { name: words.year })).toBeChecked();
      await expect(card.locator('tbody tr')).toHaveCount(1);
      await expect.poll(() => drawnColours(page, 'FTP')).toContain(words.colour);
      await resizeTo(page, viewport, 'FTP');
      await tapChart(page, 'last', 'FTP');
      await expect(boxRow(page, 'FTP', 'FTP')).toContainText(`265 W · ${words.perKilogram}`);
      await expect(chartBox(page, 'FTP')).not.toContainText('%');
      await expectBoxInsideCard(page, 'FTP');
      await expectNoSidewaysScroll(page, 'FTP');

      await card.getByRole('radio', { name: words.all }).check();
      await expect(card.locator('tbody tr')).toHaveCount(2);
      // Each once: the other labels are the dates'.
      await expect
        .poll(async () => (await drawnLabels(page, 'FTP')).filter((label) => label.includes('W')).sort())
        .toEqual(words.axisLabels);
      // As above: the mouse is still on the switch.
      await resizeTo(page, viewport, 'FTP');
      await tapChart(page, 'first', 'FTP');
      await expect(boxRow(page, 'FTP', 'FTP')).toContainText(`240 W · ${words.olderPerKilogram}`);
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

// Task 93, AC-19: three weeks with a weighing and a test each, both charts' trends, and none once one of them is deleted. By
// hand: 83, 82.4 and 81.6 kg give 83.03 to 81.63, and 3.01, 3.09 and 3.19 W/kg give 3.007 to 3.187.
for (const words of [
  {
    title: 'in English and the light theme',
    colorScheme: 'light',
    language: 'English',
    settings: 'Settings',
    latest: 'Latest',
    weight: /^Weight/,
    weights: 'Last added weights',
    delete: 'Delete',
    close: 'Close',
    trends: [
      {
        card: 'Weight over time',
        name: 'Trend',
        lines: ['Weight'],
        sentence: 'Trend: from 83.0 kg to 81.6 kg.',
        colour: 'rgb(184, 50, 95)',
      },
      {
        card: 'FTP',
        name: 'Trend',
        lines: ['FTP'],
        sentence: 'Trend: from 3.01 W/kg to 3.19 W/kg.',
        colour: 'rgb(148, 77, 211)',
      },
    ],
  },
  {
    title: 'in Polish and the dark theme',
    colorScheme: 'dark',
    language: 'Polski',
    settings: 'Ustawienia',
    latest: 'Ostatnie wyniki',
    weight: /^Waga/,
    weights: 'Ostatnio dodane wagi',
    delete: 'Usuń',
    close: 'Zamknij',
    trends: [
      {
        card: 'Waga w czasie',
        name: 'Trend',
        lines: ['Waga'],
        sentence: 'Trend: od 83,0 kg do 81,6 kg.',
        colour: 'rgb(210, 77, 117)',
      },
      {
        card: 'FTP',
        name: 'Trend',
        lines: ['FTP'],
        sentence: 'Trend: od 3,01 W/kg do 3,19 W/kg.',
        colour: 'rgb(185, 116, 253)',
      },
    ],
  },
] as const) {
  test(`the weight and the FTP have a trend, ${words.title}`, async ({ page, user }) => {
    await page.emulateMedia({ colorScheme: words.colorScheme });
    await logIn(page, user);
    await addThroughApi(page, 'ftp', [
      { date: daysAgo(14), watts: 250, weightKg: 83 },
      { date: daysAgo(7), watts: 255, weightKg: 82.4 },
      { date: daysAgo(0), watts: 260, weightKg: 81.6 },
    ]);
    await page.goto('/settings');
    await page.getByRole('radio', { name: words.language }).check();
    await expect(page.getByRole('heading', { name: words.settings })).toBeVisible();
    await page.goto('/measures');
    await expect(page.locator('html')).toHaveAttribute('data-theme', words.colorScheme);
    const region = (card: string) => page.getByRole('region', { name: card, exact: true });

    for (const viewport of [page.viewportSize()!, phone]) {
      for (const { card, name, lines, sentence, colour } of words.trends) {
        await resizeTo(page, viewport, card);
        await expect(region(card).getByRole('listitem')).toHaveText([...lines, name]);
        await expect(region(card).getByText(sentence)).toHaveCount(1);
        await expect(drawnTrend(page, card)).toHaveCount(1);
        await expect(drawnTrend(page, card)).toHaveCSS('stroke', colour);
        await expect(region(card).locator('tbody tr')).toHaveCount(3);
        await tapChart(page, 'last', card);
        await expect(chartBox(page, card).locator('[data-row]')).toHaveCount(1);
        await expect(chartBox(page, card)).not.toContainText('Trend');
        await tapChart(page, 'last', card);
        await expectNoSidewaysScroll(page, card);
      }
    }

    // Today's weighing takes that day's test with it.
    await tile(page, words.latest, words.weight).click();
    const weights = page.getByRole('dialog', { name: words.weights });
    await weights.getByRole('button', { name: new RegExp(`^${words.delete} 81[.,]6 kg`) }).click();
    await page.getByRole('alertdialog').getByRole('button', { name: words.delete }).click();
    await expect(weights.getByRole('listitem')).toHaveCount(2);
    await weights.getByRole('button', { name: words.close }).click();
    for (const { card, lines } of words.trends) {
      await expect(region(card).locator('tbody tr')).toHaveCount(2);
      await expect(region(card).getByRole('listitem')).toHaveText([...lines]);
      await expect(region(card)).not.toContainText('Trend');
      await expect(drawnTrend(page, card)).toHaveCount(0);
    }
  });
}

// Task 88, AC-26: the BMI's tile leads to the height in Settings, and shows the BMI once it is there. Cleared again on
// the iPad, so the phone starts the same. Task 105, AC-14 and AC-15: then the tile opens the BMI's ranges.
for (const words of [
  {
    title: 'in English and the light theme',
    colorScheme: 'light',
    language: 'English',
    settings: 'Settings',
    details: 'Body details',
    height: 'Height (cm)',
    typed: '178.5',
    save: 'Save',
    hint: 'Add your height',
    bmi: /^BMI\s*25\.8\s*Overweight\s*This week$/,
    dialog: 'Your BMI',
    average: 'Average weight: 82.3 kg, This week',
    distance: '2.9 kg to lose to reach the normal range',
    normalWeights: 'Normal weight for your height: 58.8–79.4 kg',
    ownRange: /Overweight\s*25\.0–29\.9.*Your range/,
    close: 'Close',
  },
  {
    title: 'in Polish and the dark theme',
    colorScheme: 'dark',
    language: 'Polski',
    settings: 'Ustawienia',
    details: 'Dane o ciele',
    height: 'Wzrost (cm)',
    typed: '178,5',
    save: 'Zapisz',
    hint: 'Dodaj wzrost',
    bmi: /^BMI\s*25,8\s*Nadwaga\s*Ten tydzień$/,
    dialog: 'Twoje BMI',
    average: 'Średnia waga: 82,3 kg, Ten tydzień',
    distance: '2,9 kg do zrzucenia, by wejść w zakres prawidłowy',
    normalWeights: 'Prawidłowa waga dla Twojego wzrostu: 58,8–79,4 kg',
    ownRange: /Nadwaga\s*25,0–29,9.*Twój zakres/,
    close: 'Zamknij',
  },
] as const) {
  test(`the BMI shows once the height is in Settings, ${words.title}`, async ({ page, user }) => {
    await page.emulateMedia({ colorScheme: words.colorScheme });
    await logIn(page, user);
    await addThroughApi(page, 'weights', [{ date: daysAgo(0), weightKg: 82.3 }]);
    await page.goto('/settings');
    await page.getByRole('radio', { name: words.language }).check();
    await expect(page.getByRole('heading', { name: words.settings })).toBeVisible();
    const details = page.locator('app-body-details-card');
    const height = details.getByLabel(words.height);
    const save = details.getByRole('button', { name: words.save });
    const bmiTile = page.locator('[data-tile="bmi"]');

    for (const viewport of [page.viewportSize()!, phone]) {
      await page.setViewportSize(viewport);
      await page.goto('/measures');
      await expect(page.locator('html')).toHaveAttribute('data-theme', words.colorScheme);
      await expect(bmiTile).toContainText(words.hint);
      await bmiTile.click();

      await expect(page).toHaveURL(/\/settings$/);
      await expect(details.getByRole('heading', { name: words.details })).toBeVisible();
      await height.fill(words.typed);
      const saved = page.waitForResponse(/body-details/);
      await save.click();
      expect((await saved).ok()).toBe(true);
      await page.goBack();
      await expect(bmiTile).toHaveText(words.bmi);

      const dialog = page.getByRole('dialog', { name: words.dialog });
      await bmiTile.click();
      for (const text of [words.average, words.distance, words.normalWeights]) {
        await expect(dialog.getByText(text, { exact: true })).toBeVisible();
      }
      await expect(dialog.getByRole('listitem')).toHaveCount(4);
      await expect(dialog.getByRole('listitem').filter({ hasText: words.ownRange })).toHaveCount(1);
      // It opens at its top, also where it is higher than the screen, with nothing cut or wider than its place.
      const title = dialog.getByRole('heading', { name: words.dialog });
      await expect(title).toBeFocused();
      await expect(title).toBeInViewport({ ratio: 1 });
      const cut = await dialog.evaluate((element) =>
        [element, ...element.querySelectorAll('*')]
          .filter((part) => part.clientWidth > 0 && part.scrollWidth > part.clientWidth)
          .map((part) => part.textContent),
      );
      expect(cut).toEqual([]);
      const path = test.info().outputPath(`bmi-dialog-${viewport.width}.png`);
      await page.screenshot({ path, animations: 'disabled' });
      if (viewport === phone) {
        await page.keyboard.press('Escape');
      } else {
        await dialog.getByRole('button', { name: words.close }).click();
      }
      await expect(dialog).toBeHidden();
      await expect(bmiTile).toBeFocused();

      await page.goto('/settings');
      await expect(height).toHaveValue(words.typed);
      await height.fill('');
      const cleared = page.waitForResponse(/body-details/);
      await save.click();
      expect((await cleared).ok()).toBe(true);
    }
  });
}
