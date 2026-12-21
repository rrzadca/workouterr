import { expect, test } from './fixtures';

// The task's "done when": a new account from the CLI is asked once, after its first login, and its acceptance is
// stored (a reload and a second login go straight to the start page).
test('a new CLI account accepts the terms once, after its first login', async ({ page, user }) => {
  await page.goto('/login');
  await page.getByLabel('Email').fill(user.email);
  await page.getByLabel('Password').fill(user.password);
  await page.getByRole('button', { name: 'Log in' }).click();

  await expect(page.getByRole('heading', { name: 'Before you start' })).toBeVisible();
  const continueButton = page.getByRole('button', { name: 'Continue' });
  await expect(continueButton).toBeDisabled();
  await page.getByRole('checkbox', { name: /^I accept the terms/ }).check();
  await expect(continueButton).toBeDisabled();
  await page.getByRole('checkbox', { name: /^I consent/ }).check();
  await continueButton.click();
  await expect(page.getByRole('heading', { name: 'Home' })).toBeVisible();

  await page.reload();
  await expect(page.getByRole('heading', { name: 'Home' })).toBeVisible();

  // Logged out through the API (the sidebar's button differs between orientations), then in again from the login page.
  const logout = await page.request.post('/api/auth/logout', { headers: { Origin: new URL(page.url()).origin } });
  expect(logout.ok()).toBe(true);
  await page.goto('/login');
  await page.getByLabel('Email').fill(user.email);
  await page.getByLabel('Password').fill(user.password);
  await page.getByRole('button', { name: 'Log in' }).click();
  await expect(page.getByRole('heading', { name: 'Home' })).toBeVisible();
});
