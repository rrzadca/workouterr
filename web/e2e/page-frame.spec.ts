import type { Page } from '@playwright/test';
import type { AddBodyMeasuresRequest, AddBodyWeightRequest, AddFtpResultRequest } from '@workouterr/api-client';
import {
  createRoutine,
  expect,
  findExercise,
  logIn,
  openFromSidebar,
  replaceActivityArchive,
  startRoutine,
  test,
} from './fixtures';
import { scrollAllTo } from './frame';

// Task 97: on every page after login the top bar and the footer stay on screen, and only what is between them scrolls.

const pages = [
  { path: '/', ready: 'Ride 1' },
  { path: '/session', ready: 'Bench press' },
  { path: '/history', ready: 'Ride 1' },
  { path: '/progress', ready: 'km' },
  { path: '/measures', ready: '265 W' },
  { path: '/exercises', ready: 'Bench press' },
  { path: '/routines', ready: 'Routine 1' },
  { path: '/plans', ready: 'Plan 1' },
  { path: '/settings', ready: 'Strava' },
];

// AC-1 and AC-2
for (const { language, theme } of [
  { language: 'en', theme: 'light' },
  { language: 'pl', theme: 'dark' },
]) {
  test(`the top bar and the footer stay while every page scrolls (${language}, ${theme})`, async ({ page, user }) => {
    await logIn(page, user);
    await fillEveryPage(page);
    const saved = await page.request.patch('/api/settings', { data: { language, theme }, headers: originOf(page) });
    expect(saved.ok()).toBe(true);

    for (const { path, ready } of pages) {
      await test.step(path, async () => {
        const pictureName = path.slice(1) || 'home';
        await page.goto(path);
        await expect(page.locator('html')).toHaveAttribute('data-theme', theme);
        await expect(page.locator('html')).toHaveAttribute('lang', language);
        await expect(page.locator('main').getByText(ready).filter({ visible: true }).first()).toBeVisible();
        // The data comes in parts: wait until the page is as long as the test needs.
        await expect.poll(async () => (await scrollAllTo(page, 'start')).scrolling.length).toBeGreaterThan(0);

        const start = await scrollAllTo(page, 'start');
        await attachPicture(page, `${pictureName}-start`);
        const end = await scrollAllTo(page, 'end');
        await attachPicture(page, `${pictureName}-end`);

        for (const { bar, footer, screenHeight, scrolling } of [start, end]) {
          expect(bar.top).toBeCloseTo(0, 0);
          expect(footer.bottom).toBeCloseTo(screenHeight, 0);
          for (const box of scrolling) {
            expect(box.holdsBar).toBe(false);
            expect(box.top).toBeGreaterThanOrEqual(bar.bottom - 0.5);
            expect(box.bottom).toBeLessThanOrEqual(footer.top + 0.5);
          }
        }
        expect(end.bar).toEqual(start.bar);
        expect(end.footer).toEqual(start.footer);
        for (const box of start.scrolling) {
          expect(box.contentTop).toBeGreaterThanOrEqual(start.bar.bottom - 0.5);
        }
        for (const box of end.scrolling) {
          expect(box.scrolledBy).toBeGreaterThan(0);
          // The browser scrolls by whole pixels.
          expect(box.contentBottom).toBeLessThanOrEqual(end.footer.top + 1);
        }
        await expect(page.locator('app-page-footer')).toHaveCount(1);
      });
    }
  });
}

// AC-3
test('on a short page the footer is at the bottom of the screen and nothing scrolls', async ({ page, user }) => {
  await logIn(page, user);
  await openFromSidebar(page, 'Routines');
  await expect(page.getByText('No routines yet')).toBeVisible();

  const { bar, footer, screenHeight, scrolling } = await scrollAllTo(page, 'end');

  expect(bar.top).toBeCloseTo(0, 0);
  expect(footer.bottom).toBeCloseTo(screenHeight, 0);
  expect(scrolling).toEqual([]);
});

// AC-5
test('a page opens at its top from one scrolled down, and with Back', async ({ page, user }) => {
  const scrolledBy = () =>
    page.locator('main').evaluate((main) => {
      return Math.max(...[main, ...main.querySelectorAll('*')].map((element) => element.scrollTop));
    });
  await logIn(page, user);
  await openFromSidebar(page, 'Exercises');
  await expect(page.getByText('Bench press', { exact: true })).toBeVisible();
  await scrollAllTo(page, 'end');
  expect(await scrolledBy()).toBeGreaterThan(0);

  await openFromSidebar(page, 'Settings');
  await expect(page.getByText('Delete account').first()).toBeVisible();
  expect(await scrolledBy()).toBe(0);
  await scrollAllTo(page, 'end');
  expect(await scrolledBy()).toBeGreaterThan(0);

  await page.goBack();
  await expect(page.getByText('Bench press', { exact: true })).toBeVisible();
  expect(await scrolledBy()).toBe(0);
});

// The API's CSRF guard wants the app's own Origin, which a browser sends by itself.
function originOf(page: Page) {
  return { Origin: new URL(page.url()).origin };
}

async function post(page: Page, path: string, data: object): Promise<unknown> {
  const response = await page.request.post(path, { data, headers: originOf(page) });
  expect(response.ok()).toBe(true);
  return response.json();
}

/** Gives every page after login more than fits on an iPad held upright, and leaves a session in progress. */
async function fillEveryPage(page: Page) {
  const benchPress = await findExercise(page, 'Bench press');
  const entry = { exerciseId: benchPress.id, sets: 12, restSeconds: 60, repLadder: [8] };
  for (let number = 16; number >= 1; number--) {
    const routine = await createRoutine(page, { name: `Routine ${number}`, entries: [entry] });
    await post(page, '/api/plans', { name: `Plan ${number}`, entries: [{ routineId: routine.id }] });
  }
  // All within the last minute, so on one day of the start page's week.
  await replaceActivityArchive(
    page,
    Array.from({ length: 30 }, (_, index) => ({
      name: `${index % 2 ? 'Run' : 'Ride'} ${index + 1}`,
      sport: index % 2 ? 'Run' : 'Ride',
      startedAt: new Date(Date.now() - (index + 1) * 1000),
    })),
  );
  const date = new Date().toISOString().slice(0, 10);
  await post(page, '/api/body/weights', { date, weightKg: 82.5 } satisfies AddBodyWeightRequest);
  await post(page, '/api/body/measures', { date, chestCm: 103.5, waistCm: 86 } satisfies AddBodyMeasuresRequest);
  await post(page, '/api/body/ftp', { date, watts: 265, weightKg: 82.5 } satisfies AddFtpResultRequest);

  await startRoutine(page, 'Routine 16');
  await expect
    .poll(async () => (await page.request.get('/api/sessions/in-progress')).status(), { message: 'session saved' })
    .toBe(200);
}

// For the owner to look at. The pictures are in `test-results/`.
async function attachPicture(page: Page, name: string) {
  const path = test.info().outputPath(`${name}.png`);
  await page.screenshot({ path });
  await test.info().attach(name, { path, contentType: 'image/png' });
}
