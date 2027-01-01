import { phone } from './charts';
import { expectColoursApart } from './colours';
import { expect, importActivityArchive, logIn, openFromSidebar, test, type TestUser } from './fixtures';
import { giveRecording, lastReading, placesOf } from './recordings';
import type { Page } from '@playwright/test';

// Logs in with a ride of last week, and opens it from the week card.
async function openRide(page: Page, user: TestUser) {
  await logIn(page, user);
  const weekAgo = new Date();
  weekAgo.setDate(weekAgo.getDate() - 7);
  weekAgo.setHours(12, 0, 0, 0);
  await importActivityArchive(page, [{ name: 'Morning loop', startedAt: weekAgo }]);
  await openFromSidebar(page, 'Home');
  await page.getByRole('region', { name: 'This week' }).getByRole('button', { name: 'Previous week' }).click();
  await page.getByRole('button', { name: /Morning loop/ }).click();
  const dialog = page.getByRole('dialog', { name: 'Morning loop' });
  const chart = dialog.locator('app-activity-recording');
  return {
    dialog,
    values: dialog.locator('dl'),
    title: chart.getByRole('heading', { name: 'Heart rate' }),
    drawing: chart.locator('app-recording-line-chart'),
    reading: chart.getByTestId('recording-reading'),
    source: dialog.getByText('Imported from the Strava archive'),
  };
}

// Task 124, AC-5, AC-11 and AC-18
test("reads a heart rate from an activity's chart, with nothing moving around it", async ({ page, user }) => {
  const { release } = await giveRecording(page, { isHeld: true });
  const { dialog, values, title, drawing, reading, source } = await openRide(page, user);

  await expect(dialog.getByText('34.7 km')).toBeVisible();
  await expect(dialog.getByText('Loading the chart…')).toBeAttached();
  const whileWaiting = await placesOf({ values, title, source });

  release();
  await expect(drawing.locator('svg')).toBeVisible();
  expect(await placesOf({ values, title, source })).toEqual(whileWaiting);
  const drawn = await placesOf({ values, title, drawing, source });
  await expect(reading).toHaveCount(0);

  // Right of the axis's end, so the last moment is the nearest.
  const { width, height } = (await drawing.boundingBox())!;
  const nearTheEnd = { x: width - 8, y: height / 3 };
  await drawing.tap({ position: nearTheEnd });
  await expect(reading).toHaveText(lastReading);
  expect(await placesOf({ values, title, drawing, source })).toEqual(drawn);

  await drawing.tap({ position: nearTheEnd });
  await expect(reading).toHaveCount(0);
  expect(await placesOf({ values, title, drawing, source })).toEqual(drawn);
});

// Task 124, AC-14 and AC-15. The pictures, for the owner to look at, are in `test-results/`.
test('fits its dialog on an iPad and a phone, and stands out in both themes', async ({ page, user }) => {
  await giveRecording(page);
  const { dialog, values, drawing, reading } = await openRide(page, user);
  const ipad = page.viewportSize()!;

  for (const [device, viewport] of Object.entries({ ipad, phone })) {
    await page.setViewportSize(viewport);
    for (const colorScheme of ['light', 'dark'] as const) {
      await page.emulateMedia({ colorScheme });
      await expect(page.locator('html')).toHaveAttribute('data-theme', colorScheme);
      await expect
        .poll(async () => {
          const [chart, svg] = [await drawing.boundingBox(), await drawing.locator('svg').boundingBox()];
          return Math.abs(chart!.width - svg!.width);
        })
        .toBeLessThan(1);

      const [chart, list] = [(await drawing.boundingBox())!, (await values.boundingBox())!];
      expect(chart.width).toBeCloseTo(list.width, 0);
      await expect(dialog.getByRole('heading', { name: 'Morning loop' })).toBeInViewport({ ratio: 1 });
      await expect(dialog.getByRole('button', { name: 'Close' })).toBeInViewport({ ratio: 1 });
      const hidden = await drawing.evaluate((element) => {
        const widths: number[] = [];
        for (let parent: Element | null = element; parent; parent = parent.parentElement) {
          widths.push(parent.scrollWidth - parent.clientWidth);
        }
        return Math.max(...widths);
      });
      expect(hidden).toBe(0);

      const line = await drawing
        .locator('svg path[stroke-width="2"]')
        .first()
        .evaluate((path) => getComputedStyle(path).stroke);
      const behind = await page
        .locator('rad-dialog-container')
        .evaluate((element) => getComputedStyle(element).backgroundColor);
      expectColoursApart({ 'Heart rate': line }, behind);

      await drawing.scrollIntoViewIfNeeded();
      if ((await reading.count()) === 0) {
        await drawing.tap({ position: { x: chart.width / 2, y: 60 } });
      }
      await expect(reading).toBeVisible();
      await page.screenshot({ path: test.info().outputPath(`${device}-${colorScheme}.png`) });
    }
  }
});
