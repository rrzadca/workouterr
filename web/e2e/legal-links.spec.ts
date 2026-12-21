import { expect, test } from './fixtures';

// The login page is where a visitor reaches the privacy policy and the terms (Settings links them too, after login).
for (const name of ['Privacy policy', 'Terms of service']) {
  test(`the login page links the ${name.toLowerCase()}`, async ({ page }) => {
    await page.goto('/login');

    await page.getByRole('link', { name }).click();

    await expect(page.getByRole('heading', { name, level: 1 })).toBeVisible();
  });
}
