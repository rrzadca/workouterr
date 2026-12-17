import { createRoutine, expect, findExercise, logIn, openFromSidebar, test } from './fixtures';

const phone = { width: 375, height: 667 }; // the narrowest iPhone still supported (SE)
// Held upright, then sideways.
const phoneViewports = [phone, { width: phone.height, height: phone.width }];

test('the routines page fits a phone', async ({ page, user }) => {
  await page.setViewportSize(phone);
  await logIn(page, user);
  const benchPress = await findExercise(page, 'Bench press');
  await createRoutine(page, {
    name: 'Push day',
    entries: [{ exerciseId: benchPress.id, sets: 2, restSeconds: 60, repLadder: [8, 10, 12] }],
  });
  await openFromSidebar(page, 'Routines');

  for (const viewport of phoneViewports) {
    await page.setViewportSize(viewport);
    await expect(page.getByRole('button', { name: 'New routine' })).toBeInViewport({ ratio: 1 });
    await expect(page.getByText('Archived', { exact: true })).toBeInViewport({ ratio: 1 });
    await expect(page.getByRole('button', { name: 'Start', exact: true })).toBeInViewport({ ratio: 1 });
  }
});

for (const { name, newButton } of [
  { name: 'Exercises', newButton: 'New exercise' },
  { name: 'Plans', newButton: 'New plan' },
]) {
  test(`the header of ${name} fits a phone`, async ({ page, user }) => {
    await page.setViewportSize(phone);
    await logIn(page, user);
    await openFromSidebar(page, name);

    for (const viewport of phoneViewports) {
      await page.setViewportSize(viewport);
      await expect(page.getByRole('button', { name: newButton })).toBeInViewport({ ratio: 1 });
      await expect(page.getByText('Archived', { exact: true })).toBeInViewport({ ratio: 1 });
    }
  });
}

test('the exercises on a phone show their name and muscle groups', async ({ page, user }) => {
  await page.setViewportSize(phone);
  await logIn(page, user);
  await openFromSidebar(page, 'Exercises');

  const row = page.getByRole('listitem').filter({ hasText: 'Bench press' });
  for (const viewport of phoneViewports) {
    await page.setViewportSize(viewport);
    // A name squeezed to no width counts as hidden.
    await expect(row.getByText('Bench press', { exact: true })).toBeVisible();
    await expect(row.getByText('Chest', { exact: true })).toBeVisible();
    await expect(row.getByText('Weight + reps', { exact: true })).toBeHidden();
  }
});
