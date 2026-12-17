import { GetInProgressSessionResponse } from '@workouterr/api-client';
import { createRoutine, expect, findExercise, logIn, test } from './fixtures';

// The task's "done when": the app works in Polish, and `1,25` (the iPad's Polish keyboard has only the comma) is
// 1.25 kg. The texts themselves are checked by the unit tests (every key in every language).
test('in Polish the app speaks Polish and reads 1,25 as 1.25 kg', async ({ page, user }) => {
  await logIn(page, user);
  const benchPress = await findExercise(page, 'Bench press');
  await createRoutine(page, {
    name: 'Push day',
    entries: [{ exerciseId: benchPress.id, sets: 1, restSeconds: 60, repLadder: [8] }],
  });

  await page.goto('/settings');
  await page.getByRole('radio', { name: 'Polski' }).check();
  await expect(page.getByRole('heading', { name: 'Ustawienia' })).toBeVisible();

  // Saved on the account: a new load starts in Polish.
  await page.goto('/');
  await expect(page.getByRole('heading', { name: 'Start' })).toBeVisible();
  await expect(page.locator('html')).toHaveAttribute('lang', 'pl');

  await page.goto('/routines');
  await page.getByRole('listitem').filter({ hasText: 'Push day' }).getByRole('button', { name: 'Zacznij' }).click();
  const card = page.getByRole('article', { name: 'Bench press' });
  const weight = card.getByRole('textbox', { name: 'Seria 1, ciężar', exact: true });
  await weight.fill('1,25');
  await weight.press('Enter');
  const reps = card.getByRole('textbox', { name: 'Seria 1, powtórzenia', exact: true });
  await reps.fill('8');
  await reps.press('Enter');

  await expect(weight).toHaveValue('1,25');
  await expect(card.getByText('Cel: 1 × 8 @ 1,25 kg')).toBeVisible();
  // What the API stored: the number 1.25.
  await expect
    .poll(async () => {
      const response = await page.request.get('/api/sessions/in-progress');
      return response.status() === 200
        ? GetInProgressSessionResponse.parse(await response.json()).exercises[0].targetWeight
        : null;
    })
    .toBe(1.25);
});
