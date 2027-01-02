import type { Locator, Page } from '@playwright/test';
import {
  createRoutine,
  expect,
  findExercise,
  importActivityArchive,
  logIn,
  openFromSidebar,
  replaceActivityArchive,
  saveFinishedSession,
  test,
} from './fixtures';

// An entry's name or detail in the week card.
const entryText = '[data-part="text"]';

// On this machine's clock: the same weekday, last week.
function middayAWeekAgo() {
  const weekAgo = new Date();
  weekAgo.setDate(weekAgo.getDate() - 7);
  weekAgo.setHours(12, 0, 0, 0);
  return weekAgo;
}

// Plan task 62's "done when": on the iPad, go back to an earlier week, see its sessions and return to this week.
test('moves back to last week, shows its session, and returns to this week', async ({ page, user }) => {
  await logIn(page, user);
  const benchPress = await findExercise(page, 'Bench press');
  const routine = await createRoutine(page, {
    name: 'Push day',
    entries: [{ exerciseId: benchPress.id, sets: 1, restSeconds: 60, repLadder: [8, 10, 12] }],
  });
  await saveFinishedSession(page, routine.id, middayAWeekAgo());
  await page.reload();

  // This week: nothing done yet.
  const thisWeek = page.getByRole('region', { name: 'This week' });
  const trainedDays = (week: typeof thisWeek) => week.getByRole('listitem').filter({ hasText: 'session finished' });
  await expect(thisWeek).toBeVisible();
  await expect(trainedDays(thisWeek)).toHaveCount(0);
  await expect(thisWeek.getByRole('button', { name: 'Next week' })).toBeDisabled();

  await thisWeek.getByRole('button', { name: 'Previous week' }).click();

  // Last week, named by its range: the session under its day (or, on a narrow card, in the list under the week).
  const lastWeek = page.getByRole('region', { name: /^\w{3} \d+/ });
  await expect(lastWeek).toBeVisible();
  await expect(trainedDays(lastWeek)).toHaveCount(1);
  await expect(lastWeek.getByText('Push day').filter({ visible: true })).toHaveCount(1);
  await expect(lastWeek.getByRole('button', { name: 'Next week' })).toBeEnabled();

  await lastWeek.getByRole('button', { name: 'This week' }).click();

  await expect(thisWeek).toBeVisible();
  await expect(trainedDays(thisWeek)).toHaveCount(0);
});

