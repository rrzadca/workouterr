import type { Page } from '@playwright/test';
import type { GarminEarlierRecordingsResponse } from '@workouterr/api-client';
import { chooseLanguage, expandSettingsCard, expect, importActivityArchive, logIn, test } from './fixtures';
import { hiddenWidth } from './frame';

// The Garmin card's maps and charts of earlier activities (task 127). No Garmin is here, so the API's answers about the
// connection are the test's own.

const phone = { width: 390, height: 844 };

/** Answers as an API with a connection would: nothing is started until the page asks for it. */
async function giveGarmin(page: Page) {
  let earlierRecordings: GarminEarlierRecordingsResponse = {
    archiveActivities: 1157,
    inGarmin: 0,
    stored: 0,
    waiting: 0,
    givenUp: 0,
    pausedUntil: null,
  };
  const answer = () => ({
    connection: {
      lastSyncedAt: '2027-01-01T12:00:00Z',
      lastSyncFailed: false,
      needsNewKey: false,
      earlierRecordings,
    },
  });
  await page.route('**/api/garmin/connection', (route) => route.fulfill({ json: answer() }));
  await page.route('**/api/garmin/earlier-recordings', async (route) => {
    expect(route.request().method()).toBe('POST');
    earlierRecordings = { ...earlierRecordings, inGarmin: 431, waiting: 431 };
    await route.fulfill({ json: answer() });
  });
  return {
    set: (changes: Partial<GarminEarlierRecordingsResponse>) => {
      earlierRecordings = { ...earlierRecordings, ...changes };
    },
  };
}

test('the button starts the earlier recordings, and the progress is there after a reload', async ({ page, user }) => {
  const garmin = await giveGarmin(page);
  await logIn(page, user);
  await importActivityArchive(page, [{ name: 'Morning loop', startedAt: new Date(2026, 5, 1, 9) }]);

  const title = page.getByRole('heading', { name: 'Maps and charts of earlier activities' });
  const start = page.getByRole('button', { name: 'Get from Garmin' });
  const bar = page.getByRole('progressbar', { name: 'Maps and charts of earlier activities' });
  await expandSettingsCard(page.locator('app-garmin-card'));
  await expect(start).toBeVisible();
  await expect(bar).toHaveCount(0);
  expect((await start.boundingBox())!.height).toBe(44);

  await start.click();
  await expect(page.getByText('0 of 431 activities have their map and charts.')).toBeVisible();
  await expect(start).toHaveCount(0);
  await expect(bar).toHaveJSProperty('value', 0);
  await expect(title).toBeFocused();

  garmin.set({ stored: 128, waiting: 300, givenUp: 3 });
  await page.reload();
  await expandSettingsCard(page.locator('app-garmin-card'));
  await expect(page.getByText('128 of 431 activities have their map and charts.')).toBeVisible();
  await expect(bar).toHaveJSProperty('value', 128);
  await expect(bar).toHaveJSProperty('max', 431);
  await expect(start).toHaveCount(0);
});

test('the progress fits in both languages and themes, on the iPad and a phone', async ({ page, user }) => {
  const garmin = await giveGarmin(page);
  await logIn(page, user);
  const iPad = page.viewportSize()!;
  const states = {
    paused: { inGarmin: 431, stored: 128, waiting: 300, givenUp: 3, pausedUntil: '2027-01-02T15:10:00Z' },
    finished: { inGarmin: 431, stored: 428, waiting: 0, givenUp: 3, pausedUntil: null },
  };

  for (const [language, settingsTitle, text] of [
    ['English', 'Settings', /of 431 activities have their map and charts/],
    ['Polski', 'Ustawienia', /^Mapę i wykresy ma \d+ z 431 aktywności/],
  ] as const) {
    await chooseLanguage(page, language, settingsTitle);
    for (const [state, recordings] of Object.entries(states)) {
      garmin.set(recordings);
      await page.reload();
      await expandSettingsCard(page.locator('app-garmin-card'));
      const progress = page.getByText(text);
      await expect(progress).toBeVisible();
      await expect(page.getByRole('progressbar')).toHaveCount(state === 'paused' ? 1 : 0);
      for (const [device, size] of Object.entries({ iPad, phone })) {
        await page.setViewportSize(size);
        for (const colorScheme of ['light', 'dark'] as const) {
          await page.emulateMedia({ colorScheme });
          await expect(page.locator('html')).toHaveAttribute('data-theme', colorScheme);
          await progress.scrollIntoViewIfNeeded();
          expect(await hiddenWidth(page)).toBe(0);
          await page
            .locator('app-garmin-card')
            .screenshot({ path: test.info().outputPath(`${language}-${state}-${device}-${colorScheme}.png`) });
        }
      }
      await page.setViewportSize(iPad);
    }
  }
});
