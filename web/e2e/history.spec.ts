import type { Page } from '@playwright/test';
import { ListActivitiesResponse, ListSessionsResponse } from '@workouterr/api-client';
import {
  createExercise,
  createRoutine,
  expect,
  findExercise,
  importActivityArchive,
  logIn,
  openFromSidebar,
  replaceActivityArchive,
  saveFinishedSession,
  startRoutine,
  test,
  typeInto,
} from './fixtures';
import { hiddenWidth } from './frame';

const phone = { width: 375, height: 667 };

// What scrolls on the page: the card with the weeks.
const weeksOn = (page: Page) => page.getByRole('region', { name: 'Sessions and activities' });

// Midday on this week's Monday, on this machine's clock, less so many weeks.
function mondayWeeksAgo(weeks: number) {
  const day = new Date();
  day.setDate(day.getDate() - ((day.getDay() + 6) % 7) - weeks * 7);
  day.setHours(12, 0, 0, 0);
  return day;
}

// Plan task 50's "done when": editing a past session's mark changes the next session's prefill, which the API's start
// data carries.
test("editing a past session's mark changes the next session's target", async ({ page, user }) => {
  await logIn(page, user);
  const benchPress = await findExercise(page, 'Bench press');
  await createRoutine(page, {
    name: 'Push day',
    entries: [{ exerciseId: benchPress.id, sets: 1, restSeconds: 60, repLadder: [8, 10, 12] }],
  });

  // A session on the middle rung, finished with increase (pre-selected: the set met the target): next would be 12.
  await startRoutine(page, 'Push day');
  const card = page.getByRole('article', { name: 'Bench press' });
  await typeInto(card.getByRole('textbox', { name: 'Set 1, weight', exact: true }), '40');
  await typeInto(card.getByRole('textbox', { name: 'Set 1, reps', exact: true }), '10');
  await card.getByRole('button', { name: 'Log set 1' }).click();
  const noteAndMark = page.getByRole('dialog', { name: 'Bench press: note and mark' });
  await expect(noteAndMark.getByRole('radio', { name: 'Increase' })).toBeChecked();
  await noteAndMark.getByRole('button', { name: 'Done' }).click();
  // Its only set: the summary comes up and finishes the session.
  await page.getByRole('dialog', { name: 'All sets done' }).getByRole('button', { name: 'Finish session' }).click();
  await expect(page.getByRole('heading', { name: 'Home' })).toBeVisible();
  // The start page's week shows the session on its day.
  const trainedDay = page
    .getByRole('region', { name: 'This week' })
    .getByRole('listitem')
    .filter({ hasText: 'session finished' });
  await expect(trainedDay.getByText('Push day')).toBeVisible();
  await expect(trainedDay.getByRole('img', { name: 'Gym session', exact: true })).toBeVisible();

  // The session's details in History; its editor changes the mark to decrease.
  await openFromSidebar(page, 'History');
  await weeksOn(page)
    .getByRole('button', { name: /Push day/ })
    .click();
  await page.getByRole('button', { name: 'Edit', exact: true }).click();
  const editor = page.getByRole('dialog', { name: 'Edit session' });
  await editor.getByRole('region', { name: 'Bench press' }).getByRole('radio', { name: 'Decrease' }).check();
  await editor.getByRole('button', { name: 'Save' }).click();
  await expect(editor).toBeHidden();
  // Only the toast itself: the same text also goes to a visually hidden live announcer for screen readers.
  const notifications = page.getByRole('region', { name: 'Notifications' });
  await expect(notifications.getByText("Changes saved. The next session's targets follow them.")).toBeVisible();
  await page.getByRole('button', { name: 'Close', exact: true }).click();

  // The next session moves one rung down instead: 10 → 8 reps at the same weight.
  await startRoutine(page, 'Push day');
  await expect(page.getByRole('article', { name: 'Bench press' }).getByText('Target: 1 × 8 @ 40 kg')).toBeVisible();
});

