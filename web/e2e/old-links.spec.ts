import { expect, logIn, test } from './fixtures';

// Registration is gone (task 60): an old invite link, or the page's address typed by hand, leads into the app as any
// unknown address does. Kept until task 60 is deployed, then deleted with the other tests of the removal (task 60a).
const oldLinks = ['/register', '/register?invite=an-old-invite-token'];

for (const link of oldLinks) {
  test(`${link} opens the login page when logged out`, async ({ page }) => {
    await page.goto(link);

    await expect(page.getByRole('heading', { name: 'Log in' })).toBeVisible();
  });

  test(`${link} opens the start page when logged in`, async ({ page, user }) => {
    await logIn(page, user);

    await page.goto(link);

    await expect(page.getByRole('heading', { name: 'Home' })).toBeVisible();
  });
}
