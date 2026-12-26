import {
  createExercise,
  createRoutine,
  expect,
  findExercise,
  importActivityArchive,
  logIn,
  openFromSidebar,
  saveFinishedSession,
  startRoutine,
  test,
  typeInto,
} from './fixtures';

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

  // History shows the latest session; its editor changes the mark to decrease.
  await openFromSidebar(page, 'History');
  await expect(page.getByRole('heading', { name: 'History' })).toBeVisible();
  await page.getByRole('button', { name: 'Edit', exact: true }).click();
  const editor = page.getByRole('dialog', { name: 'Edit session' });
  await editor.getByRole('region', { name: 'Bench press' }).getByRole('radio', { name: 'Decrease' }).check();
  await editor.getByRole('button', { name: 'Save' }).click();
  await expect(editor).toBeHidden();
  // Only the toast itself: the same text also goes to a visually hidden live announcer for screen readers.
  const notifications = page.getByRole('region', { name: 'Notifications' });
  await expect(notifications.getByText("Changes saved. The next session's targets follow them.")).toBeVisible();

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
  await expect(page.getByText('32 kg × 45 s')).toBeVisible();
  await page.getByRole('button', { name: 'Edit', exact: true }).click();
  const editor = page.getByRole('dialog', { name: 'Edit session' });
  await typeInto(editor.getByRole('textbox', { name: "Set 1 of Farmer's walk, time", exact: true }), '1:00');
  await typeInto(editor.getByRole('textbox', { name: "Target of Farmer's walk, time", exact: true }), '1:00');
  await editor.getByRole('button', { name: 'Save' }).click();
  await expect(editor).toBeHidden();
  await expect(page.getByText('32 kg × 1:00')).toBeVisible();

  // The edited target is the ladder's top rung, so the increase adds a weight step and goes back to the bottom rung:
  // without the edit it would have moved 45 → 60 s at 32 kg.
  await startRoutine(page, 'Carry day');
  await expect(
    page.getByRole('article', { name: "Farmer's walk" }).getByText('Target: 1 × 30 s @ 34 kg'),
  ).toBeVisible();
});

// Plan task 66's "done when": an imported activity's details are read only, and a session works as before.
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

  // The ride is the latest entry, so the page opens on it; picking the session and the ride again shows each.
  await openFromSidebar(page, 'History');
  const list = page.getByRole('navigation', { name: 'Sessions and activities' });
  await expect(list.getByRole('button')).toHaveCount(3);
  const ride = page.getByRole('region', { name: 'Morning loop' });
  const session = page.getByRole('region', { name: 'Push day' });
  const edit = page.getByRole('button', { name: 'Edit', exact: true });
  await list.getByRole('button', { name: 'Push day' }).click();
  await expect(session).toBeVisible();
  await expect(ride).toBeHidden();

  await list.getByRole('button', { name: 'Morning loop' }).click();
  for (const text of ['Ride', '34.7 km', '1 h 32 min', '235 m', '140 bpm', '166 bpm', '1073 kcal']) {
    await expect(ride.getByText(text, { exact: true })).toBeVisible();
  }
  await expect(ride.getByText('Imported from the Strava archive')).toBeVisible();
  await expect(ride.getByText('Steps', { exact: true })).toBeHidden();
  await expect(edit).toBeHidden();
  await expect(page.getByRole('button', { name: 'Delete', exact: true })).toBeHidden();

  // Task 100: a walk has its steps.
  await list.getByRole('button', { name: 'Forest walk' }).click();
  const walk = page.getByRole('region', { name: 'Forest walk' });
  await expect(walk.getByText('Steps', { exact: true })).toBeVisible();
  await expect(walk.getByText('8438', { exact: true })).toBeVisible();

  // The filter leaves the session, whose editor opens as before.
  await page.getByRole('radio', { name: 'Sessions' }).check();
  await expect(list.getByRole('button')).toHaveCount(1);
  await expect(session).toBeVisible();
  await edit.click();
  await expect(page.getByRole('dialog', { name: 'Edit session' })).toBeVisible();
});
