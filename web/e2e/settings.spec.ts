import type { Page } from '@playwright/test';
import { expandSettingsCard, expect, logIn, openFromSidebar, test } from './fixtures';

// Task 134: the cards of Settings expand and collapse, and only the preferences are expanded at first.

/** The cards' buttons, by whether each is expanded, in the page's order. */
async function expectCards(page: Page, expanded: boolean[]) {
  const buttons = page.locator('main [aria-expanded]');
  await expect(buttons).toHaveCount(expanded.length);
  await expect
    .poll(() => buttons.evaluateAll((all) => all.map((button) => button.getAttribute('aria-expanded'))))
    .toEqual(expanded.map(String));
}

// Preferences, Body details, Password, Strava, Your data. No Garmin: this account isn't connected.
const atFirst = [true, false, false, false, false];

// AC-14
test('a height is saved in the body details, which are collapsed at first', async ({ page, user }) => {
  await logIn(page, user);
  await openFromSidebar(page, 'Settings');
  await expectCards(page, atFirst);
  const details = page.locator('app-body-details-card');
  const height = details.getByLabel('Height (cm)');
  await expect(height).toBeHidden();
  await expect(page.getByRole('button', { name: 'Delete account' })).toBeVisible();
  await page.screenshot({ path: test.info().outputPath('settings-at-first.png') });

  await expandSettingsCard(details);
  await height.fill('178.5');
  const saved = page.waitForResponse(/body-details/);
  await details.getByRole('button', { name: 'Save' }).click();
  expect((await saved).ok()).toBe(true);

  await page.reload();
  await expectCards(page, atFirst);
  await expandSettingsCard(details);
  await expect(height).toHaveValue('178.5');
});

// AC-13
test('every visit starts the same, whatever was open before', async ({ page, user }) => {
  await logIn(page, user);
  await openFromSidebar(page, 'Settings');
  await page.locator('app-preferences-card').getByRole('button', { expanded: true }).click();
  await expandSettingsCard(page.locator('app-body-details-card'));
  await expandSettingsCard(page.locator('app-export-card'));
  await expectCards(page, [false, true, false, false, true]);

  await openFromSidebar(page, 'Exercises');
  await expect(page.getByText('Bench press', { exact: true })).toBeVisible();
  await openFromSidebar(page, 'Settings');

  await expectCards(page, atFirst);
});
