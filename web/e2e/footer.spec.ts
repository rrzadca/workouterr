import type { Page } from '@playwright/test';
import { ListExercisesResponse } from '@workouterr/api-client';
import {
  createRoutine,
  expect,
  findExercise,
  importActivityArchive,
  logIn,
  openFromSidebar,
  saveFinishedSession,
  startRoutine,
  test,
} from './fixtures';

// Task 89: the footer with the privacy policy, the terms and the owner's name, at the end of every page.

const phone = { width: 375, height: 667 };
const phoneSideways = { width: phone.height, height: phone.width };

const footerOf = (page: Page) => page.locator('app-page-footer');
const legalNames = ['Privacy policy', 'Terms of service'];

/**
 * Where the footer is: its edges, those of what comes before it, and how far its scroller (the nearest box that scrolls,
 * else the window) can still move.
 */
function measureFooter(page: Page) {
  return footerOf(page).evaluate((footer) => {
    let scroller = footer.parentElement;
    while (scroller && !['auto', 'scroll'].includes(getComputedStyle(scroller).overflowY)) {
      scroller = scroller.parentElement;
    }
    const box = scroller ?? document.scrollingElement!;
    const { top, bottom } = footer.getBoundingClientRect();
    return {
      top,
      bottom,
      contentBottom: footer.previousElementSibling!.getBoundingClientRect().bottom,
      screenHeight: innerHeight,
      hiddenHeight: box.scrollHeight - box.clientHeight,
      wider: Math.max(
        box.scrollWidth - box.clientWidth,
        document.documentElement.scrollWidth - document.documentElement.clientWidth,
      ),
    };
  });
}

/** Scrolls the footer's scroller to its end. */
async function scrollToEnd(page: Page) {
  await footerOf(page).evaluate((footer) => footer.scrollIntoView({ block: 'end' }));
}

/** AC-7, on a page already open: at the bottom of the screen, at once on a short page, else once scrolled to its end. */
async function expectFooterAtEnd(page: Page, length: 'short' | 'long' | 'either') {
  const before = await measureFooter(page);
  if (length !== 'either') {
    expect(before.hiddenHeight > 0 ? 'long' : 'short').toBe(length);
  }
  if (before.hiddenHeight > before.bottom - before.top) {
    expect(before.top).toBeGreaterThanOrEqual(before.screenHeight);
  }
  if (before.hiddenHeight > 0) {
    await scrollToEnd(page);
  }
  const atEnd = await measureFooter(page);
  expect(Math.abs(atEnd.bottom - atEnd.screenHeight)).toBeLessThanOrEqual(1);
  expect(atEnd.contentBottom).toBeLessThanOrEqual(atEnd.top + 1);
}

// AC-6, which also shows that the links open the texts.
for (const name of legalNames) {
  test(`the login page links the ${name.toLowerCase()} once`, async ({ page }) => {
    await page.goto('/login');

    await page.getByRole('link', { name }).click();

    await expect(page.getByRole('heading', { name, level: 1 })).toBeVisible();
    // The text has both links once too.
    for (const legalName of legalNames) {
      await expect(page.getByRole('link', { name: legalName })).toHaveCount(1);
    }
  });
}

// AC-6 and AC-7
test('the footer ends the pages before login', async ({ page }) => {
  const tablet = page.viewportSize()!;
  for (const { path, onTablet, onPhone } of [
    { path: '/login', onTablet: 'short', onPhone: 'either' },
    { path: '/unreachable', onTablet: 'short', onPhone: 'short' },
    { path: '/privacy', onTablet: 'long', onPhone: 'long' },
    { path: '/terms', onTablet: 'long', onPhone: 'long' },
  ] as const) {
    for (const [viewport, length] of [
      [tablet, onTablet],
      [phone, onPhone],
    ] as const) {
      await page.setViewportSize(viewport);
      await page.goto(path);
      await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
      await expectFooterAtEnd(page, length);
    }
  }
});

