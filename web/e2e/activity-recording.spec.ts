import { phone } from './charts';
import { expectColoursApart } from './colours';
import { expect, importActivityArchive, logIn, openFromSidebar, test, type TestUser } from './fixtures';
import { giveRecording, lastReadings, placesOf } from './recordings';
import type { Locator, Page } from '@playwright/test';

const values = ['Heart rate', 'Power', 'Cadence', 'Speed'];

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
  const charts = dialog.locator('app-activity-recording');
  const chartOf = (value: string) => charts.getByTestId('recorded-value').filter({ hasText: value });
  return {
    dialog,
    details: dialog.locator('dl'),
    loading: charts.getByTestId('recording-loading'),
    drawings: charts.locator('app-recording-line-chart'),
    drawingOf: (value: string) => chartOf(value).locator('app-recording-line-chart'),
    // Every title and drawing, by name, for `placesOf`.
    parts: Object.fromEntries(
      values.flatMap((value) => [
        [`${value}, title`, chartOf(value).getByRole('heading', { name: value })],
        [`${value}, drawing`, chartOf(value).locator('app-recording-line-chart')],
      ]),
    ),
    readings: charts.getByTestId('recording-reading'),
    source: dialog.getByText('Imported from the Strava archive'),
  };
}

// Where the straight lines across a drawing (the axis and its steps) start and end, and where the vertical ones are (the
// mark), in pixels of the drawing.
async function linesOf(drawing: Locator) {
  const paths = await drawing
    .locator('svg path')
    .evaluateAll((elements) => elements.map((element) => element.getAttribute('d') ?? ''));
  const straight = paths
    .map((path) => (path.match(/-?\d+(\.\d+)?/g) ?? []).map(Number))
    .filter((numbers) => numbers.length === 4);
  const across = straight.filter(([, y, , otherY]) => y === otherY);
  return {
    start: Math.min(...across.map(([x]) => x)),
    end: Math.max(...across.map(([, , x]) => x)),
    marks: straight.filter(([x, , otherX]) => x === otherX).map(([x]) => x),
  };
}

// Tasks 124 and 125: task 125's AC-9, AC-11, AC-12 and AC-14
test('marks one moment in every chart of an activity, with nothing moving around it', async ({ page, user }) => {
  const { release } = await giveRecording(page, { isHeld: true });
  const { dialog, details, loading, drawings, drawingOf, parts, readings, source } = await openRide(page, user);

  await expect(dialog.getByText('34.7 km')).toBeVisible();
  await expect(dialog.getByText('Loading the chart…')).toBeAttached();
  const whileWaiting = await placesOf({ details, drawing: loading });

  release();
  await expect(drawings.locator('svg')).toHaveCount(4);
  expect(await placesOf({ details, drawing: drawingOf('Heart rate') })).toEqual(whileWaiting);
  await expect(readings).toHaveCount(0);

  const lines = await Promise.all(values.map((value) => linesOf(drawingOf(value))));
  for (const { start, end, marks } of lines) {
    expect(start).toBe(lines[0].start);
    expect(end).toBe(lines[0].end);
    expect(end).toBeGreaterThan(start);
    expect(marks).toEqual([]);
  }

  // Marked on the last one and taken away on the one over it, both on screen once scrolled to. The mouse, which opened the
  // dialog, goes away first: it would mark a chart that scrolls under it.
  await page.mouse.move(0, 0);
  await source.scrollIntoViewIfNeeded();
  const everything = { ...parts, details, source };
  const drawn = await placesOf(everything);
  // At a place on the screen, as `Locator.tap` may scroll first: the axis's end, where the last moment is. The 17 pixels at
  // the edge are the scrollbar's, which macOS lays over what scrolls.
  const tapNearTheEnd = async (value: string) => {
    const { x, y, width, height } = (await drawingOf(value).boundingBox())!;
    await page.touchscreen.tap(x + width - 20, y + height / 3);
  };
  await tapNearTheEnd('Speed');
  await expect(readings).toHaveText(lastReadings);
  expect(await placesOf(everything)).toEqual(drawn);
  const marksNow = async () =>
    (await Promise.all(values.map((value) => linesOf(drawingOf(value))))).flatMap(({ marks }) => marks);
  await expect.poll(async () => (await marksNow()).length).toBe(values.length);
  const marks = await marksNow();
  expect(new Set(marks).size).toBe(1);
  // A line of one pixel is drawn on the half pixel.
  expect(Math.abs(marks[0] - lines[0].end)).toBeLessThan(1);

  await tapNearTheEnd('Cadence');
  await expect(readings).toHaveCount(0);
  expect(await placesOf(everything)).toEqual(drawn);
});

// Task 125, AC-15 and AC-16. The pictures, for the owner to look at, are in `test-results/`.
test('fits its dialog on an iPad and a phone, and stands out in both themes', async ({ page, user }) => {
  await giveRecording(page);
  const { dialog, details, drawings, drawingOf, readings, source } = await openRide(page, user);
  await expect(drawings.locator('svg')).toHaveCount(4);
  const ipad = page.viewportSize()!;

  for (const [device, viewport] of Object.entries({ ipad, phone })) {
    await page.setViewportSize(viewport);
    for (const colorScheme of ['light', 'dark'] as const) {
      await page.emulateMedia({ colorScheme });
      await expect(page.locator('html')).toHaveAttribute('data-theme', colorScheme);

      const lines: Record<string, string> = {};
      for (const value of values) {
        const drawing = drawingOf(value);
        await expect
          .poll(async () => {
            const [chart, svg] = [await drawing.boundingBox(), await drawing.locator('svg').boundingBox()];
            return Math.abs(chart!.width - svg!.width);
          })
          .toBeLessThan(1);
        expect((await drawing.boundingBox())!.width).toBeCloseTo((await details.boundingBox())!.width, 0);
        const hidden = await drawing.evaluate((element) => {
          const widths: number[] = [];
          for (let parent: Element | null = element; parent; parent = parent.parentElement) {
            widths.push(parent.scrollWidth - parent.clientWidth);
          }
          return Math.max(...widths);
        });
        expect(hidden).toBe(0);
        lines[value] = await drawing
          .locator('svg path[stroke-width="2"]')
          .first()
          .evaluate((path) => getComputedStyle(path).stroke);
      }
      const behind = await page
        .locator('rad-dialog-container')
        .evaluate((element) => getComputedStyle(element).backgroundColor);
      expectColoursApart(lines, behind);

      if ((await readings.count()) === 0) {
        const { width } = (await drawingOf('Heart rate').boundingBox())!;
        await drawingOf('Heart rate').tap({ position: { x: width / 2, y: 60 } });
      }
      await expect(readings).toHaveCount(4);
      for (const [place, part] of Object.entries({ top: details, end: source })) {
        await part.scrollIntoViewIfNeeded();
        // Its edge can be a fraction of a pixel outside.
        await expect(part).toBeInViewport({ ratio: 0.99 });
        await expect(dialog.getByRole('heading', { name: 'Morning loop' })).toBeInViewport({ ratio: 1 });
        await expect(dialog.getByRole('button', { name: 'Close' })).toBeInViewport({ ratio: 1 });
        await page.screenshot({ path: test.info().outputPath(`${device}-${colorScheme}-${place}.png`) });
      }
    }
  }
});