// Plan task W5's "done when": a weight and time set is logged on the session screen and edited in history.
test('a weight and time set is logged and edited in history', async ({ page, user }) => {
  await logIn(page, user);
  const farmersWalk = await createExercise(page, {
    name: "Farmer's walk",
    metrics: 'WEIGHT_TIME',
    muscleGroups: ['FOREARMS', 'CORE'],
    weightStep: 2,
    timeStepSeconds: 5,
  });
  await createRoutine(page, {
    name: 'Carry day',
    entries: [{ exerciseId: farmersWalk.id, sets: 1, restSeconds: 60, timeLadder: [30, 45, 60] }],
  });

  // The weight and time steppers set the first set, which is the target while the exercise has no history.
  await startRoutine(page, 'Carry day');
  const card = page.getByRole('article', { name: "Farmer's walk" });
  await typeInto(card.getByRole('textbox', { name: 'Set 1, weight', exact: true }), '32');
  await typeInto(card.getByRole('textbox', { name: 'Set 1, time', exact: true }), '45');
  await expect(card.getByText('Target: 1 × 45 s @ 32 kg')).toBeVisible();
  await card.getByRole('button', { name: 'Log set 1' }).click();
  const noteAndMark = page.getByRole('dialog', { name: "Farmer's walk: note and mark" });
  await expect(noteAndMark.getByRole('radio', { name: 'Increase' })).toBeChecked();
  await noteAndMark.getByRole('button', { name: 'Done' }).click();
  const summary = page.getByRole('dialog', { name: 'All sets done' });
  await expect(summary).toContainText('32 kg × 45 s');
  await summary.getByRole('button', { name: 'Finish session' }).click();
  await expect(page.getByRole('heading', { name: 'Home' })).toBeVisible();

  // History shows the set; its editor changes the set's time and the target's.
  await openFromSidebar(page, 'History');
  await weeksOn(page)
    .getByRole('button', { name: /Carry day/ })
    .click();
  await expect(page.getByText('32 kg × 45 s')).toBeVisible();
  await page.getByRole('button', { name: 'Edit', exact: true }).click();
  const editor = page.getByRole('dialog', { name: 'Edit session' });
  await typeInto(editor.getByRole('textbox', { name: "Set 1 of Farmer's walk, time", exact: true }), '1:00');
  await typeInto(editor.getByRole('textbox', { name: "Target of Farmer's walk, time", exact: true }), '1:00');
  await editor.getByRole('button', { name: 'Save' }).click();
  await expect(editor).toBeHidden();
  await expect(page.getByText('32 kg × 1:00')).toBeVisible();
  await page.getByRole('button', { name: 'Close', exact: true }).click();

  // The edited target is the ladder's top rung, so the increase adds a weight step and goes back to the bottom rung:
  // without the edit it would have moved 45 → 60 s at 32 kg.
  await startRoutine(page, 'Carry day');
  await expect(
    page.getByRole('article', { name: "Farmer's walk" }).getByText('Target: 1 × 30 s @ 34 kg'),
  ).toBeVisible();
});

