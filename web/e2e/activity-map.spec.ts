import type { Locator, Page } from '@playwright/test';
import { phone } from './charts';
import {
  createRoutine,
  expect,
  findExercise,
  openFromSidebar,
  saveFinishedSession,
  test,
  type TestUser,
} from './fixtures';
import { productionPolicy, useProductionHeaders } from './production-headers';
import { giveRecording, giveTiles, openImportedActivity, recordingInOnePlace, recordingWithTrack } from './recordings';

// The map of an activity's track, and the dialog it is in (task 126).

const ipadLandscape = { width: 1180, height: 820 };
const ipadPortrait = { width: 820, height: 1180 };

// Opens an activity with a track, and waits until it is drawn.
async function openTrack(page: Page, user: TestUser, recording = recordingWithTrack) {
  await giveRecording(page, { recording });
  const dialog = await openImportedActivity(page, user);
  const map = dialog.locator('app-activity-map');
  const line = map.locator('path.track-line');
  // Not "visible": a track in one place has no size.
  await expect(line).toBeAttached();
  return {
    dialog,
    map,
    line,
    tiles: map.locator('img.leaflet-tile'),
    hint: map.getByText('Tap the map to move it'),
    attribution: map.getByRole('link', { name: '© OpenStreetMap contributors' }),
    zoomIn: map.getByRole('button', { name: 'Zoom in' }),
    zoomOut: map.getByRole('button', { name: 'Zoom out' }),
  };
}

const boxOf = async (part: Locator) => (await part.boundingBox())!;
const widthOf = async (part: Locator) => (await part.boundingBox())!.width;

// AC-19
test('opens an activity with a recording in a wider dialog, with charts as wide as its values', async ({
  page,
  user,
}) => {
  await giveRecording(page);
  const dialog = await openImportedActivity(page, user);
  const drawing = dialog.locator('app-recording-line-chart').first();
  await expect(drawing.locator('svg')).toBeVisible();

  for (const [viewport, share] of [
    [ipadLandscape, 0.8],
    [ipadPortrait, 0.95],
    [phone, 0.95],
  ] as const) {
    await page.setViewportSize(viewport);
    await expect.poll(() => widthOf(dialog)).toBeCloseTo(share * viewport.width, 0);
    await expect.poll(() => widthOf(drawing.locator('svg'))).toBeCloseTo(await widthOf(dialog.locator('dl')), 0);
  }
});

// AC-19
test('keeps the width of the other details', async ({ page, user }) => {
  const dialog = await openImportedActivity(page, user);
  const usualWidth = 512;
  await expect(dialog.getByText('34.7 km')).toBeVisible();
  expect(await widthOf(dialog)).toBe(usualWidth);
  await dialog.getByRole('button', { name: 'Close' }).click();

  const { id: exerciseId } = await findExercise(page, 'Bench press');
  const routine = await createRoutine(page, {
    name: 'Push day',
    entries: [{ exerciseId, sets: 1, restSeconds: 60, repLadder: [8, 10, 12] }],
  });
  await saveFinishedSession(page, routine.id, new Date(Date.now() - 2 * 3_600_000));
  await openFromSidebar(page, 'History');
  await page.getByRole('button', { name: /Push day/ }).click();
  const session = page.getByRole('dialog', { name: 'Push day' });
  await expect(session.getByRole('button', { name: 'Edit' })).toBeVisible();
  expect(await widthOf(session)).toBe(usualWidth);
});

// AC-13
test('lets the page load from its own origin, and images from the map server too', () => {
  expect(productionPolicy()).toEqual({
    'default-src': "'self'",
    'img-src': "'self' data: https://tile.openstreetmap.org",
    'style-src': "'self' 'unsafe-inline'",
    'object-src': "'none'",
    'base-uri': "'self'",
    'form-action': "'self'",
    'frame-ancestors': "'none'",
  });
});

// AC-11, AC-12 and AC-5
test("draws the track on the map's tiles under production's headers", async ({ page, user }) => {
  const violations = await useProductionHeaders(page);
  const requests = await giveTiles(page);
  const { map, line, tiles } = await openTrack(page, user);

  await expect.poll(() => requests.length).toBeGreaterThan(0);
  const pictures = () =>
    tiles.evaluateAll((images: HTMLImageElement[]) =>
      images.map((image) => image.naturalWidth > 0 && getComputedStyle(image).visibility === 'visible'),
    );
  await expect.poll(async () => new Set(await pictures())).toEqual(new Set([true]));
  expect(violations).toEqual([]);

  const { origin } = new URL(page.url());
  for (const request of requests) {
    expect((await request.allHeaders())['referer']).toBe(`${origin}/`);
  }

  const [track, frame] = [await boxOf(line), await boxOf(map)];
  expect(track.x).toBeGreaterThan(frame.x);
  expect(track.x + track.width).toBeLessThan(frame.x + frame.width);
  expect(track.y).toBeGreaterThan(frame.y);
  expect(track.y + track.height).toBeLessThan(frame.y + frame.height);
});

