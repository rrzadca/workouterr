import type { Page } from '@playwright/test';
import { ListExercisesResponse } from '@workouterr/api-client';
import { createRoutine, expect, findExercise, logIn, startRoutine, test, typeInto } from './fixtures';
import { hiddenWidth, scrollAllTo } from './frame';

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

// Task 114, AC-10
test('a set added in a session can be saved into the routine', async ({ page, user }) => {
  await logIn(page, user);
  const pushUp = await findExercise(page, 'Push-up');
  await createRoutine(page, { name: 'Push day', entries: [{ exerciseId: pushUp.id, sets: 2, restSeconds: 60 }] });
  await startRoutine(page, 'Push day');
  const card = page.getByRole('article', { name: 'Push-up' });
  await typeInto(card.getByRole('textbox', { name: 'Set 1, reps', exact: true }), '12');
  await card.getByRole('button', { name: 'Set', exact: true }).first().click();
  for (const number of [1, 2, 3]) {
    await card.getByRole('button', { name: `Log set ${number}` }).click();
  }
  await page.getByRole('dialog', { name: 'Push-up: note and mark' }).getByRole('button', { name: 'Done' }).click();

  const summary = page.getByRole('dialog', { name: 'All sets done' });
  const offer = summary.getByRole('checkbox', { name: 'Push-up 3 sets instead of 2' });
  await expect(offer).not.toBeChecked();
  await offer.check();
  await summary.getByRole('button', { name: 'Finish session' }).click();
  await expect(page.getByRole('heading', { name: 'Home' })).toBeVisible();

  await startRoutine(page, 'Push day');
  await expect(card.getByRole('button', { name: 'Log set 3' })).toBeVisible();
  await expect(card.getByRole('button', { name: 'Log set 4' })).toBeHidden();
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
  await startRoutine(page, 'Push day');

  // Held upright, then sideways.
  for (const viewport of [phone, { width: phone.height, height: phone.width }]) {
    await page.setViewportSize(viewport);
    await expect(page.getByRole('button', { name: 'Discard' })).toBeInViewport({ ratio: 1 });
    await expect(page.getByRole('button', { name: 'Finish session' })).toBeInViewport({ ratio: 1 });
    await expect(page.getByLabel(/^Elapsed/)).toBeHidden();
    expect(await hiddenWidth(page)).toBe(0);
    // One column either way: the exercise list is the select, not the sidebar.
    await expect(page.getByRole('combobox', { name: 'Open exercise' })).toBeVisible();
    await expect(page.getByRole('region', { name: 'Exercises' })).toBeHidden();
    // Near its right edge, where the log button once covered it: a trial click fails when something is in the way.
    const increase = page.getByRole('button', { name: 'More: Set 1, weight' });
    await increase.click({ trial: true, position: { x: 38, y: 22 } });
  }
});

// Task 97: what stays in sight in a long session, between the top bar and the footer.
test('the rest timer and the exercise list stay between the top bar and the footer', async ({ page, user }) => {
  await logIn(page, user);
  const names = await startLongSession(page);
  await page.getByRole('button', { name: 'Log set 1', exact: true }).click();
  const timer = page.getByRole('region', { name: 'Rest', exact: true });
  await expect(timer).toBeVisible();

  const { width, height } = page.viewportSize()!;
  if (width < height) {
    // AC-7: the timer, right under the bar once the page is scrolled.
    const { bar, scrolling } = await scrollAllTo(page, 'end');
    expect(scrolling[0].scrolledBy).toBeGreaterThan(0);
    await expect(timer).toBeInViewport({ ratio: 1 });
    expect((await timer.boundingBox())!.y).toBeCloseTo(bar.bottom, 0);
    return;
  }

  // AC-6: the whole sidebar, wherever the card is scrolled to.
  const sidebar = page.getByRole('complementary');
  for (const end of ['start', 'end'] as const) {
    const { bar, footer } = await scrollAllTo(page, end);
    const box = (await sidebar.boundingBox())!;
    expect(box.y).toBeGreaterThanOrEqual(bar.bottom);
    expect(box.y + box.height).toBeLessThanOrEqual(footer.top);
    await expect(sidebar.getByRole('button', { name: 'Add exercise' })).toBeInViewport({ ratio: 1 });
  }
  // `scrollAllTo` has scrolled the list to its end too.
  await expect(exerciseRow(page, names.at(-1)!)).toBeInViewport({ ratio: 0.95 });
});

// Task 97, AC-11
test('the exercise list follows the opened exercise, and the card stays', async ({ page, user }) => {
  const { width, height } = page.viewportSize()!;
  test.skip(width < height, 'In portrait the exercise list is a select.');
  await logIn(page, user);
  const names = await startLongSession(page);
  await page.getByRole('button', { name: 'Log set 1', exact: true }).click(); // a rest leaves the list less room
  await expect(page.getByRole('region', { name: 'Rest', exact: true })).toBeVisible();
  const cardTop = async () => (await page.getByRole('article').boundingBox())!.y;
  const before = await cardTop();
  await expect(exerciseRow(page, names.at(-1)!)).not.toBeInViewport();

  for (const [button, opened] of [
    ['Next exercise', names.slice(1)],
    ['Previous exercise', names.slice(0, -1).reverse()],
  ] as const) {
    for (const name of opened) {
      await page.getByRole('button', { name: button }).click();
      await expect(exerciseRow(page, name)).toHaveAttribute('aria-current', 'true');
      // Not 1: the browser rounds the scroll to whole pixels.
      await expect(exerciseRow(page, name)).toBeInViewport({ ratio: 0.95 });
      expect(await cardTop()).toBe(before);
    }
  }
});

/** Starts a session of 12 exercises with 12 sets each, more than fits on an iPad; returns their names in order. */
async function startLongSession(page: Page) {
  const exercises = ListExercisesResponse.parse(await (await page.request.get('/api/exercises')).json())
    .filter((exercise) => exercise.metrics === 'WEIGHT_REPS')
    .slice(0, 12);
  expect(exercises).toHaveLength(12);
  await createRoutine(page, {
    name: 'Long day',
    entries: exercises.map(({ id }) => ({ exerciseId: id, sets: 12, restSeconds: 600, repLadder: [8] })),
  });
  await startRoutine(page, 'Long day');
  // No history: the first set is typed in, and the others copy it.
  await typeInto(page.getByRole('textbox', { name: 'Set 1, weight', exact: true }), '40');
  await typeInto(page.getByRole('textbox', { name: 'Set 1, reps', exact: true }), '8');
  return exercises.map(({ name }) => name);
}

function exerciseRow(page: Page, name: string) {
  return page
    .getByRole('region', { name: 'Exercises' })
    .getByRole('listitem')
    .filter({ has: page.getByText(name, { exact: true }) })
    .getByRole('button');
}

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
