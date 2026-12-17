import { expect, test } from './fixtures';

// The login page's "Demo" button, end to end: a visitor lands in a demo account whose plan suggests the next routine
// and whose history prefills it (the template's squat, 60 kg × 6 on a 6 / 8 / 10 ladder, done six times, so 65 kg × 6
// now), with none of the account changes in Settings. Separate visitors and the expiry job are the API's tests.
test('the demo button logs a visitor in to a demo with a plan and recent history', async ({ page }) => {
  await page.goto('/login');

  await page.getByRole('button', { name: 'Try the demo' }).click();

  await expect(page.getByRole('heading', { name: 'Home' })).toBeVisible();
  const suggestion = page.getByRole('region', { name: 'Next in plan · Full body, three days a week' });
  await expect(suggestion.getByRole('heading', { name: 'Full body A' })).toBeVisible();
  await suggestion.getByRole('button', { name: 'Start session' }).click();
  await expect(page.getByRole('article', { name: 'Back squat' }).getByText('Target: 3 × 6 @ 65 kg')).toBeVisible();

  await page.goto('/settings');
  await expect(page.getByRole('heading', { name: 'Profile' })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Your data' })).toBeVisible();
  for (const hidden of ['Email', 'Password', 'Delete account']) {
    await expect(page.getByRole('heading', { name: hidden, exact: true })).toHaveCount(0);
  }
});
