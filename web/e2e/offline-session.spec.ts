import type { Page } from '@playwright/test';
import { GetSessionStartResponse } from '@workouterr/api-client';
import { createRoutine, expect, findExercise, logIn, startRoutine, test, typeInto } from './fixtures';

test('a session finished offline syncs once the connection is back', async ({ page, context, user }) => {
  await logIn(page, user);
  const benchPress = await findExercise(page, 'Bench press');
  const routine = await createRoutine(page, {
    name: 'Push day',
    entries: [{ exerciseId: benchPress.id, sets: 3, restSeconds: 60, repLadder: [8, 10, 12] }],
  });

  // The first set is logged online: the API holds the session in progress.
  await startRoutine(page, 'Push day');
  const card = page.getByRole('article', { name: 'Bench press' });
  await typeInto(card.getByRole('textbox', { name: 'Set 1, weight', exact: true }), '40');
  await typeInto(card.getByRole('textbox', { name: 'Set 1, reps', exact: true }), '8');
  await card.getByRole('button', { name: 'Log set 1' }).click();
  const saveStatus = page.getByRole('status').filter({ hasText: /sav/i });
  await expect(saveStatus).toHaveText('All changes saved');

  // The connection drops: the rest of the session is kept on this device.
  await context.setOffline(true);
  await expect(page.getByText('Offline', { exact: true })).toBeVisible();
  await typeInto(card.getByRole('textbox', { name: 'Set 3, weight', exact: true }), '42.5');
  await card.getByRole('button', { name: 'Log set 2' }).click();
  await card.getByRole('button', { name: 'Log set 3' }).click();
  await page.getByRole('dialog', { name: 'Bench press: note and mark' }).getByRole('button', { name: 'Done' }).click();
  await expect(page.getByRole('dialog', { name: 'All sets done' })).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(saveStatus).toHaveText('Saved on this device');

  await page.getByRole('button', { name: 'Finish session' }).click();
  const dialog = page.getByRole('dialog', { name: 'Finish the session?' });
  await expect(dialog).toContainText('Logged sets: 3 of 3.');
  await dialog.getByRole('button', { name: 'Finish session' }).click();
  await expect(page.getByRole('heading', { name: 'Home' })).toBeVisible();
  await expect(page.getByText('Session in progress')).toBeHidden();
  await expect(page.getByText('Offline', { exact: true })).toBeVisible();
  // The API hasn't seen the finish yet: no finished session to start from. (`page.request` goes past the browser's
  // offline switch.)
  expect(await previousOf(page, routine.id)).toBeNull();

  // Back online, the app sends the finished session by itself, with every set as logged.
  await context.setOffline(false);
  await expect(page.getByText('Offline', { exact: true })).toBeHidden();
  await expect
    .poll(async () => (await previousOf(page, routine.id))?.sets)
    .toEqual([
      { weight: 40, reps: 8, timeSeconds: null },
      { weight: 40, reps: 8, timeSeconds: null },
      { weight: 42.5, reps: 8, timeSeconds: null },
    ]);
});

test('a routine starts offline, from the routines kept on this device', async ({ page, context, user }) => {
  await logIn(page, user);
  const benchPress = await findExercise(page, 'Bench press');
  await createRoutine(page, {
    name: 'Push day',
    entries: [{ exerciseId: benchPress.id, sets: 1, restSeconds: 60, repLadder: [8, 10, 12] }],
  });
  const preloaded = page.waitForResponse('**/api/sessions/preload');
  await page.reload(); // the start page stored the routines for offline use before this one existed
  await (await preloaded).finished();
  await expect(page.getByRole('heading', { name: 'No active plan' })).toBeVisible();

  await context.setOffline(true);
  await startRoutine(page, 'Push day');
  await expect(page.getByRole('article', { name: 'Bench press' })).toBeVisible();
  await expect(page.getByRole('status').filter({ hasText: /sav/i })).toHaveText('Saved on this device');

  await context.setOffline(false);
  await expect(page.getByRole('status').filter({ hasText: /sav/i })).toHaveText('All changes saved');
});

// What the API's next session of the routine starts from: the last finished session's numbers, if any.
async function previousOf(page: Page, routineId: string) {
  const response = await page.request.get(`/api/sessions/start/${routineId}`);
  expect(response.ok()).toBe(true);
  return GetSessionStartResponse.parse(await response.json()).entries[0].previous;
}
