import { phone } from './charts';
import { expectColoursApart } from './colours';
import { chooseLanguage, expect, test, type TestUser } from './fixtures';
import {
  giveRecording,
  giveTiles,
  lastReadings,
  openImportedActivity,
  placesOf,
  recordingWithTrack,
} from './recordings';
import type { Locator, Page } from '@playwright/test';

const values = ['Heart rate', 'Power', 'Cadence', 'Speed'];

// Logs in with a ride of last week, and opens it from the week card.
async function openRide(page: Page, user: TestUser) {
  const dialog = await openImportedActivity(page, user);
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
    arrowOf: (value: string) => charts.getByRole('button', { name: `Chart: ${value}` }),
    toggleOf: (value: string) => charts.getByRole('switch', { name: `Show average value: ${value}` }),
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

// The average's line: the only dashed one in a drawing.
const averageLineOf = (drawing: Locator) =>
  drawing.locator('svg path[stroke-dasharray]:not([stroke-dasharray="none"])');

// How many pixels are hidden sideways in the part or in anything it is in.
async function sidewaysScroll(part: Locator) {
  return part.evaluate((element) => {
    const widths: number[] = [];
    for (let parent: Element | null = element; parent; parent = parent.parentElement) {
      widths.push(parent.scrollWidth - parent.clientWidth);
    }
    return Math.max(...widths);
  });
}

// Tasks 124 and 125: task 125's AC-9, AC-11, AC-12 and AC-14. Task 135, AC-19: on a phone too, and with a chart collapsed.
// Task 136, AC-13: with the average line of one chart turned off.
for (const device of ['iPad', 'phone']) {
  test(`marks one moment in every chart of an activity, with nothing moving around it: ${device}`, async ({
    page,
    user,
  }) => {
    const { release } = await giveRecording(page, { isHeld: true });
    const { dialog, details, loading, drawings, drawingOf, arrowOf, toggleOf, parts, readings, source } =
      await openRide(page, user);
    if (device === 'phone') {
      await page.setViewportSize(phone);
    }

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
    const averageLines = () => Promise.all(values.map((value) => averageLineOf(drawingOf(value)).count()));
    expect(await averageLines()).toEqual([1, 1, 1, 1]);
    await toggleOf('Speed').tap();
    await expect(toggleOf('Speed')).not.toBeChecked();
    await expect.poll(averageLines).toEqual([1, 1, 1, 0]);
    expect(await placesOf(everything)).toEqual(drawn);
    // At a place on the screen, as `Locator.tap` may scroll first: just past the axis's end, where the last moment is the
    // nearest. The 17 pixels at the edge are the scrollbar's, which macOS lays over what scrolls.
    const tapNearTheEnd = async (value: string) => {
      const { x, y, width, height } = (await drawingOf(value).boundingBox())!;
      await page.touchscreen.tap(x + width - 18, y + height / 3);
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

    // Collapsed, only what is under its drawing moves up, by the drawing and the space over it. Measured from the values, as
    // the dialog scrolls by itself when what it shows gets shorter.
    const heightsFromTheValues = async (shown: Record<string, Locator>) => {
      const { details: top, ...others } = (await placesOf({ details, ...shown })) as Record<string, number[]>;
      return Object.fromEntries(Object.entries(others).map(([name, [, y]]) => [name, y - top[1]]));
    };
    const whenExpanded = await heightsFromTheValues(everything);
    await arrowOf('Cadence').tap();
    await expect(drawings).toHaveCount(3);
    const left = Object.entries(everything).filter(([name]) => name !== 'Cadence, drawing');
    const whenCollapsed = await heightsFromTheValues(Object.fromEntries(left));
    for (const [name, y] of Object.entries(whenCollapsed)) {
      const isUnder = name.startsWith('Speed') || name === 'source';
      expect(y, name).toBe(whenExpanded[name] - (isUnder ? 152 : 0));
    }
    await arrowOf('Cadence').tap();
    await expect(drawings.locator('svg')).toHaveCount(4);
    expect(await heightsFromTheValues(everything)).toEqual(whenExpanded);
  });
}

// Task 135, AC-18
test('draws a chart expanded later in line with the first one, with the mark on it', async ({ page, user }) => {
  await giveTiles(page);
  await giveRecording(page, { recording: recordingWithTrack });
  const { drawings, drawingOf, arrowOf, readings } = await openRide(page, user);
  await expect(drawings.locator('svg')).toHaveCount(1);
  await expect(drawingOf('Heart rate').locator('svg')).toBeVisible();

  const { width } = (await drawingOf('Heart rate').boundingBox())!;
  await drawingOf('Heart rate').tap({ position: { x: width / 2, y: 60 } });
  await expect(readings).toHaveCount(4);
  await arrowOf('Power').tap();
  await expect(drawings.locator('svg')).toHaveCount(2);

  const [heartRate, power] = [await linesOf(drawingOf('Heart rate')), await linesOf(drawingOf('Power'))];
  expect(heartRate.marks).toHaveLength(1);
  expect(power).toEqual(heartRate);
  const drawnWidth = async (value: string) => (await drawingOf(value).locator('svg').boundingBox())!.width;
  expect(await drawnWidth('Power')).toBe(await drawnWidth('Heart rate'));
});

// Task 135, AC-20, and task 136, AC-14: a run in Polish, whose texts are the longest. The pictures, for the owner to look at, are in
// `test-results/`.
test('has room for every header in Polish, on an iPad and a phone', async ({ page, user }) => {
  await giveTiles(page);
  await giveRecording(page, { recording: recordingWithTrack, sportType: 'Run' });
  await openImportedActivity(page, user);
  await chooseLanguage(page, 'Polski', 'Ustawienia');
  await page.goto('/');
  await page.getByRole('button', { name: 'Poprzedni tydzień' }).click();
  await page.getByRole('button', { name: /Morning loop/ }).click();
  const dialog = page.getByRole('dialog', { name: 'Morning loop' });
  const drawing = dialog.locator('app-recording-line-chart');
  await expect(drawing.locator('svg')).toHaveCount(1);
  const headers = dialog.getByTestId('recording-header');
  await expect(headers).toHaveCount(4);
  // Two open and two collapsed.
  await dialog.getByRole('button', { name: 'Wykres: Kadencja' }).tap();
  await expect(drawing.locator('svg')).toHaveCount(2);
  const ipad = page.viewportSize()!;

  for (const [device, viewport] of Object.entries({ ipad, phone })) {
    await page.setViewportSize(viewport);
    const readings = dialog.getByTestId('recording-reading');
    // Marked anew on each screen: after a tap WebKit has a mouse there too, which leaves the chart, and takes the mark away,
    // as the screen changes its size.
    await page.mouse.move(0, 0);
    await expect(readings).toHaveCount(0);
    const { width } = (await drawing.first().boundingBox())!;
    await drawing.first().tap({ position: { x: width / 2, y: 60 } });
    await expect(readings).toHaveCount(4);

    const readingEdges: { left: number; right: number }[] = [];
    for (const header of await headers.all()) {
      const toggle = header.locator('rad-form-input-switch');
      const toggles = await toggle.all();
      const [title, reading, arrow] = [
        header.getByRole('heading'),
        header.getByTestId('recording-reading'),
        header.getByRole('button'),
      ];
      await expect(title).toContainText(': śr. ');
      for (const text of [title, reading]) {
        expect(await text.evaluate((element) => element.scrollWidth - element.clientWidth)).toBe(0);
      }
      const [frame, ...boxes] = await Promise.all(
        [header, title, reading, arrow, ...toggles].map(async (part) => (await part.boundingBox())!),
      );
      expect(frame.height).toBe(44);
      expect([boxes[2].width, boxes[2].height]).toEqual([44, 44]);
      const isOpen = (await arrow.getAttribute('aria-expanded')) === 'true';
      expect(toggles).toHaveLength(isOpen ? 1 : 0);
      if (isOpen) {
        expect(boxes[3].width).toBeGreaterThanOrEqual(44);
        expect(boxes[3].height).toBeGreaterThanOrEqual(44);
        // Its text only where there is room.
        await expect(toggle.getByText('Pokaż średnią')).toBeVisible({ visible: device === 'ipad' });
      }
      readingEdges.push({ left: boxes[1].x, right: boxes[1].x + boxes[1].width });
      for (const [index, box] of boxes.entries()) {
        expect(box.x).toBeGreaterThanOrEqual(frame.x);
        expect(box.x + box.width).toBeLessThanOrEqual(frame.x + frame.width + 0.5);
        expect(box.y).toBeGreaterThanOrEqual(frame.y - 0.5);
        expect(box.y + box.height).toBeLessThanOrEqual(frame.y + frame.height + 0.5);
        for (const other of boxes.slice(index + 1)) {
          const isApart =
            box.x + box.width <= other.x ||
            other.x + other.width <= box.x ||
            box.y + box.height <= other.y ||
            other.y + other.height <= box.y;
          expect(isApart).toBe(true);
        }
      }
    }
    // Under one another: at the right on one line, at the left on a second one. Those of collapsed charts too.
    const spread = (edges: number[]) => Math.max(...edges) - Math.min(...edges);
    const isInLine = (['left', 'right'] as const).some((side) => spread(readingEdges.map((edges) => edges[side])) < 1);
    expect(isInLine).toBe(true);
    expect(await sidewaysScroll(headers.first())).toBe(0);
    for (const colorScheme of ['light', 'dark'] as const) {
      await page.emulateMedia({ colorScheme });
      await expect(page.locator('html')).toHaveAttribute('data-theme', colorScheme);
      await headers.last().scrollIntoViewIfNeeded();
      await page.screenshot({ path: test.info().outputPath(`${device}-${colorScheme}.png`) });
    }
  }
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
        expect(await sidewaysScroll(drawing)).toBe(0);
        lines[value] = await drawing
          .locator('svg path[stroke-width="2"]')
          .first()
          .evaluate((path) => getComputedStyle(path).stroke);
      }
      const behind = await page
        .locator('rad-dialog-container')
        .evaluate((element) => getComputedStyle(element).backgroundColor);
      expectColoursApart(lines, behind);
      // Task 136, AC-15
      const average = await averageLineOf(drawingOf('Power')).evaluate((path) => getComputedStyle(path).stroke);
      expectColoursApart({ average }, behind);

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