// Plan task 66's "done when": an imported activity shows its details, and a session works as before.
test('an imported activity shows its details, and a session can still be edited', async ({ page, user }) => {
  await logIn(page, user);
  const benchPress = await findExercise(page, 'Bench press');
  const routine = await createRoutine(page, {
    name: 'Push day',
    entries: [{ exerciseId: benchPress.id, sets: 1, restSeconds: 60, repLadder: [8, 10, 12] }],
  });
  const daysAgo = (days: number) => new Date(Date.now() - days * 86_400_000);
  await saveFinishedSession(page, routine.id, daysAgo(3));
  await importActivityArchive(page, [
    { name: 'Morning loop', startedAt: daysAgo(2) },
    { name: 'Forest walk', startedAt: daysAgo(4), sport: 'Walk', steps: 8438 },
  ]);

  await openFromSidebar(page, 'History');
  const entries = weeksOn(page).getByRole('button');
  await expect(entries).toHaveCount(3);
  await expect(page.getByRole('dialog')).toHaveCount(0);
  const ride = page.getByRole('dialog', { name: 'Morning loop' });
  await entries.filter({ hasText: 'Morning loop' }).click();
  for (const text of ['Ride', '34.7 km', '1 h 32 min', '235 m', '140 bpm', '166 bpm', '1073 kcal']) {
    await expect(ride.getByText(text, { exact: true })).toBeVisible();
  }
  await expect(ride.getByText('Imported from the Strava archive')).toBeVisible();
  await expect(ride.getByText('Steps', { exact: true })).toBeHidden();
  await expect(ride.getByRole('button')).toHaveText(['Delete', 'Close']);
  // Task 128, AC-7: the link to Strava, never followed here.
  const ipad = page.viewportSize()!;
  for (const viewport of [ipad, { width: 375, height: 667 }]) {
    await page.setViewportSize(viewport);
    const link = ride.getByRole('link', { name: 'View on Strava (opens in a new tab)', exact: true });
    await expect(link).toBeVisible();
    await expect(link).toHaveAttribute('href', 'https://www.strava.com/activities/1000000001');
    expect((await link.boundingBox())!.height).toBeGreaterThanOrEqual(44);
    expect(await hiddenWidth(page)).toBe(0);
    // `hiddenWidth` looks inside `main`, and a dialog is outside it.
    const hiddenInDialog = await ride
      .locator('[data-part="details"]')
      .evaluate((details) => details.scrollWidth - details.clientWidth);
    expect(hiddenInDialog).toBe(0);
    await page.screenshot({ path: test.info().outputPath(`strava-link-${viewport.width}.png`) });
  }
  await page.setViewportSize(ipad);
  await ride.getByRole('button', { name: 'Close' }).click();

  // Task 100: a walk has its steps.
  await entries.filter({ hasText: 'Forest walk' }).click();
  const walk = page.getByRole('dialog', { name: 'Forest walk' });
  await expect(walk.getByText('Steps', { exact: true })).toBeVisible();
  await expect(walk.getByText('8438', { exact: true })).toBeVisible();
  await walk.getByRole('button', { name: 'Close' }).click();

  // The filter leaves the session, whose editor opens as before.
  await page.getByRole('radio', { name: 'Sessions' }).check();
  await expect(entries).toHaveCount(1);
  await entries.click();
  await page.getByRole('dialog', { name: 'Push day' }).getByRole('button', { name: 'Edit' }).click();
  await expect(page.getByRole('dialog', { name: 'Edit session' })).toBeVisible();
});

// Task 131, AC-13.
test('an imported activity is deleted from its details, and stays gone after a reload', async ({ page, user }) => {
  await logIn(page, user);
  const daysAgo = (days: number) => new Date(Date.now() - days * 86_400_000);
  await importActivityArchive(page, [
    { name: 'Morning loop', startedAt: daysAgo(2) },
    { name: 'Forest walk', startedAt: daysAgo(4), sport: 'Walk' },
  ]);
  await openFromSidebar(page, 'History');
  const entries = weeksOn(page).getByRole('button');
  await expect(entries).toHaveCount(2);

  await entries.filter({ hasText: 'Morning loop' }).click();
  await page.getByRole('dialog', { name: 'Morning loop' }).getByRole('button', { name: 'Delete' }).click();
  const question = page.getByRole('alertdialog', { name: 'Delete the activity?' });
  await expect(question).toContainText('It is deleted only from Workouterr');
  await question.getByRole('button', { name: 'Delete' }).click();

  await expect(page.getByText('Activity deleted.')).toBeVisible();
  await expect(page.locator('rad-dialog-container')).toHaveCount(0);
  await expect(entries).toHaveCount(1);
  await expect(entries).toContainText('Forest walk');
  await page.reload();
  await expect(entries).toHaveCount(1);
  await expect(entries).toContainText('Forest walk');
});

// Task 121: History as weeks.

/** The week at the top of what the card shows, under the weekdays and the month's name, and how far it is from there. */
function topWeek(page: Page) {
  return weeksOn(page).evaluate((list) => {
    const top = list.getBoundingClientRect().top + Number.parseFloat(getComputedStyle(list).scrollPaddingTop);
    const week = [...list.querySelectorAll('[data-week]')].find(
      (element) => element.getBoundingClientRect().bottom > top + 1,
    )!;
    return { monday: week.getAttribute('data-week'), offset: week.getBoundingClientRect().top - top };
  });
}