// Plan tasks 64 and 67's "done when": a past week shows its sessions and an imported archive's activities, each with its
// icon, name and only its duration or distance, under their day on an iPad and in the list under the week on a phone.
test('shows a session and an imported activity in last week, on an iPad and on a phone', async ({ page, user }) => {
  await logIn(page, user);
  const weekAgo = middayAWeekAgo();
  const benchPress = await findExercise(page, 'Bench press');
  const routine = await createRoutine(page, {
    name: 'Push day',
    entries: [{ exerciseId: benchPress.id, sets: 1, restSeconds: 60, repLadder: [8, 10, 12] }],
  });
  await saveFinishedSession(page, routine.id, weekAgo);
  // An hour before the session.
  await importActivityArchive(page, [{ name: 'Morning loop', startedAt: new Date(weekAgo.getTime() - 3_600_000) }]);

  await openFromSidebar(page, 'Home');
  await page.getByRole('region', { name: 'This week' }).getByRole('button', { name: 'Previous week' }).click();

  const lastWeek = page.getByRole('region', { name: /^\w{3} \d+/ });
  const inEnglish = (style: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat('en', style).format(weekAgo);
  const day = lastWeek
    .getByRole('listitem')
    .filter({ hasText: inEnglish({ weekday: 'long', day: 'numeric', month: 'long' }) });
  await expect(day.getByRole('img', { name: 'Ride', exact: true })).toBeVisible();
  await expect(day.getByRole('img', { name: 'Gym session', exact: true })).toBeVisible();
  // The entries' texts: nothing else is written.
  await expect(day.locator(entryText)).toHaveText(['Morning loop', '34.7 km', 'Push day', '1 h 0 min']);

  await page.setViewportSize({ width: 375, height: 667 });

  await expect(day.locator(entryText).filter({ visible: true })).toHaveCount(0);
  const rows = lastWeek.getByRole('listitem').filter({ has: page.locator(entryText).filter({ visible: true }) });
  await expect(rows).toHaveCount(2);
  const weekday = inEnglish({ weekday: 'short' });
  for (const [index, entry] of [
    { icon: 'Ride', texts: ['Morning loop', '34.7 km'] },
    { icon: 'Gym session', texts: ['Push day', '1 h 0 min'] },
  ].entries()) {
    const row = rows.nth(index);
    await expect(row).toContainText(weekday);
    await expect(row.getByRole('img', { name: entry.icon, exact: true })).toBeVisible();
    await expect(row.locator(entryText)).toHaveText(entry.texts);
  }
});

// Midday on last week's Monday (0) to Sunday (6), on this machine's clock.
function middayLastWeek(daysAfterMonday: number) {
  const day = new Date();
  day.setDate(day.getDate() - ((day.getDay() + 6) % 7) - 7 + daysAfterMonday);
  day.setHours(12, 0, 0, 0);
  return day;
}

// Last week with a session on Monday, a run on Wednesday, and a session and a walk on Friday.
async function saveMarkedWeek(page: Page) {
  const benchPress = await findExercise(page, 'Bench press');
  const routine = await createRoutine(page, {
    name: 'Push day',
    entries: [{ exerciseId: benchPress.id, sets: 1, restSeconds: 60, repLadder: [8, 10, 12] }],
  });
  await saveFinishedSession(page, routine.id, middayLastWeek(0));
  await saveFinishedSession(page, routine.id, middayLastWeek(4));
  await replaceActivityArchive(page, [
    { name: 'Riverside run', sport: 'Run', startedAt: middayLastWeek(2) },
    { name: 'Evening walk', sport: 'Walk', startedAt: new Date(middayLastWeek(4).getTime() + 6 * 3_600_000) },
  ]);
}

// That week's row in the history.
function lastWeekInHistory(page: Page) {
  const monday = middayLastWeek(0);
  return page.locator(`[data-week="${Date.UTC(monday.getFullYear(), monday.getMonth(), monday.getDate())}"]`);
}

const daysOf = (week: Locator) => week.getByRole('list').first().locator('> li');
// Hidden from screen readers, which hear the day's text instead.
const circlesOf = (week: Locator) => daysOf(week).locator('.rounded-pill');

// The colours a day's circle can have, as the browser draws the theme's tokens.
function markColours(page: Page) {
  return page.evaluate(() => {
    const probe = document.body.appendChild(document.createElement('span'));
    const coloursOf = (background: string, content: string) => {
      probe.style.background = `var(${background})`;
      probe.style.color = `var(${content})`;
      const { backgroundColor, color } = getComputedStyle(probe);
      return { background: backgroundColor, content: color };
    };
    const colours = {
      session: coloursOf('--highlight', '--text-on-amber'),
      activity: coloursOf('--accent', '--text-on-accent'),
      none: coloursOf('--surface-sunken', '--text-muted'),
    };
    probe.remove();
    return colours;
  });
}

// Each circle's background, and the colour of the tick or the number in it.
function drawnColours(circles: Locator) {
  return circles.evaluateAll((elements) =>
    elements.map((element) => ({
      background: getComputedStyle(element).backgroundColor,
      content: getComputedStyle(element.querySelector('rad-icon') ?? element).color,
    })),
  );
}

// An iPad as the project holds it, and a phone, each in both themes. An account that never chose a theme follows the
// system's.
async function inEveryLook(page: Page, check: (look: string) => Promise<void>) {
  const iPad = page.viewportSize()!;
  for (const [device, viewport] of [
    ['ipad', iPad],
    ['phone', { width: 375, height: 667 }],
  ] as const) {
    await page.setViewportSize(viewport);
    for (const colorScheme of ['light', 'dark'] as const) {
      await page.emulateMedia({ colorScheme });
      await expect(page.locator('html')).toHaveAttribute('data-theme', colorScheme);
      await check(`${device}-${colorScheme}`);
    }
  }
  await page.setViewportSize(iPad);
}

// Plan task 69's "done when", with task 133's colours (AC-7): a past week marks a day with a session, one with only a run
// and one with a session and a walk, and leaves the other days their numbers, on the start page and in the history.
test('marks the days with a session and those with only an activity, in both themes', async ({ page, user }) => {
  await logIn(page, user);
  await saveMarkedWeek(page);

  const expectMarks = (week: Locator) =>
    inEveryLook(page, async () => {
      await expect(daysOf(week)).toContainText([
        ': session finished',
        '',
        ': activity recorded',
        '',
        ': session finished',
        '',
        '',
      ]);
      await expect(week.getByText('session finished')).toHaveCount(2);
      await expect(week.getByText('activity recorded')).toHaveCount(1);
      // A marked day has a tick in place of its number.
      await expect(circlesOf(week)).toHaveText(
        [0, 1, 2, 3, 4, 5, 6].map((day) => ([0, 2, 4].includes(day) ? '' : String(middayLastWeek(day).getDate()))),
      );
      await expect(circlesOf(week).locator('rad-icon')).toHaveCount(3);
      const { session, activity, none } = await markColours(page);
      expect(new Set([session.background, activity.background, none.background]).size).toBe(3);
      expect(await drawnColours(circlesOf(week))).toEqual([session, none, activity, none, session, none, none]);
      for (const name of ['Run', 'Walk']) {
        await expect(week.getByRole('img', { name, exact: true })).toBeVisible();
      }
      await expect(week.getByRole('img', { name: 'Gym session', exact: true })).toHaveCount(2);
    });

  await page.reload();
  await page.getByRole('region', { name: 'This week' }).getByRole('button', { name: 'Previous week' }).click();
  await expectMarks(page.getByRole('region', { name: /^\w{3} \d+/ }));

  await openFromSidebar(page, 'History');
  const week = lastWeekInHistory(page);
  await expectMarks(week);

  // The marks follow the filter: without the sessions, the day with both has only its walk.
  await page.getByRole('radio', { name: 'Activities', exact: true }).click();
  await expect(week.getByText('session finished')).toHaveCount(0);
  const { activity, none } = await markColours(page);
  expect(await drawnColours(circlesOf(week))).toEqual([none, none, activity, none, activity, none, none]);
});

// Task 133, AC-8: today's outline around a yellow circle and around a teal one. How well it shows is for the eye, on the
// screenshots in `test-results/`.
test("keeps today's outline apart from a session's and an activity's colour", async ({ page, user }) => {
  await logIn(page, user);
  await saveMarkedWeek(page);

  for (const { mark, dayOfWeek } of [
    { mark: 'session', dayOfWeek: 0 },
    { mark: 'activity', dayOfWeek: 2 },
  ] as const) {
    await page.clock.setFixedTime(middayLastWeek(dayOfWeek));
    for (const { name, path, week } of [
      { name: 'home', path: '/', week: page.getByRole('region', { name: 'This week' }) },
      { name: 'history', path: '/history', week: lastWeekInHistory(page) },
    ]) {
      await page.goto(path);
      await inEveryLook(page, async (look) => {
        const today = week.locator('[aria-current="date"]');
        await expect(today).toContainText(mark === 'session' ? ': session finished' : ': activity recorded');
        const circle = today.locator('.rounded-pill');
        const colours = await markColours(page);
        expect(await drawnColours(circle)).toEqual([colours[mark]]);
        await expect(circle).toHaveCSS('outline-color', colours.activity.background);
        await expect(circle).toHaveCSS('outline-style', 'solid');
        await expect(circle).toHaveCSS('outline-width', '2px');
        await expect(circle).toHaveCSS('outline-offset', '2px');
        await week.screenshot({ path: test.info().outputPath(`${name}-${mark}-${look}.png`) });
      });
    }
  }
});

// Plan task 120's "done when" (AC-14, AC-16): the week card opens a session and an activity over the start page, which
// stays on the week shown, also after the session is edited and deleted there; Back leaves the page and the dialog.
test('opens, edits and deletes entries of last week over the start page', async ({ page, user }) => {
  await logIn(page, user);
  const weekAgo = middayAWeekAgo();
  const benchPress = await findExercise(page, 'Bench press');
  const routine = await createRoutine(page, {
    name: 'Push day',
    entries: [{ exerciseId: benchPress.id, sets: 1, restSeconds: 60, repLadder: [8, 10, 12] }],
  });
  await saveFinishedSession(page, routine.id, weekAgo, [
    { exerciseId: benchPress.id, sets: [{ weight: 40, reps: 8 }] },
  ]);
  // An hour before the session.
  await importActivityArchive(page, [{ name: 'Morning loop', startedAt: new Date(weekAgo.getTime() - 3_600_000) }]);

  await openFromSidebar(page, 'Home');
  await page.getByRole('region', { name: 'This week' }).getByRole('button', { name: 'Previous week' }).click();
  const lastWeek = page.getByRole('region', { name: /^\w{3} \d+/ });
  const session = lastWeek.getByRole('button', { name: /^Gym session Push day/ });
  const activity = lastWeek.getByRole('button', { name: /^Ride Morning loop/ });
  const { width, height } = page.viewportSize()!;
  const ipad = { width, height };
  const phone = { width: 375, height: 667 };

  for (const viewport of [ipad, phone]) {
    await page.setViewportSize(viewport);
    for (const { entry, title, detail } of [
      { entry: session, title: 'Push day', detail: '40 kg × 8' },
      { entry: activity, title: 'Morning loop', detail: 'Imported from the Strava archive' },
    ]) {
      expect((await entry.boundingBox())!.height).toBeGreaterThanOrEqual(44);
      await entry.click();
      const dialog = page.getByRole('dialog', { name: title });
      await expect(dialog.getByText(detail, { exact: true })).toBeVisible();
      await expect(dialog.getByRole('heading', { name: title })).toBeFocused();
      await expect(page).toHaveURL('/');
      await dialog.getByRole('button', { name: 'Close' }).click();
      await expect(dialog).toBeHidden();
      await expect(lastWeek).toBeVisible();
      await expect(entry).toBeFocused();
    }
  }
  await page.setViewportSize(ipad);

  await session.click();
  const details = page.getByRole('dialog', { name: 'Push day' });
  await details.getByRole('button', { name: 'Edit' }).click();
  const editor = page.getByRole('dialog', { name: 'Edit session' });
  await editor.getByRole('button', { name: 'More: Set 1 of Bench press, weight' }).click();
  const finish = editor.getByLabel('Finish');
  await finish.fill((await finish.inputValue()).replace('T13:00', 'T13:30'));
  await editor.getByRole('button', { name: 'Save' }).click();
  await expect(editor).toBeHidden();
  await expect(details.getByText('42.5 kg × 8', { exact: true })).toBeVisible();
  await details.getByRole('button', { name: 'Close' }).click();
  await expect(page).toHaveURL('/');
  await expect(lastWeek).toBeVisible();
  await expect(session).toHaveAccessibleName('Gym session Push day 1 h 30 min');

  // Back, to the page the start page was opened from.
  await session.click();
  await expect(details).toBeVisible();
  await page.goBack();
  await expect(page.getByRole('heading', { name: 'Settings', exact: true })).toBeVisible();
  await expect(page.getByRole('dialog')).toHaveCount(0);

  await openFromSidebar(page, 'Home');
  await page.getByRole('region', { name: 'This week' }).getByRole('button', { name: 'Previous week' }).click();
  await session.click();
  await details.getByRole('button', { name: 'Delete' }).click();
  await page.getByRole('alertdialog').getByRole('button', { name: 'Delete' }).click();
  await expect(page.locator('rad-dialog-container')).toHaveCount(0);
  await expect(session).toHaveCount(0);
  await expect(activity).toBeVisible();
  await expect(lastWeek.getByRole('heading')).toBeFocused();
});

// Task 120, AC-15
test('keeps the title and the buttons of a long session on screen while its exercises scroll', async ({
  page,
  user,
}) => {
  await logIn(page, user);
  const benchPress = await findExercise(page, 'Bench press');
  const routine = await createRoutine(page, {
    name: 'Everything day',
    entries: [{ exerciseId: benchPress.id, sets: 1, restSeconds: 60, repLadder: [8, 10, 12] }],
  });
  const exercise = { exerciseId: benchPress.id, sets: Array.from({ length: 6 }, () => ({ weight: 42.5, reps: 8 })) };
  await saveFinishedSession(
    page,
    routine.id,
    middayAWeekAgo(),
    Array.from({ length: 14 }, () => exercise),
  );

  const { width, height } = page.viewportSize()!;
  for (const viewport of [
    { width, height },
    { width: 375, height: 667 },
  ]) {
    await page.setViewportSize(viewport);
    await page.goto('/');
    await page.getByRole('region', { name: 'This week' }).getByRole('button', { name: 'Previous week' }).click();
    await page
      .getByRole('region', { name: /^\w{3} \d+/ })
      .getByRole('button', { name: /^Gym session/ })
      .click();

    const dialog = page.getByRole('dialog', { name: 'Everything day' });
    const exercises = dialog.locator('section > ul > li');
    await expect(exercises).toHaveCount(14);
    const expectFrame = async () => {
      await expect(dialog.getByRole('heading', { name: 'Everything day' })).toBeInViewport({ ratio: 1 });
      for (const name of ['Delete', 'Edit', 'Close']) {
        const button = dialog.getByRole('button', { name });
        await expect(button).toBeInViewport({ ratio: 1 });
        expect((await button.boundingBox())!.height).toBeCloseTo(44, 0);
      }
    };
    await expectFrame();
    // Not 1: the browser's rounding to whole pixels can hide a fraction of a row.
    await expect(exercises.first()).toBeInViewport({ ratio: 0.95 });
    await expect(exercises.last()).not.toBeInViewport();

    const scrolled = await dialog.evaluate((box) => {
      const details = box.querySelector('[data-part="details"]')!;
      const openedAt = details.scrollTop;
      for (const element of [box, details]) {
        element.scrollTop = element.scrollHeight;
      }
      return {
        openedAt,
        boxScrolledBy: box.scrollTop,
        detailsScrolledBy: details.scrollTop,
        hiddenWidth: Math.max(...[box, details].map((element) => element.scrollWidth - element.clientWidth)),
      };
    });
    expect(scrolled).toMatchObject({ openedAt: 0, boxScrolledBy: 0, hiddenWidth: 0 });
    expect(scrolled.detailsScrolledBy).toBeGreaterThan(100);
    await expect(exercises.last()).toBeInViewport({ ratio: 0.95 });
    await expectFrame();
  }
});