// AC-5
test('opens at street level when the track stays in one place', async ({ page, user }) => {
  await giveTiles(page);
  const { tiles } = await openTrack(page, user, recordingInOnePlace);

  await expect(tiles.first()).toHaveAttribute('src', /\/16\/\d+\/\d+\.png$/);
});

// AC-7, AC-8 and AC-9. A real finger that scrolls or pinches is checked on the iPad: Playwright has none.
test('stands still until it is tapped, and again after a tap outside, while its buttons always work', async ({
  page,
  user,
}) => {
  await giveTiles(page);
  const { dialog, map, line, hint, zoomIn, zoomOut } = await openTrack(page, user);
  const drawing = map.locator('.leaflet-container');
  const placeOfTrack = async () => {
    const { x, y, width } = await boxOf(line);
    return [x, y, width].map(Math.round);
  };
  const middle = async () => {
    const { x, y, width, height } = await boxOf(map);
    return { x: x + width / 2, y: y + height / 2 };
  };
  const drag = async () => {
    const { x, y } = await middle();
    await page.mouse.move(x, y);
    await page.mouse.down();
    await page.mouse.move(x + 30, y + 10, { steps: 3 });
    await page.mouse.move(x + 60, y + 20, { steps: 3 });
    await page.mouse.up();
  };
  // Playwright has no wheel in a mobile WebKit.
  const turnWheel = async () => {
    const { x, y } = await middle();
    await drawing.dispatchEvent('wheel', { deltaY: -200, clientX: x, clientY: y, bubbles: true, cancelable: true });
    // Leaflet collects a wheel's turns for 40 ms.
    await page.waitForTimeout(200);
  };
  const touchAction = () => drawing.evaluate((element) => getComputedStyle(element).touchAction);
  const expectStill = async () => {
    const before = await placeOfTrack();
    await drag();
    await turnWheel();
    expect(await placeOfTrack()).toEqual(before);
    expect(await touchAction()).toBe('pan-y');
    await expect(hint).toBeVisible();
  };

  await expectStill();
  // With a keyboard, as the map is still.
  const atFirst = await placeOfTrack();
  await zoomOut.focus();
  await page.keyboard.press('Enter');
  await expect.poll(async () => (await placeOfTrack())[2]).toBeLessThan(atFirst[2] * 0.6);
  await zoomIn.focus();
  await page.keyboard.press('Enter');
  await expect.poll(async () => (await placeOfTrack())[2]).toBe(atFirst[2]);
  await expectStill();

  const { x, y } = await middle();
  await page.touchscreen.tap(x, y);
  await expect(hint).toBeHidden();
  expect(await touchAction()).toBe('none');
  const [left, top, width] = await placeOfTrack();
  await drag();
  await expect.poll(placeOfTrack).toEqual([left + 60, top + 20, width]);
  await turnWheel();
  await expect.poll(async () => (await placeOfTrack())[2]).toBeGreaterThan(width * 1.5);
  const closer = (await placeOfTrack())[2];
  await zoomOut.focus();
  await page.keyboard.press('Enter');
  await expect.poll(async () => (await placeOfTrack())[2]).toBeLessThan(closer * 0.6);

  await dialog.getByRole('heading', { name: 'Morning loop' }).tap();
  await expectStill();
});

// AC-10: the dot itself is in the unit tests.
test('shows the moment marked on a chart as a dot on the track', async ({ page, user }) => {
  await giveTiles(page);
  const { dialog, map, line } = await openTrack(page, user);
  const dot = map.locator('.track-moment');
  await expect(dot).toHaveCount(0);

  const chart = dialog.locator('app-recording-line-chart').first();
  await expect(chart.locator('svg')).toBeVisible();
  const { width } = await boxOf(chart);
  await chart.tap({ position: { x: width / 2, y: 60 } });
  await expect(dot).toBeVisible();
  const [mark, track] = [await boxOf(dot), await boxOf(line)];
  const [x, y] = [mark.x + mark.width / 2, mark.y + mark.height / 2];
  expect(x).toBeGreaterThan(track.x - 5);
  expect(x).toBeLessThan(track.x + track.width + 5);
  expect(y).toBeGreaterThan(track.y - 5);
  expect(y).toBeLessThan(track.y + track.height + 5);

  await chart.tap({ position: { x: width / 2, y: 60 } });
  await expect(dot).toHaveCount(0);
});

// AC-14
test('still shows the track when no tile comes', async ({ page, user }) => {
  const requests = await giveTiles(page, { fails: true });
  const reported: string[] = [];
  page.on('request', (request) => {
    if (new URL(request.url()).pathname === '/api/client-errors') {
      reported.push(request.postData() ?? '');
    }
  });
  const { dialog, attribution, zoomIn, zoomOut } = await openTrack(page, user);
  await expect.poll(() => requests.length).toBeGreaterThan(0);
  const asked = requests.length;
  await zoomIn.click();
  await expect.poll(() => requests.length).toBeGreaterThan(asked);

  await expect(attribution).toBeVisible();
  await expect(zoomOut).toBeVisible();
  await expect(dialog.getByRole('alert')).toHaveCount(0);
  // Closing it with tiles still on their way is no error either.
  await dialog.getByRole('button', { name: 'Close' }).click();
  await expect(dialog).toBeHidden();
  expect(reported).toEqual([]);
});