async function expectSamePlace(page: Page, place: Awaited<ReturnType<typeof topWeek>>) {
  await expect.poll(async () => (await topWeek(page)).monday).toBe(place.monday);
  // The browser scrolls by whole pixels.
  expect(Math.abs((await topWeek(page)).offset - place.offset)).toBeLessThanOrEqual(1);
}

/** Scrolls the week of this many weeks ago to 40 px above the top, so that a part of it is hidden, drawing more until then. */
async function scrollToWeek(page: Page, weeksAgo: number) {
  const monday = mondayWeeksAgo(weeksAgo);
  const week = weeksOn(page).locator(
    `[data-week="${Date.UTC(monday.getFullYear(), monday.getMonth(), monday.getDate())}"]`,
  );
  await expect(async () => {
    await weeksOn(page).evaluate((list) => (list.scrollTop = list.scrollHeight));
    await expect(week).toBeAttached({ timeout: 100 });
  }).toPass();
  await week.evaluate((element) => {
    const list = element.closest('[role="region"]')!;
    const padding = Number.parseFloat(getComputedStyle(list).scrollPaddingTop);
    list.scrollTop += element.getBoundingClientRect().top - list.getBoundingClientRect().top - padding + 40;
  });
  return week;
}

const weekly = (count: number, everyWeeks = 1) =>
  Array.from({ length: count }, (_, index) => ({
    name: `Ride ${index * everyWeeks}`,
    startedAt: mondayWeeksAgo(index * everyWeeks),
  }));

test('fills the card with weeks and adds earlier ones down to the first entry', async ({ page, user }) => {
  await logIn(page, user);
  // Every other week, so there are empty ones, for a year and a half.
  await replaceActivityArchive(page, weekly(40, 2));
  const { width, height } = page.viewportSize()!;
  const list = weeksOn(page);
  const weeks = list.locator('[data-week]');
  const measure = () => list.evaluate((element) => ({ full: element.scrollHeight, shown: element.clientHeight }));
  const expectFull = () =>
    expect
      .poll(async () => {
        const { full, shown } = await measure();
        return full / shown;
      })
      // A screen more than is shown.
      .toBeGreaterThan(1.9);

  for (const viewport of [{ width, height }, phone]) {
    await page.setViewportSize(viewport);
    await page.goto('/history');
    // AC-7
    await expect(list.getByRole('heading', { name: 'This week' })).toBeInViewport();
    await expectFull();
    expect(await weeks.count()).toBeLessThan(79);

    // AC-6
    const heightOf = async (index: number) => (await weeks.nth(index).boundingBox())!.height;
    expect(await heightOf(1)).toBeLessThan((await heightOf(0)) - 20);
    await expect(weeks.nth(1).locator('.rounded-pill')).toHaveCount(7);
    await test.info().attach(`weeks ${viewport.width}x${viewport.height}`, {
      body: await page.screenshot(),
      contentType: 'image/png',
    });

    // AC-9: more weeks come under the last without moving those on screen.
    const drawn = await weeks.count();
    await list.evaluate((element) => (element.scrollTop = element.scrollHeight - element.clientHeight - 30));
    const place = await topWeek(page);
    await expect.poll(() => weeks.count()).toBeGreaterThan(drawn);
    await expectSamePlace(page, place);

    // AC-10
    await expect(list.locator('[data-part="weekdays"]')).toBeInViewport({ ratio: 1 });
    const months = list.getByRole('heading', { level: 2 });
    const top = (await list.boundingBox())!.y + 32;
    const stuck = await months.evaluateAll(
      (headings, top) => headings.filter((heading) => Math.abs(heading.getBoundingClientRect().top - top) < 2).length,
      top,
    );
    expect(stuck).toBeGreaterThan(0);
    await expect(page.getByRole('heading', { name: 'History', exact: true })).toBeInViewport({ ratio: 1 });
    await expect(page.getByRole('radio', { name: 'Activities' })).toBeInViewport();
    await expect(page.locator('app-page-footer')).toBeInViewport({ ratio: 1 });
    expect(await hiddenWidth(page)).toBe(0);

    // AC-7: to the first entry's week, and no further.
    await expect(async () => {
      await list.evaluate((element) => (element.scrollTop = element.scrollHeight));
      await expect(list.getByRole('button', { name: /Ride 78/ })).toBeInViewport({ timeout: 100 });
    }).toPass();
    await expect(weeks).toHaveCount(79);
  }

  // AC-8: turned, without a scroll.
  await page.setViewportSize({ width: 1180, height: 820 });
  await page.goto('/history');
  await expectFull();
  await page.setViewportSize({ width: 820, height: 1180 });
  await expectFull();
});

