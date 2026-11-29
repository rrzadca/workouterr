import type { Locator, Page } from '@playwright/test';
import { createRoutine, expect, findExercise, logIn, test } from './fixtures';

test('a finished session progresses the target of the next one', async ({ page, user }) => {
  await logIn(page, user);
  const benchPress = await findExercise(page, 'Bench press');
  await createRoutine(page, {
    name: 'Push day',
    entries: [{ exerciseId: benchPress.id, sets: 2, restSeconds: 60, repLadder: [8, 10, 12] }],
  });
  await page.reload(); // the start page listed the routines before this one existed

  // The first session: no history, so the target is typed in and every set copies it.
  await startRoutine(page, 'Push day');
  let card = page.getByRole('article', { name: 'Bench press' });
  await expect(card.getByText('Target: not set yet')).toBeVisible();
  await typeInto(card.getByRole('textbox', { name: 'Target, weight', exact: true }), '40');
  await typeInto(card.getByRole('textbox', { name: 'Target, reps', exact: true }), '8');
  await expect(card.getByRole('textbox', { name: 'Set 2, reps', exact: true })).toHaveValue('8');

  await card.getByRole('button', { name: 'Log set 1' }).click();
  await expect(page.getByRole('timer')).toBeVisible(); // logging a set starts the rest
  await card.getByRole('button', { name: 'Log set 2' }).click();
  await expect(card.getByRole('button', { name: 'Undo set 2' })).toBeVisible();

  // Every set met the target, so increase is pre-selected.
  await expect(card.getByRole('radio', { name: 'Increase' })).toBeChecked();

  await page.getByRole('button', { name: 'Finish session' }).click();
  const dialog = page.getByRole('dialog', { name: 'Finish the session?' });
  await expect(dialog).toContainText('Logged sets: 2 of 2.');
  await dialog.getByRole('button', { name: 'Finish session' }).click();
  await expect(page.getByRole('heading', { name: 'Home' })).toBeVisible();
  await expect(page.getByText('Session in progress')).toBeHidden();

  // The next session: the rep ladder moved the target one rung up, 8 → 10 reps at the same weight.
  await startRoutine(page, 'Push day');
  card = page.getByRole('article', { name: 'Bench press' });
  await expect(card.getByRole('textbox', { name: 'Target, weight', exact: true })).toHaveValue('40');
  await expect(card.getByRole('textbox', { name: 'Target, reps', exact: true })).toHaveValue('10');
  await expect(card.getByRole('textbox', { name: 'Set 1, reps', exact: true })).toHaveValue('10');
  await expect(card.getByText(/Previously · today/)).toBeVisible();
});

async function startRoutine(page: Page, name: string) {
  await page.getByRole('listitem').filter({ hasText: name }).getByRole('button', { name: 'Start' }).click();
  await expect(page).toHaveURL(/\/session$/);
}

// The steppers read a typed value on Enter or when the field loses focus.
async function typeInto(field: Locator, value: string) {
  await field.fill(value);
  await field.press('Enter');
}
