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

// Plan task 64's "done when": on the iPad, a past week shows the activities of an imported archive under their days.
test("shows an imported archive's activity under its day in last week", async ({ page, user }) => {
  await logIn(page, user);
  const weekAgo = middayAWeekAgo();
  await importActivityArchive(page, 'Morning loop', weekAgo);

  await openFromSidebar(page, 'Home');
  await page.getByRole('region', { name: 'This week' }).getByRole('button', { name: 'Previous week' }).click();

  const lastWeek = page.getByRole('region', { name: /^\w{3} \d+/ });
  const fullDate = new Intl.DateTimeFormat('en', { weekday: 'long', day: 'numeric', month: 'long' }).format(weekAgo);
  const day = lastWeek.getByRole('listitem').filter({ hasText: fullDate });
  for (const text of ['Morning loop', 'Ride', '34.7 km', '1 h 32 min']) {
    await expect(day.getByText(text, { exact: true })).toBeVisible();
  }
  // An activity earns no tick.
  await expect(lastWeek.getByRole('listitem').filter({ hasText: 'session finished' })).toHaveCount(0);
});
