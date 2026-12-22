import { createRoutine, expect, findExercise, logIn, openFromSidebar, saveFinishedSession, test } from './fixtures';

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

// Strava's activities.csv in English with one ride: the columns the import keeps, the rest left out. Strava writes
// "Distance" and "Max Heart Rate" twice, first in the account's units (km), then in metres; the import reads the second.
// Built here rather than kept as a file, as a fixed date would drift into an ever earlier week.
function activityArchive(name: string, startedAt: Date) {
  // The file's dates are UTC: "Dec 19, 2026, 9:02:03 AM".
  const date = new Intl.DateTimeFormat('en-US', {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
    second: '2-digit',
    timeZone: 'UTC',
  }).format(startedAt);
  const columns: [header: string, value: string][] = [
    ['Activity ID', '1000000001'],
    ['Activity Date', date],
    ['Activity Name', name],
    ['Activity Type', 'Ride'],
    ['Elapsed Time', '5797'],
    ['Distance', '34.71'],
    ['Max Heart Rate', '166.0'],
    ['Commute', 'false'],
    ['Moving Time', '5548.0'],
    ['Distance', '34709.0'],
    ['Elevation Gain', '235.0'],
    ['Max Heart Rate', '166.0'],
    ['Average Heart Rate', '140.0'],
    ['Calories', '1073.0'],
  ];
  const row = (cells: string[]) => cells.map((cell) => `"${cell}"`).join(',');
  return `${row(columns.map(([header]) => header))}\n${row(columns.map(([, value]) => value))}\n`;
}

// Plan task 64's "done when": on the iPad, a past week shows the activities of an imported archive under their days.
test("shows an imported archive's activity under its day in last week", async ({ page, user }) => {
  await logIn(page, user);
  await openFromSidebar(page, 'Settings');
  await page.getByRole('button', { name: 'Strava' }).click();
  const weekAgo = middayAWeekAgo();
  await page.locator('input[type="file"]').setInputFiles({
    name: 'activities.csv',
    mimeType: 'text/csv',
    buffer: Buffer.from(activityArchive('Morning loop', weekAgo)),
  });
  await expect(page.getByTestId('strava-archive-last-import')).toContainText('1 new');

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
