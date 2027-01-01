import type { Page } from '@playwright/test';
import { CreatePlanResponse } from '@workouterr/api-client';
import { createRoutine, expect, findExercise, logIn, saveFinishedSession, test } from './fixtures';

// The next training in a dialog over the start page (task 122).

/** Makes a plan of this one routine the active one, through the API with the login the page holds. */
async function makeActivePlan(page: Page, routineId: string) {
  // The API's CSRF guard wants the app's own Origin, which a browser sends by itself.
  const headers = { Origin: new URL(page.url()).origin };
  const created = await page.request.post('/api/plans', {
    headers,
    data: { name: 'Strength', entries: [{ routineId }] },
  });
  expect(created.ok()).toBe(true);
  const planId = CreatePlanResponse.parse(await created.json()).id;
  expect((await page.request.put('/api/plans/active', { headers, data: { planId } })).ok()).toBe(true);
}

// AC-15, the plan task's "done when"
test('shows the next training, and starts it with the same targets', async ({ page, user }) => {
  await logIn(page, user);
  const benchPress = await findExercise(page, 'Bench press');
  const pushUp = await findExercise(page, 'Push-up');
  const routine = await createRoutine(page, {
    name: 'Push day',
    entries: [
      { exerciseId: benchPress.id, sets: 3, restSeconds: 60, repLadder: [8, 10, 12] },
      { exerciseId: pushUp.id, sets: 2, restSeconds: 60 },
    ],
  });
  await saveFinishedSession(page, routine.id, new Date(Date.now() - 2 * 24 * 3_600_000), [
    { exerciseId: benchPress.id, sets: [{ weight: 41.25, reps: 8 }] },
  ]);
  await makeActivePlan(page, routine.id);
  await page.goto('/');

  const details = page.getByRole('button', { name: 'Details', exact: true });
  await details.click();
  const dialog = page.getByRole('dialog', { name: 'Push day' });
  await expect(dialog.getByRole('listitem')).toHaveText([
    /Bench press\s*3 × 8 @ 41.25 kg/,
    /Push-up\s*2 sets · no target yet/,
  ]);
  await expect(dialog.getByText('Next in plan · Strength')).toBeVisible();
  await expect(dialog.getByText('Planned weight: 990 kg')).toBeVisible();
  await expect(dialog.getByRole('heading', { name: 'Push day' })).toBeFocused();

  // Looking saves nothing, and closing returns to where it was opened from.
  await dialog.getByRole('button', { name: 'Close' }).click();
  await expect(dialog).toBeHidden();
  await expect(details).toBeFocused();
  await expect(page).toHaveURL('/');
  expect((await page.request.get('/api/sessions/in-progress')).status()).toBe(204);

  await details.click();
  await dialog.getByRole('button', { name: 'Start session' }).click();
  await expect(page).toHaveURL(/\/session$/);
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await expect(page.getByRole('article', { name: 'Bench press' })).toContainText('3 × 8 @ 41.25 kg');
  await page.getByRole('button', { name: 'Next exercise' }).click();
  await expect(page.getByRole('article', { name: 'Push-up' })).toContainText('Target: not set yet');
});

// AC-13
test('keeps the title and the buttons of a long training on screen while its exercises scroll', async ({
  page,
  user,
}) => {
  await logIn(page, user);
  const benchPress = await findExercise(page, 'Bench press');
  const entry = { exerciseId: benchPress.id, sets: 3, restSeconds: 60, repLadder: [8, 10, 12] };
  const routine = await createRoutine(page, {
    name: 'Everything day',
    entries: Array.from({ length: 20 }, () => entry),
  });
  await makeActivePlan(page, routine.id);

  const { width, height } = page.viewportSize()!;
  for (const viewport of [
    { width, height },
    { width: 375, height: 667 },
  ]) {
    await page.setViewportSize(viewport);
    await page.goto('/');
    await page.getByRole('button', { name: 'Details', exact: true }).click();

    const dialog = page.getByRole('dialog', { name: 'Everything day' });
    const exercises = dialog.getByRole('listitem');
    await expect(exercises).toHaveCount(20);
    const expectFrame = async () => {
      await expect(dialog.getByRole('heading', { name: 'Everything day' })).toBeInViewport({ ratio: 1 });
      for (const name of ['Start session', 'Close']) {
        await expect(dialog.getByRole('button', { name })).toBeInViewport({ ratio: 1 });
      }
    };
    await expectFrame();
    // Not 1: the browser's rounding to whole pixels can hide a fraction of a row.
    await expect(exercises.first()).toBeInViewport({ ratio: 0.95 });
    await expect(exercises.last()).not.toBeInViewport();

    const scrolled = await dialog.evaluate((box) => {
      const details = box.querySelector('[data-part="details"]')!;
      const openedAt = details.scrollTop;
      for (const element of [box, details]) {
        element.scrollTop = element.scrollHeight;
      }
      return {
        openedAt,
        boxScrolledBy: box.scrollTop,
        detailsScrolledBy: details.scrollTop,
        hiddenWidth: Math.max(...[box, details].map((element) => element.scrollWidth - element.clientWidth)),
      };
    });
    expect(scrolled).toMatchObject({ openedAt: 0, boxScrolledBy: 0, hiddenWidth: 0 });
    expect(scrolled.detailsScrolledBy).toBeGreaterThan(100);
    await expect(exercises.last()).toBeInViewport({ ratio: 0.95 });
    await expectFrame();
  }
});