// AC-6 and AC-7
test('the footer ends the pages after login', async ({ page, user }) => {
  const tablet = page.viewportSize()!;
  await logIn(page, user);
  for (const { path, title, ready, onTablet, onPhone } of [
    { path: '/routines', title: 'Routines', ready: 'No routines yet', onTablet: 'short', onPhone: 'short' },
    { path: '/exercises', title: 'Exercises', ready: 'Bench press', onTablet: 'long', onPhone: 'long' },
    { path: '/progress', title: /Progress|Charts/, ready: 'Volume', onTablet: 'either', onPhone: 'either' },
    { path: '/settings', title: 'Settings', ready: 'Delete account', onTablet: 'long', onPhone: 'long' },
  ] as const) {
    for (const [viewport, length] of [
      [tablet, onTablet],
      [phone, onPhone],
    ] as const) {
      await page.setViewportSize(viewport);
      await page.goto(path);
      await expect(page.getByRole('heading', { name: title, level: 1 })).toBeVisible();
      await expect(page.getByText(ready).first()).toBeVisible();
      await expectFooterAtEnd(page, length);
      for (const name of legalNames) {
        await expect(page.getByRole('link', { name })).toHaveCount(1);
      }
    }
  }
});

// AC-8
async function expectRoomForTouch(page: Page, legalTitle: string) {
  await expect(footerOf(page).getByRole('link', { name: legalTitle })).toBeVisible();
  const links = await footerOf(page).getByRole('link').all();
  expect(links).toHaveLength(2);
  for (const link of links) {
    expect((await link.boundingBox())!.height).toBeGreaterThanOrEqual(44);
  }
  expect((await measureFooter(page)).wider).toBeLessThanOrEqual(0);
}

for (const { language, legalTitle } of [
  { language: 'en', legalTitle: 'Privacy policy' },
  { language: 'pl', legalTitle: 'Polityka prywatności' },
]) {
  for (const theme of ['light', 'dark']) {
    test(`the footer's links fit a finger and the screen (${language}, ${theme})`, async ({ page, user }) => {
      const tablet = page.viewportSize()!;
      const viewports = [tablet, phone, phoneSideways];
      await page.goto('/login');
      await page.evaluate(
        ([language, theme]) => {
          localStorage.setItem('workouterr.language', language);
          localStorage.setItem('workouterr.theme', theme);
        },
        [language, theme],
      );
      for (const path of ['/login', '/privacy']) {
        await page.goto(path);
        await expect(page.locator('html')).toHaveAttribute('data-theme', theme);
        for (const viewport of viewports) {
          await page.setViewportSize(viewport);
          await expectRoomForTouch(page, legalTitle);
        }
      }

      // After login the account's own choices replace the device's.
      await page.evaluate(() => localStorage.clear());
      await page.setViewportSize(tablet);
      await logIn(page, user);
      const saved = await page.request.patch('/api/settings', {
        data: { language, theme },
        headers: { Origin: new URL(page.url()).origin },
      });
      expect(saved.ok()).toBe(true);
      for (const path of ['/', '/history', '/measures']) {
        await page.goto(path);
        await expect(page.locator('html')).toHaveAttribute('data-theme', theme);
        for (const viewport of viewports) {
          await page.setViewportSize(viewport);
          await expectRoomForTouch(page, legalTitle);
        }
      }
    });
  }
}

// AC-9
test('a legal page opens at its top from the other one, and Back returns to where it was left', async ({ page }) => {
  const scrolledBy = () => page.evaluate(() => scrollY);
  await page.goto('/privacy');
  await expect(page.getByRole('heading', { name: 'Privacy policy', level: 1 })).toBeVisible();
  await scrollToEnd(page);
  const left = await scrolledBy();
  expect(left).toBeGreaterThan(0);

  await footerOf(page).getByRole('link', { name: 'Terms of service' }).click();
  await expect(page.getByRole('heading', { name: 'Terms of service', level: 1 })).toBeVisible();
  await expect.poll(scrolledBy).toBe(0);

  await page.goBack();
  await expect(page.getByRole('heading', { name: 'Privacy policy', level: 1 })).toBeVisible();
  await expect.poll(async () => Math.abs((await scrolledBy()) - left)).toBeLessThanOrEqual(1);
});

