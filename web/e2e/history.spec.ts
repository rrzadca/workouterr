import { createRoutine, expect, findExercise, logIn, openFromSidebar, startRoutine, test, typeInto } from './fixtures';

// Plan task 50's "done when": editing a past session's mark changes the next session's prefill, which the browser
// works out from its preload.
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
  await expect(trainedDay.getByText('1 set')).toBeVisible();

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