// AC-11
test('Tab goes on to the next entry beyond a long gap', async ({ page, user }) => {
  await logIn(page, user);
  await replaceActivityArchive(page, [
    { name: 'Latest ride', startedAt: mondayWeeksAgo(0) },
    { name: 'Before the gap', startedAt: mondayWeeksAgo(30) },
    { name: 'Beyond the gap', startedAt: mondayWeeksAgo(150) },
    { name: 'First ride', startedAt: mondayWeeksAgo(300) },
  ]);
  await page.goto('/history');
  const entry = (name: string) => weeksOn(page).getByRole('button', { name });
  await entry('Latest ride').focus();
  for (const name of ['Before the gap', 'Beyond the gap', 'First ride']) {
    // The focus on the entry before scrolled to it, which draws the next weeks a moment later: a test can press Tab sooner.
    await expect(entry(name)).toBeAttached();
    // Safari's Tab goes to buttons only with Option (or a setting).
    await page.keyboard.press('Alt+Tab');
    await expect(entry(name)).toBeFocused();
    await expect(entry(name)).toBeInViewport({ ratio: 0.95 });
  }
});

// AC-14 (task 68 before it)
test('an address with an entry years old opens it, with its week behind it', async ({ page, user }) => {
  await logIn(page, user);
  const benchPress = await findExercise(page, 'Bench press');
  const routine = await createRoutine(page, {
    name: 'Push day',
    entries: [{ exerciseId: benchPress.id, sets: 1, restSeconds: 60, repLadder: [8] }],
  });
  await saveFinishedSession(page, routine.id, mondayWeeksAgo(160));
  await replaceActivityArchive(page, weekly(90, 2));
  const [session] = ListSessionsResponse.parse(await (await page.request.get('/api/sessions')).json());
  const activity = ListActivitiesResponse.parse(await (await page.request.get('/api/activities')).json()).find(
    ({ name }) => name === 'Ride 156',
  )!;

  for (const viewport of [page.viewportSize()!, phone]) {
    await page.setViewportSize(viewport);
    for (const { id, title } of [
      { id: session.id, title: 'Push day' },
      { id: activity.id, title: 'Ride 156' },
    ]) {
      await page.goto(`/history?entry=${id}`);
      const dialog = page.getByRole('dialog', { name: title });
      await expect(dialog).toBeVisible();
      // Under the dialog, so hidden from the roles.
      const entry = page.locator(`[data-entry="${id}"]`).filter({ visible: true });
      await expect(entry).toBeInViewport({ ratio: 0.95 });
      await dialog.getByRole('button', { name: 'Close' }).click();
      await expect(entry).toBeFocused();
      await expect(entry).toBeInViewport({ ratio: 0.95 });
      await expect(page).toHaveURL('/history');
      // Only the weeks have moved, not the page around them.
      await expect(page.getByRole('heading', { name: 'History', exact: true })).toBeInViewport({ ratio: 1 });
    }
  }
});

