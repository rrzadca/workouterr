import type { Page } from '@playwright/test';
import { createRoutine, expect, findExercise, logIn, startRoutine, test, typeInto } from './fixtures';

test('a finished session progresses the target of the next one', async ({ page, user }) => {
  await logIn(page, user);
  const benchPress = await findExercise(page, 'Bench press');
  const pushUp = await findExercise(page, 'Push-up');
  await createRoutine(page, {
    name: 'Push day',
    entries: [
      { exerciseId: benchPress.id, sets: 2, restSeconds: 60, repLadder: [8, 10, 12] },
      { exerciseId: pushUp.id, sets: 1, restSeconds: 60 },
    ],
  });
  await page.reload(); // the start page listed the routines before this one existed

  // The first session: no history, so the first set is typed in and every set copies it. One exercise shows at a time.
  await startRoutine(page, 'Push day');
  let card = page.getByRole('article', { name: 'Bench press' });
  await expect(page.getByRole('article', { name: 'Push-up' })).toBeHidden();
  await expect(card.getByText('Target: not set yet')).toBeVisible();
  await typeInto(card.getByRole('textbox', { name: 'Set 1, weight', exact: true }), '40');
  await typeInto(card.getByRole('textbox', { name: 'Set 1, reps', exact: true }), '8');
  await expect(card.getByRole('textbox', { name: 'Set 2, reps', exact: true })).toHaveValue('8');
  await expect(card.getByText('Target: 2 × 8 @ 40 kg')).toBeVisible();

  await card.getByRole('button', { name: 'Log set 1' }).click();
  await expect(page.getByRole('timer')).toBeVisible(); // logging a set starts the rest
  await card.getByRole('button', { name: 'Log set 2' }).click();

  // Logging the last set offers the note and mark: every set met the target, so increase is pre-selected.
  let noteAndMark = page.getByRole('dialog', { name: 'Bench press: note and mark' });
  await expect(noteAndMark.getByRole('radio', { name: 'Increase' })).toBeChecked();
  await noteAndMark.getByRole('textbox', { name: 'Note' }).fill('Felt light');
  await noteAndMark.getByRole('radio', { name: 'Increase' }).check();
  await noteAndMark.getByRole('button', { name: 'Done' }).click();

  // Closing it opens the exercise of the next set.
  await expect(card).toBeHidden();
  const pushUpCard = page.getByRole('article', { name: 'Push-up' });
  await typeInto(pushUpCard.getByRole('textbox', { name: 'Set 1, reps', exact: true }), '12');
  await pushUpCard.getByRole('button', { name: 'Log set 1' }).click();
  await page.getByRole('dialog', { name: 'Push-up: note and mark' }).getByRole('button', { name: 'Done' }).click();

  // No set left: the summary, which Escape closes, leaving the screen as it was.
  const summary = page.getByRole('dialog', { name: 'All sets done' });
  await expect(summary).toContainText('8 · 8 @ 40 kg');
  await expect(summary.getByRole('button', { name: 'Add exercise' })).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(summary).toBeHidden();
  await expect(pushUpCard.getByRole('button', { name: 'Undo set 1' })).toBeVisible();

  // Any exercise opens from the exercise list, and its button brings the dialog back with the mark chosen.
  await openFromExerciseList(page, 'Bench press', '1. Bench press · 2/2');
  await card.getByRole('button', { name: 'Note and mark' }).click();
  noteAndMark = page.getByRole('dialog', { name: 'Bench press: note and mark' });
  await expect(noteAndMark.getByRole('textbox', { name: 'Note' })).toHaveValue('Felt light');
  await expect(noteAndMark.getByRole('radio', { name: 'Increase' })).toBeChecked();
  await noteAndMark.getByRole('button', { name: 'Done' }).click();

  await page.getByRole('button', { name: 'Finish session' }).click();
  const dialog = page.getByRole('dialog', { name: 'Finish the session?' });
  await expect(dialog).toContainText('Logged sets: 3 of 3.');
  await dialog.getByRole('button', { name: 'Finish session' }).click();
  await expect(page.getByRole('heading', { name: 'Home' })).toBeVisible();
  await expect(page.getByText('Session in progress')).toBeHidden();

  // The next session: the rep ladder moved the target one rung up, 8 → 10 reps at the same weight.
  await startRoutine(page, 'Push day');
  card = page.getByRole('article', { name: 'Bench press' });
  await expect(card.getByText('Target: 2 × 10 @ 40 kg')).toBeVisible();
  await expect(card.getByRole('textbox', { name: 'Set 1, weight', exact: true })).toHaveValue('40');
  await expect(card.getByRole('textbox', { name: 'Set 1, reps', exact: true })).toHaveValue('10');
  await expect(card.getByText(/Previously · today/)).toBeVisible();
});

test('the session screen fits a phone', async ({ page, user }) => {
  const phone = { width: 375, height: 667 }; // the narrowest iPhone still supported (SE)
  await page.setViewportSize(phone);
  await logIn(page, user);
  const benchPress = await findExercise(page, 'Bench press');
  await createRoutine(page, {
    name: 'Push day',
    entries: [{ exerciseId: benchPress.id, sets: 2, restSeconds: 60, repLadder: [8, 10, 12] }],
  });
  await page.reload(); // the start page listed the routines before this one existed
  await startRoutine(page, 'Push day');

  // Held upright, then sideways.
  for (const viewport of [phone, { width: phone.height, height: phone.width }]) {
    await page.setViewportSize(viewport);
    await expect(page.getByRole('button', { name: 'Discard' })).toBeInViewport({ ratio: 1 });
    await expect(page.getByRole('button', { name: 'Finish session' })).toBeInViewport({ ratio: 1 });
    await expect(page.getByLabel(/^Elapsed/)).toBeHidden();
    // The page scrolls inside <main>, so that is what must not be wider than the screen.
    const overflow = await page.getByRole('main').evaluate((main) => main.scrollWidth - main.clientWidth);
    expect(overflow).toBe(0);
    // One column either way: the exercise list is the select, not the sidebar.
    await expect(page.getByRole('combobox', { name: 'Open exercise' })).toBeVisible();
    await expect(page.getByRole('region', { name: 'Exercises' })).toBeHidden();
    // Near its right edge, where the log button once covered it: a trial click fails when something is in the way.
    const increase = page.getByRole('button', { name: 'More: Set 1, weight' });
    await increase.click({ trial: true, position: { x: 50, y: 28 } });
  }
});

// The exercise list is a sidebar of rows in landscape and a select in portrait (the option shows the position and
// the sets logged).
async function openFromExerciseList(page: Page, name: string, option: string) {
  const viewport = page.viewportSize();
  if (viewport && viewport.width > viewport.height) {
    await page.getByRole('region', { name: 'Exercises' }).getByRole('button', { name }).click();
  } else {
    await page.getByRole('combobox', { name: 'Open exercise' }).click();
    await page.getByRole('option', { name: option }).click();
  }
}
