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
  await importActivityArchive(page, 'Morning loop', new Date(weekAgo.getTime() - 3_600_000));

  await openFromSidebar(page, 'Home');
  await page.getByRole('region', { name: 'This week' }).getByRole('button', { name: 'Previous week' }).click();

  const lastWeek = page.getByRole('region', { name: /^\w{3} \d+/ });
  const inEnglish = (style: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat('en', style).format(weekAgo);
  const day = lastWeek
    .getByRole('listitem')
    .filter({ hasText: inEnglish({ weekday: 'long', day: 'numeric', month: 'long' }) });
  await expect(day.getByRole('img', { name: 'Ride', exact: true })).toBeVisible();
  await expect(day.getByRole('img', { name: 'Gym session', exact: true })).toBeVisible();
  // The paragraphs are the entries' texts: nothing else is written.
  await expect(day.getByRole('paragraph')).toHaveText(['Morning loop', '34.7 km', 'Push day', '1 h 0 min']);

  await page.setViewportSize({ width: 375, height: 667 });

  await expect(day.getByRole('paragraph')).toHaveCount(0);
  const rows = lastWeek.getByRole('listitem').filter({ has: page.getByRole('paragraph') });
  await expect(rows).toHaveCount(2);
  const weekday = inEnglish({ weekday: 'short' });
  for (const [index, entry] of [
    { icon: 'Ride', texts: ['Morning loop', '34.7 km'] },
    { icon: 'Gym session', texts: ['Push day', '1 h 0 min'] },
  ].entries()) {
    const row = rows.nth(index);
    await expect(row).toContainText(weekday);
    await expect(row.getByRole('img', { name: entry.icon, exact: true })).toBeVisible();
    await expect(row.getByRole('paragraph')).toHaveText(entry.texts);
  }
});

// Plan task 64: an activity alone earns no tick.
test("leaves a day with only an imported archive's activity without a tick", async ({ page, user }) => {
  await logIn(page, user);
  await importActivityArchive(page, 'Morning loop', middayAWeekAgo());

  await openFromSidebar(page, 'Home');
  await page.getByRole('region', { name: 'This week' }).getByRole('button', { name: 'Previous week' }).click();

  const lastWeek = page.getByRole('region', { name: /^\w{3} \d+/ });
  await expect(lastWeek.getByText('Morning loop').filter({ visible: true })).toHaveCount(1);
  await expect(lastWeek.getByRole('listitem').filter({ hasText: 'session finished' })).toHaveCount(0);
});
