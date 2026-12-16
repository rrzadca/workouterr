import { randomUUID } from 'node:crypto';
import { latestEmailTo } from './email';
import { e2ePassword, expect, logIn, runApiCommand, test } from './fixtures';

test('an invited person registers from the email’s link and can log in again', async ({ page }) => {
  const email = `e2e-invite-${randomUUID()}@example.com`;

  // The owner invites them with the CLI; the link arrives by email.
  runApiCommand(['invite', 'create', email]);
  const link = /https:\/\/\S+\/register\?invite=[\w-]+/.exec(await latestEmailTo(email))?.[0];
  expect(link).toBeDefined();

  await page.goto(link!);
  await expect(page.getByRole('heading', { name: 'Create your account' })).toBeVisible();
  const emailInput = page.getByLabel('Email');
  await expect(emailInput).toHaveValue(email);
  await expect(emailInput).not.toBeEditable();
  await page.getByLabel('Name').fill('Ola');
  await page.getByLabel('Password').fill(e2ePassword);
  // The terms open in a new tab, so the form keeps what was typed.
  const termsTab = page.waitForEvent('popup');
  await page.getByRole('link', { name: 'terms of service' }).click();
  await expect((await termsTab).getByRole('heading', { name: 'Terms of service', level: 1 })).toBeVisible();
  await (await termsTab).close();
  await page.getByRole('checkbox', { name: /^I accept the terms of service/ }).check();
  await page.getByRole('button', { name: 'Create account' }).click();

  // Logged in straight away.
  await expect(page.getByRole('heading', { name: 'Home' })).toBeVisible();

  // The link works once.
  await page.context().clearCookies();
  await page.goto(link!);
  await expect(page.getByRole('heading', { name: "This invite can't be used" })).toBeVisible();

  // Another time (the cookies gone, as on another device), the password chosen at registration logs in.
  await logIn(page, { email, password: e2ePassword });
});
