import { expect, openFromSidebar, test } from './fixtures';

// The login page's "Demo" button, end to end: a visitor lands in a demo account whose plan suggests the next routine
// and whose history prefills it (the template's squat, 60 kg × 6 on a 6 / 8 / 10 ladder, done six times, so 65 kg × 6
// now), with none of the account changes in Settings. Separate visitors and the expiry job are the API's tests.
test('the demo button logs a visitor in to a demo with a plan and recent history', async ({ page }) => {
  await page.goto('/login');

  await page.getByRole('button', { name: 'Try the demo' }).click();
  // The language dialog opens with the language on screen (the browser's: English) chosen.
  await page.getByRole('dialog').getByRole('button', { name: 'Start the demo' }).click();

  await expect(page.getByRole('heading', { name: 'Home' })).toBeVisible();
  const suggestion = page.getByRole('region', { name: 'Next in plan · Full body, three days a week' });
  await expect(suggestion.getByRole('heading', { name: 'Full body A' })).toBeVisible();
  await suggestion.getByRole('button', { name: 'Start session' }).click();
  await expect(page.getByRole('article', { name: 'Back squat' }).getByText('Target: 3 × 6 @ 65 kg')).toBeVisible();

  await page.goto('/settings');
  await expect(page.getByRole('heading', { name: 'Preferences' })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Your data' })).toBeVisible();
  await expect(page.getByTestId('current-email')).toHaveCount(0);
  for (const hidden of ['Password', 'Delete account']) {
    await expect(page.getByRole('heading', { name: hidden, exact: true })).toHaveCount(0);
  }
});

// The language chosen in the demo's dialog is the demo's: the app's text, and the template's routines and plan.
test('the demo is created in the language chosen in its dialog', async ({ page }) => {
  await page.goto('/login');

  await page.getByRole('button', { name: 'Try the demo' }).click();
  const dialog = page.getByRole('dialog');
  await dialog.getByRole('radio', { name: 'Polski' }).check();
  await dialog.getByRole('button', { name: 'Start the demo' }).click();

  await expect(page.getByRole('heading', { name: 'Start', exact: true })).toBeVisible();
  const suggestion = page.getByRole('region', { name: 'Następny w planie · Całe ciało, trzy dni w tygodniu' });
  await expect(suggestion.getByRole('heading', { name: 'Całe ciało A' })).toBeVisible();
});

// Plan task 70's "done when": the template's activities are in the demo's history, read only, beside its sessions.
test('the demo has example rides and runs in its history', async ({ page }) => {
  await page.goto('/login');
  await page.getByRole('button', { name: 'Try the demo' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Start the demo' }).click();
  await expect(page.getByRole('heading', { name: 'Home' })).toBeVisible();

  await openFromSidebar(page, 'History');
  // Yesterday's session is the latest entry, so the page opens on it.
  const edit = page.getByRole('button', { name: 'Edit', exact: true });
  await expect(edit).toBeVisible();
  const list = page.getByRole('navigation', { name: 'Sessions and activities' });
  await expect(list.getByRole('button', { name: 'Evening run' })).toBeVisible();
  await page.getByRole('radio', { name: 'Activities' }).check();
  await expect(list.getByRole('button')).toHaveCount(12);

  await list.getByRole('button', { name: 'Ride by the river' }).click();
  const ride = page.getByRole('region', { name: 'Ride by the river' });
  for (const text of ['Ride', '35.8 km', '165 m', '134 bpm', '158 bpm', '830 kcal']) {
    await expect(ride.getByText(text, { exact: true })).toBeVisible();
  }
  await expect(edit).toBeHidden();
  await expect(page.getByRole('button', { name: 'Delete', exact: true })).toBeHidden();
});