// AC-12
test('the legal links leave a tick on the consent page and a value typed in the session', async ({ page, user }) => {
  async function openLegalPage(name: string) {
    const opened = page.waitForEvent('popup');
    await footerOf(page).getByRole('link', { name }).click();
    const legalPage = await opened;
    await expect(legalPage.getByRole('heading', { name, level: 1 })).toBeVisible();
    await legalPage.close();
  }
  await page.goto('/login');
  await page.getByLabel('Email').fill(user.email);
  await page.getByLabel('Password').fill(user.password);
  await page.getByRole('button', { name: 'Log in' }).click();
  const accepted = page.getByRole('checkbox', { name: /^I accept the terms/ });
  await accepted.check();
  for (const name of legalNames) {
    await openLegalPage(name);
  }
  await expect(accepted).toBeChecked();
  await page.getByRole('checkbox', { name: /^I consent/ }).check();
  await page.getByRole('button', { name: 'Continue' }).click();
  await expect(page.getByRole('heading', { name: 'Home' })).toBeVisible();

  const benchPress = await findExercise(page, 'Bench press');
  await createRoutine(page, {
    name: 'Push day',
    entries: [{ exerciseId: benchPress.id, sets: 2, restSeconds: 60, repLadder: [8, 10, 12] }],
  });
  await startRoutine(page, 'Push day');
  const weight = page.getByRole('textbox', { name: 'Set 1, weight', exact: true });
  // Not `typeInto`: the value is still being typed, without Enter.
  await weight.fill('42.5');
  for (const name of legalNames) {
    await openLegalPage(name);
  }
  await expect(page).toHaveURL(/\/session$/);
  await expect(weight).toHaveValue('42.5');
});

// AC-13
test('on History the footer stays on screen under the list and the card', async ({ page, user }) => {
  await logIn(page, user);
  const exercises = ListExercisesResponse.parse(await (await page.request.get('/api/exercises')).json())
    .filter((exercise) => exercise.metrics === 'WEIGHT_REPS')
    .slice(0, 12);
  const routine = await createRoutine(page, {
    name: 'Push day',
    entries: [{ exerciseId: exercises[0].id, sets: 1, restSeconds: 60, repLadder: [8] }],
  });
  const day = 24 * 3_600_000;
  await importActivityArchive(
    page,
    Array.from({ length: 25 }, (_, index) => ({
      name: `Ride ${index + 1}`,
      startedAt: new Date(Date.now() - (index + 3) * day),
    })),
  );
  // The latest entry, so the one on the card.
  await saveFinishedSession(
    page,
    routine.id,
    new Date(Date.now() - day),
    exercises.map(({ id }) => ({ exerciseId: id, sets: [{ weight: 40, reps: 8 }] })),
  );
  await openFromSidebar(page, 'History');
  const list = page.getByRole('navigation', { name: 'Sessions and activities' });
  const card = page.getByRole('region', { name: 'Push day' }).locator('..');
  await expect(card.getByRole('heading', { name: 'Push day' })).toBeVisible();

  const tablet = page.viewportSize()!;
  for (const viewport of [tablet, { width: tablet.height, height: tablet.width }, phone, phoneSideways]) {
    await page.setViewportSize(viewport);
    await expect(footerOf(page)).toBeInViewport({ ratio: 1 });
    const { top: footerTop } = await measureFooter(page);
    for (const scrolling of [list, card]) {
      const { bottom, height, moved } = await scrolling.evaluate((element) => {
        element.scrollTop = 0;
        element.scrollTop = element.scrollHeight;
        const box = element.getBoundingClientRect();
        return { bottom: box.bottom, height: box.height, moved: element.scrollTop };
      });
      expect(moved).toBeGreaterThan(0);
      expect(bottom).toBeLessThanOrEqual(footerTop);
      // Still usable: at least two rows of the list.
      expect(height).toBeGreaterThanOrEqual(112);
    }
    await expect(footerOf(page)).toBeInViewport({ ratio: 1 });
    await test.info().attach(`history ${viewport.width}x${viewport.height}`, {
      body: await page.screenshot(),
      contentType: 'image/png',
    });
  }
});