// AC-18: by its name for the track's pane, which is in no other file.
test("loads the map's code only for an activity with a track", async ({ page, user }) => {
  await giveTiles(page);
  const leafletFiles: string[] = [];
  page.on('response', async (response) => {
    if (response.request().resourceType() === 'script') {
      const code = await response.text().catch(() => '');
      if (code.includes('leaflet-overlay-pane') || code.includes('leaflet-src')) {
        leafletFiles.push(response.url());
      }
    }
  });
  await giveRecording(page);
  const dialog = await openImportedActivity(page, user);
  await expect(dialog.locator('app-recording-line-chart svg')).toHaveCount(4);
  await page.waitForLoadState('networkidle');
  expect(leafletFiles).toEqual([]);

  await dialog.getByRole('button', { name: 'Close' }).click();
  await giveRecording(page, { recording: recordingWithTrack });
  await page.getByRole('button', { name: /Morning loop/ }).click();
  await expect(dialog.locator('app-activity-map path.track-line')).toBeVisible();
  await expect.poll(() => leafletFiles.length).toBeGreaterThan(0);
});

// AC-16 and AC-6. The pictures, for the owner to look at, are in `test-results/`. A test
// per screen, as all three in one came too close to a test's time limit on CI.
for (const [device, viewport] of Object.entries({ ipadLandscape, ipadPortrait, phone })) {
  test(`fits the dialog in both themes: ${device}`, async ({ page, user }) => {
    await giveTiles(page);
    const { dialog, map, line, tiles, attribution, hint, zoomIn, zoomOut } = await openTrack(page, user);
    const chart = dialog.locator('app-recording-line-chart').first();
    await expect(chart.locator('svg')).toBeVisible();

    await page.setViewportSize(viewport);
    for (const colorScheme of ['light', 'dark'] as const) {
      await page.emulateMedia({ colorScheme });
      await expect(page.locator('html')).toHaveAttribute('data-theme', colorScheme);
      await expect.poll(() => widthOf(map)).toBeCloseTo(await widthOf(dialog.locator('dl')), 0);

      // Shown whole again in the new size.
      const frame = await boxOf(map);
      expect(frame.height).toBe(500);
      await expect
        .poll(async () => (await boxOf(line)).x + (await boxOf(line)).width)
        .toBeLessThan(frame.x + frame.width);
      expect((await boxOf(line)).x).toBeGreaterThan(frame.x);

      const over = await Promise.all([attribution, hint, zoomIn, zoomOut].map(boxOf));
      for (const [index, part] of over.entries()) {
        expect(part.x).toBeGreaterThanOrEqual(frame.x);
        expect(part.x + part.width).toBeLessThanOrEqual(frame.x + frame.width + 0.5);
        expect(part.y + part.height).toBeLessThanOrEqual(frame.y + frame.height + 0.5);
        for (const other of over.slice(index + 1)) {
          const isApart =
            part.x + part.width <= other.x ||
            other.x + other.width <= part.x ||
            part.y + part.height <= other.y ||
            other.y + other.height <= part.y;
          expect(isApart).toBe(true);
        }
      }
      // Seen, not under the map: pointers go through Leaflet's layers, so only the picture tells.
      for (const part of [attribution, hint, zoomIn, zoomOut]) {
        await expect(tiles.first()).toHaveClass(/leaflet-tile-loaded/);
        // The map is higher than what an iPad in landscape shows of the dialog at once.
        await part.scrollIntoViewIfNeeded();
        const clip = await boxOf(part);
        const shown = await page.screenshot({ clip });
        await part.evaluate((element) => (element.style.opacity = '0'));
        const without = await page.screenshot({ clip });
        await part.evaluate((element) => (element.style.opacity = ''));
        expect(shown.equals(without)).toBe(false);
      }
      const hidden = await map.evaluate((element) => {
        const widths: number[] = [];
        for (let parent: Element | null = element.parentElement; parent; parent = parent.parentElement) {
          widths.push(parent.scrollWidth - parent.clientWidth);
        }
        return Math.max(...widths);
      });
      expect(hidden).toBe(0);

      if ((await map.locator('.track-moment').count()) === 0) {
        await chart.tap({ position: { x: (await widthOf(chart)) / 2, y: 60 } });
      }
      await expect(map.locator('.track-moment')).toBeVisible();
      await map.scrollIntoViewIfNeeded();
      await page.screenshot({ path: test.info().outputPath(`${device}-${colorScheme}.png`) });
    }
  });
}
