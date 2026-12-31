import { ListActivitiesResponse, ListSessionsResponse } from '@workouterr/api-client';
import {
  createRoutine,
  expect,
  findExercise,
  importActivityArchive,
  logIn,
  openFromSidebar,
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

// Plan task 69's "done when": a past week marks a day with a session, one with only a run and one with a session and a
// walk, and leaves the other days their numbers, on an iPad and on a phone, in both themes.
test('marks the days with a session and those with only an activity, in both themes', async ({ page, user }) => {
  await logIn(page, user);
  // Midday on last week's Monday (0) to Sunday (6), on this machine's clock.
  const middayLastWeek = (daysAfterMonday: number) => {
    const day = new Date();
    day.setDate(day.getDate() - ((day.getDay() + 6) % 7) - 7 + daysAfterMonday);
    day.setHours(12, 0, 0, 0);
    return day;
  };
  const benchPress = await findExercise(page, 'Bench press');
  const routine = await createRoutine(page, {
    name: 'Push day',
    entries: [{ exerciseId: benchPress.id, sets: 1, restSeconds: 60, repLadder: [8, 10, 12] }],
  });
  await saveFinishedSession(page, routine.id, middayLastWeek(0));
  await saveFinishedSession(page, routine.id, middayLastWeek(4));
  await importActivityArchive(page, [
    { name: 'Riverside run', sport: 'Run', startedAt: middayLastWeek(2) },
    { name: 'Evening walk', sport: 'Walk', startedAt: new Date(middayLastWeek(4).getTime() + 6 * 3_600_000) },
  ]);

  await openFromSidebar(page, 'Home');
  await page.getByRole('region', { name: 'This week' }).getByRole('button', { name: 'Previous week' }).click();

  const lastWeek = page.getByRole('region', { name: /^\w{3} \d+/ });
  const days = lastWeek.getByRole('list').first().locator('> li');
  // Hidden from screen readers, which hear the day's text instead.
  const circles = days.locator('.rounded-pill');
  const { width, height } = page.viewportSize()!;
  for (const viewport of [
    { width, height },
    { width: 375, height: 667 },
  ]) {
    await page.setViewportSize(viewport);
    for (const colorScheme of ['light', 'dark'] as const) {
      // An account that never chose a theme follows the system's.
      await page.emulateMedia({ colorScheme });
      await expect(page.locator('html')).toHaveAttribute('data-theme', colorScheme);

      await expect(days).toContainText([
        ': session finished',
        '',
        ': activity recorded',
        '',
        ': session finished',
        '',
        '',
      ]);
      await expect(lastWeek.getByText('session finished')).toHaveCount(2);
      await expect(lastWeek.getByText('activity recorded')).toHaveCount(1);
      // A marked day has a tick in place of its number.
      await expect(circles).toHaveText(
        [0, 1, 2, 3, 4, 5, 6].map((day) => ([0, 2, 4].includes(day) ? '' : String(middayLastWeek(day).getDate()))),
      );
      await expect(circles.locator('rad-icon')).toHaveCount(3);
      const [session, empty, activity, , both] = await circles.evaluateAll((elements) =>
        elements.map((element) => getComputedStyle(element).backgroundColor),
      );
      expect(both).toBe(session);
      expect(new Set([session, activity, empty]).size).toBe(3);
      for (const name of ['Run', 'Walk']) {
        await expect(lastWeek.getByRole('img', { name, exact: true })).toBeVisible();
      }
      await expect(lastWeek.getByRole('img', { name: 'Gym session', exact: true })).toHaveCount(2);
    }
  }
});

// Plan task 68: History opened at an entry (a reload of its address) shows it, its list scrolled to it, on an iPad and on a
// phone.
test('opens History at a session and at an activity of last week, on an iPad and on a phone', async ({
  page,
  user,
}) => {
  await logIn(page, user);
  const weekAgo = middayAWeekAgo();
  const benchPress = await findExercise(page, 'Bench press');
  const routineOf = (name: string) =>
    createRoutine(page, {
      name,
      entries: [{ exerciseId: benchPress.id, sets: 1, restSeconds: 60, repLadder: [8, 10, 12] }],
    });
  const pushDay = await routineOf('Push day');
  await saveFinishedSession(page, pushDay.id, weekAgo);
  // An hour before the session.
  await importActivityArchive(page, [{ name: 'Morning loop', startedAt: new Date(weekAgo.getTime() - 3_600_000) }]);
  const [session] = ListSessionsResponse.parse(await (await page.request.get('/api/sessions')).json());
  const [activity] = ListActivitiesResponse.parse(await (await page.request.get('/api/activities')).json());
  // Enough later sessions that the list has to scroll to reach last week's two, all since yesterday.
  const pullDay = await routineOf('Pull day');
  for (let hoursAgo = 2; hoursAgo <= 21; hoursAgo++) {
    await saveFinishedSession(page, pullDay.id, new Date(Date.now() - hoursAgo * 3_600_000));
  }

  const list = page.getByRole('navigation', { name: 'Sessions and activities' });
  const { width, height } = page.viewportSize()!;
  for (const viewport of [
    { width, height, isPhone: false },
    { width: 375, height: 667, isPhone: true },
  ]) {
    await page.setViewportSize(viewport);

    // At its top, the list shows neither.
    await page.goto('/history');
    await expect(list.getByRole('button', { name: 'Pull day' }).first()).toBeInViewport();
    for (const name of ['Push day', 'Morning loop']) {
      await expect(list.getByRole('button', { name })).not.toBeInViewport();
    }

    for (const entry of [
      { id: session.id, title: 'Push day', detail: 'Editing or deleting a session corrects' },
      { id: activity.id, title: 'Morning loop', detail: 'Imported from the Strava archive' },
    ]) {
      await page.goto(`/history?entry=${entry.id}`);

      const row = list.getByRole('button', { name: entry.title });
      const card = page.getByRole('region', { name: entry.title });
      await expect(card.getByRole('heading', { name: entry.title })).toBeInViewport({ ratio: 1 });
      // Written whole, not cut off by the buttons beside it.
      expect(
        await card
          .getByRole('heading', { name: entry.title })
          .evaluate((title) => title.scrollWidth <= title.clientWidth),
      ).toBe(true);
      await expect(row).toHaveAttribute('aria-current', 'true');
      // Not 1: the browser rounds the scroll to whole pixels, which can hide a fraction of the last row.
      await expect(row).toBeInViewport({ ratio: 0.95 });
      await expect(card.getByText(entry.detail)).toBeVisible();
      // Only the list has moved, not the page around it.
      await expect(page.getByRole('heading', { name: 'History', exact: true })).toBeInViewport({ ratio: 1 });
      if (viewport.isPhone) {
        // As wide as the screen but for its margins, below the list.
        const [listBox, cardBox] = [(await list.boundingBox())!, (await card.boundingBox())!];
        expect(cardBox.width).toBeGreaterThan(300);
        expect(cardBox.y).toBeGreaterThanOrEqual(listBox.y + listBox.height);
      }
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