// The plan's "done when": AC-17, AC-19 and AC-30.
test('stays at an earlier week while its session is opened, edited and closed', async ({ page, user }) => {
  await logIn(page, user);
  const benchPress = await findExercise(page, 'Bench press');
  const routine = await createRoutine(page, {
    name: 'Push day',
    entries: [{ exerciseId: benchPress.id, sets: 1, restSeconds: 60, repLadder: [8, 10, 12] }],
  });
  await saveFinishedSession(page, routine.id, mondayWeeksAgo(20), [
    { exerciseId: benchPress.id, sets: [{ weight: 40, reps: 8 }] },
  ]);
  await replaceActivityArchive(page, weekly(60));

  let weight = 40;
  for (const viewport of [page.viewportSize()!, phone]) {
    await page.setViewportSize(viewport);
    await page.goto('/history');
    await expect(weeksOn(page)).toBeVisible();
    // The week above it is at the top, partly hidden.
    await scrollToWeek(page, 19);
    const place = await topWeek(page);
    const session = weeksOn(page).getByRole('button', { name: /^Gym session Push day/ });
    const details = page.getByRole('dialog', { name: 'Push day' });

    // AC-17
    await session.click();
    await expect(details.getByText(`Weight lifted: ${weight * 8} kg`)).toBeVisible();
    await details.getByRole('button', { name: 'Close' }).click();
    await expect(session).toBeFocused();
    await expectSamePlace(page, place);

    // AC-19 and AC-30
    await session.click();
    await details.getByRole('button', { name: 'Edit' }).click();
    const editor = page.getByRole('dialog', { name: 'Edit session' });
    await editor.getByRole('button', { name: 'More: Set 1 of Bench press, weight' }).click();
    weight += 2.5;
    const finish = editor.getByLabel('Finish');
    const [before, after] = weight === 42.5 ? ['T13:00', 'T13:30'] : ['T13:30', 'T13:45'];
    await finish.fill((await finish.inputValue()).replace(before, after));
    await editor.getByRole('button', { name: 'Save' }).click();
    await expect(editor).toBeHidden();
    await expect(details.getByText(`Weight lifted: ${weight * 8} kg`)).toBeVisible();
    await details.getByRole('button', { name: 'Close' }).click();
    await expect(session).toHaveAccessibleName(`Gym session Push day 1 h ${after.slice(-2)} min`);
    await expect(session).toBeFocused();
    await expectSamePlace(page, place);
  }
});

// AC-24, and AC-28's place
test('keeps the week on screen when the filter changes and when a new week begins', async ({ page, user }) => {
  await logIn(page, user);
  const benchPress = await findExercise(page, 'Bench press');
  const routine = await createRoutine(page, {
    name: 'Push day',
    entries: [{ exerciseId: benchPress.id, sets: 1, restSeconds: 60, repLadder: [8] }],
  });
  for (const weeksAgo of [0, 3, 25]) {
    await saveFinishedSession(page, routine.id, mondayWeeksAgo(weeksAgo));
  }
  await replaceActivityArchive(page, weekly(60));
  await page.goto('/history');
  const filterBy = (name: string) => page.getByRole('radio', { name, exact: true }).check();
  const weeks = weeksOn(page).locator('[data-week]');

  // The weeks above lose their entries, so all of them get lower.
  await scrollToWeek(page, 8);
  const place = await topWeek(page);
  await filterBy('Sessions');
  await expect(weeks).toHaveCount(26);
  expect((await topWeek(page)).monday).toBe(place.monday);
  await filterBy('All');
  await expect(weeksOn(page).getByRole('button', { name: /Ride 8 / })).toBeInViewport();
  expect((await topWeek(page)).monday).toBe(place.monday);

  // The sessions start later than the week on screen: their last week.
  await scrollToWeek(page, 45);
  await filterBy('Sessions');
  await expect(weeks).toHaveCount(26);
  await expect(weeks.last()).toBeInViewport({ ratio: 0.95 });
  await filterBy('All');

  await scrollToWeek(page, 8);
  const beforeNewWeek = await topWeek(page);
  const nextMonday = mondayWeeksAgo(-1);
  await page.clock.setFixedTime(nextMonday);
  await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
  const monday = Date.UTC(nextMonday.getFullYear(), nextMonday.getMonth(), nextMonday.getDate());
  await expect(weeksOn(page).locator(`[data-week="${monday}"]`)).toBeAttached();
  await expectSamePlace(page, beforeNewWeek);
});
