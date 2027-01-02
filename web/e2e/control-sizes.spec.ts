import type { Page } from '@playwright/test';
import {
  type AddBodyMeasuresRequest,
  type AddBodyWeightRequest,
  type AddFtpResultRequest,
  CreatePlanResponse,
  type GarminStatusResponse,
  type ExerciseResponse,
  GetInProgressSessionResponse,
  ListExercisesResponse,
  type RoutineResponse,
  type SessionExerciseRequest,
  type SessionRequest,
} from '@workouterr/api-client';
import { randomUUID } from 'node:crypto';
import englishTexts from '../projects/workouterr/public/i18n/en.json';
import polishTexts from '../projects/workouterr/public/i18n/pl.json';
import { appUrl } from './email';
import { createRoutine, expect, logIn, replaceActivityArchive, saveFinishedSession, test } from './fixtures';

// Task 98: every button, input of one line and select is 44 px high, except on the login page. Nothing here names the
// controls of a page: all that are visible are measured, so a new one is covered too. The iPad is held as the Playwright
// project says; the pictures for the owner to look at are in `test-results/`, English in light and Polish in dark.

const phone = { width: 375, height: 667 }; // the narrowest iPhone still supported (SE)
const controlHeight = 44;
const inputFontSize = 17; // Safari zooms into a focused input with text under 16 px
const looks = [
  { language: 'en', theme: 'light' },
  { language: 'pl', theme: 'dark' },
] as const;
type Look = (typeof looks)[number];
type Language = Look['language'];

const minute = 60_000;
const day = 24 * 60 * minute;

for (const look of looks) {
  const { language } = look;
  const t = translatorOf(language);

  // AC-5
  test(`the login page keeps its sizes (${language})`, async ({ page }) => {
    await useDeviceLook(page, look);
    await page.goto('/login');
    await expect(page.getByRole('button', { name: t('login.submit'), exact: true })).toBeVisible();

    await onEveryViewport(page, 'login', async () => {
      const heights = (await visibleControls(page)).map(({ kind, name, height }) => [kind, name, Math.round(height)]);
      expect(heights).toEqual([
        ['button', t('login.submit'), 64],
        ['button', t('login.demo'), 56],
        ['input', 'email', 56],
        ['input', 'password', 56],
      ]);
    });
  });

  // AC-4 and AC-6
  test(`the controls outside the shell are 44 px high (${language})`, async ({ page, user }) => {
    const button = buttonsOf(page, language);
    await useDeviceLook(page, look);

    await page.goto('/login');
    await button('login.demo').click();
    await expectHeading(page, t('login.demoLanguage.title'));
    await expectLowControls(page, 'demo-language', '[role="dialog"]'); // the login page behind it keeps its sizes

    await page.goto('/forgot-password');
    await expectHeading(page, t('passwordReset.forgotTitle'));
    await expectLowControls(page, 'forgot-password');

    // The API's answers are made up here: only what the page shows after them matters.
    await page.route('**/api/auth/reset-password', (route) => route.fulfill({ status: 204 }));
    await page.goto(`/reset-password?user=${randomUUID()}&token=something`);
    await expectHeading(page, t('passwordReset.resetTitle'));
    await expectLowControls(page, 'reset-password');
    await page.locator('input[type="password"]').fill('a-new-password-not-secret');
    await button('passwordReset.submit').click();
    await expectHeading(page, t('passwordReset.doneTitle'));
    await expectLowControls(page, 'reset-password-done');

    await page.goto('/confirm-email-change');
    await expectHeading(page, t('confirmEmailChange.linkGoneTitle'));
    await expectLowControls(page, 'confirm-email-link-gone');
    await page.route('**/api/auth/confirm-email-change', (route) => route.fulfill({ status: 500 }));
    await page.goto(`/confirm-email-change?user=${randomUUID()}&token=something`);
    await expect(button('confirmEmailChange.tryAgain')).toBeVisible();
    await expectLowControls(page, 'confirm-email-failed');

    await page.goto('/unreachable');
    await expectHeading(page, t('unreachable.title'));
    await expectLowControls(page, 'unreachable');

    // A new account's first login leads to the consent page.
    await page.goto('/login');
    await page.locator('input[type="email"]').fill(user.email);
    await page.locator('input[type="password"]').fill(user.password);
    await button('login.submit').click();
    await expectHeading(page, t('consent.title'));
    await expectLowControls(page, 'consent');
  });

  // AC-1 and AC-6
  test(`the controls of every page are 44 px high (${language})`, async ({ page, user }) => {
    test.slow();
    const button = buttonsOf(page, language);
    await logIn(page, user);
    const account = await fillAccount(page);
    await saveLook(page, look);

    const openPage = async (path: string, ready: string) => {
      await page.goto(path);
      await expect(page.locator('html')).toHaveAttribute('data-theme', look.theme);
      await expect(page.locator('main').getByText(ready).filter({ visible: true }).first()).toBeVisible();
    };

    await openPage('/', t('home.startSuggested'));
    await expectLowControls(page, 'home-suggestion');
    await openPage('/history', account.routine.name);
    await expectLowControls(page, 'history');
    // Task 121, AC-29: an entry is as high as its texts, at least 44 px.
    for (const entry of await page.locator('app-week-row button').filter({ visible: true }).all()) {
      expect((await entry.boundingBox())!.height).toBeGreaterThanOrEqual(44);
    }
    await openPage('/progress', t('progress.distances.bikeTitle'));
    await expect(page.getByRole('combobox').first()).toBeVisible();
    await expectLowControls(page, 'progress');
    await openPage('/exercises', 'Bench press');
    await expectLowControls(page, 'exercises');
    await openPage('/routines', account.routine.name);
    await expectLowControls(page, 'routines');

    await openPage('/measures', t('measures.body.add'));
    await expectLowControls(page, 'measures');
    // AC-8, its second half
    const ipad = page.viewportSize()!;
    await page.setViewportSize(phone);
    const [ftpButton, weightButton] = await Promise.all(
      ['measures.ftp.add', 'measures.weight.add'].map(async (key) => (await button(key).boundingBox())!),
    );
    expect(weightButton.y).toBeCloseTo(ftpButton.y, 0);
    expect(weightButton.x).toBeGreaterThanOrEqual(ftpButton.x + ftpButton.width);
    await page.setViewportSize(ipad);

    await openPage('/plans', 'Active plan');
    await expect(button('plans.clearActive')).toBeVisible();
    await expectLowControls(page, 'plans-active');
    await page.getByRole('button', { name: /^Other plan/ }).click();
    await expect(button('plans.setActive')).toBeVisible();
    await expectLowControls(page, 'plans-other');

    // Everything that opens in Settings, open. No Garmin is here, so the answer about it is the test's own.
    const garmin: GarminStatusResponse = {
      connection: {
        lastSyncedAt: '2027-01-01T12:00:00Z',
        lastSyncFailed: false,
        needsNewKey: false,
        earlierRecordings: {
          archiveActivities: 2,
          inGarmin: 0,
          stored: 0,
          waiting: 0,
          givenUp: 0,
          pausedUntil: null,
        },
      },
    };
    await page.route('**/api/garmin/connection', (route) => route.fulfill({ json: garmin }));
    await openPage('/settings', t('settings.bodyDetails.title'));
    await button('settings.email.change').click();
    for (const key of [
      'settings.bodyDetails.title',
      'settings.password.title',
      'settings.strava.title',
      'settings.garmin.title',
      'settings.export.title',
    ]) {
      await page
        .getByRole('button', { name: t(key) })
        .first()
        .click();
    }
    for (const key of [
      'settings.password.submit',
      'settings.strava.connect',
      'settings.garmin.syncNow',
      'settings.export.submit',
    ]) {
      await expect(button(key)).toBeVisible();
    }
    // Task 134, AC-15: nothing is left collapsed.
    await expect(page.locator('main').getByRole('button', { expanded: false })).toHaveCount(0);
    await expect(page.locator('main').getByRole('button', { expanded: true })).toHaveCount(6);
    await expectLowControls(page, 'settings');

    // The start page's two other cards: without an active plan, and with a session in progress.
    await send(page, 'PUT', '/api/plans/active', { planId: null });
    await openPage('/', t('home.setPlan'));
    await expectLowControls(page, 'home-no-plan');
    // On a phone the buttons go below the text, not beside a sliver of it.
    await page.setViewportSize(phone);
    const [hint, pickButton] = await Promise.all(
      [page.getByText(t('home.noPlanHint')), button('home.pickRoutine')].map(
        async (part) => (await part.boundingBox())!,
      ),
    );
    expect(pickButton.y).toBeGreaterThanOrEqual(hint.y + hint.height);
    await page.setViewportSize(ipad);
    await saveSessionInProgress(page, account);
    await openPage('/', t('home.inProgress'));
    await expectLowControls(page, 'home-in-progress');
  });

  // AC-2, AC-6 and AC-8
  test(`the live session's controls are 44 px high (${language})`, async ({ page, user }) => {
    const button = buttonsOf(page, language);
    await logIn(page, user);
    const account = await fillAccount(page);
    await saveSessionInProgress(page, account);
    await saveLook(page, look);

    await page.goto('/session');
    await expect(page.getByRole('article', { name: account.exercises.partlyLogged.name })).toBeVisible();
    await button('session.logSet', { number: 2 }).click();
    const rest = page.getByRole('region', { name: t('session.rest.title'), exact: true });
    await expect(rest).toBeVisible();
    await expect(button('session.unlogSet', { number: 2 })).toBeVisible();
    await expect(button('session.logSet', { number: 3 })).toBeVisible();

    await onEveryViewport(page, 'rest', async () => {
      const card = (await rest.boundingBox())!;
      const boxes = await Promise.all((await rest.getByRole('button').all()).map((part) => part.boundingBox()));
      expect(boxes).toHaveLength(3);
      for (const box of boxes) {
        expect(box!.y).toBeCloseTo(boxes[0]!.y, 0);
        expect(box!.x).toBeGreaterThanOrEqual(card.x);
        expect(box!.x + box!.width).toBeLessThanOrEqual(card.x + card.width);
      }
    });

    await expectLowControls(page, 'session-partly-logged');
    for (const state of ['notLogged', 'skipped', 'swapped', 'extra'] as const) {
      await button('session.nextExercise').click();
      await expect(page.getByRole('article', { name: account.exercises[state].name })).toBeVisible();
      await expectLowControls(page, `session-${state}`);
    }
  });

  // AC-3 and AC-6
  test(`the live session's dialogs have controls 44 px high (${language})`, async ({ page, user }) => {
    test.slow();
    const button = buttonsOf(page, language);
    await logIn(page, user);
    const account = await fillAccount(page);
    await saveSessionInProgress(page, account);
    await saveLook(page, look);
    const openSession = async (exercise: string) => {
      await page.goto('/session');
      await expect(page.getByRole('article', { name: exercise })).toBeVisible();
    };

    await page.goto('/routines');
    await button('sessionStart.start').first().click();
    await expectHeading(page, t('sessionStart.inProgressDialog.title'));
    await expectLowControls(page, 'dialog-session-in-progress');

    await openSession(account.exercises.partlyLogged.name);
    await button('session.discard.action').click();
    await expectHeading(page, t('session.discard.title'));
    await expectLowControls(page, 'dialog-discard-session');
    await page.keyboard.press('Escape');

    await button('session.noteAndMark.action').click();
    await expectHeading(page, t('session.noteAndMark.title', { name: account.exercises.partlyLogged.name }));
    await expectLowControls(page, 'dialog-note-and-mark');
    await page.keyboard.press('Escape');

    await button('session.addExercise').click();
    await expectHeading(page, t('session.addExerciseTitle'));
    await expectLowControls(page, 'dialog-exercise-picker');
    await page.keyboard.press('Escape');

    // The swap and the extra exercise are offered for the routine.
    await button('session.finish.action').click();
    await expectHeading(page, t('session.finish.title'));
    await expectLowControls(page, 'dialog-finish-session');
    await page.keyboard.press('Escape');

    // This exercise's rest is 15 s, so one tap ends it.
    await button('session.nextExercise').click();
    await button('session.logSet', { number: 1 }).click();
    await button('session.rest.less', { seconds: 15 }).click();
    await expectHeading(page, t('session.rest.over'));
    await expectLowControls(page, 'dialog-rest-end');

    await saveSessionInProgress(page, account, { hoursAgo: 5 });
    await page.goto('/session');
    await expectHeading(page, t('session.finish.forgottenTitle'));
    await expectLowControls(page, 'dialog-forgotten-session');

    await saveSessionInProgress(page, account, { oneSetLeft: true });
    await openSession(account.exercises.partlyLogged.name);
    await button('session.logSet', { number: 1 }).click();
    await button('session.noteAndMark.done').click();
    await expectHeading(page, t('session.finish.completedTitle'));
    await expectLowControls(page, 'dialog-session-summary');

    // The session is finished, and saving the extra exercise into the routine fails.
    await page.route('**/api/routines/*', (route) => route.fulfill({ status: 500 }));
    await button('session.finish.confirm').click();
    await expect(button('session.finish.retryRoutine')).toBeVisible();
    await expectLowControls(page, 'dialog-routine-not-saved');
  });

  // AC-3 and AC-6
  test(`the other dialogs have controls 44 px high (${language})`, async ({ page, user }) => {
    test.slow();
    const button = buttonsOf(page, language);
    await logIn(page, user);
    const account = await fillAccount(page);
    await saveLook(page, look);
    const row = (name: string) =>
      page
        .getByRole('listitem')
        .filter({ has: page.getByText(name, { exact: true }) })
        .getByRole('button')
        .first();

    await page.goto('/exercises');
    await button('exercises.new').click();
    await expectHeading(page, t('exercises.newTitle'));
    await leaveField(page);
    await button('exercises.stravaExerciseNone').click();
    await expectHeading(page, t('exercises.stravaPickerTitle'));
    await expectLowControls(page, 'dialog-strava-exercise-picker');
    await page
      .getByRole('region', { name: t('exercises.stravaExercise') })
      .getByRole('button')
      .first()
      .click();
    await expect(button('exercises.stravaExerciseClear')).toBeVisible();
    await expectLowControls(page, 'dialog-new-exercise');
    await page.goto('/exercises');
    await row('Bench press').click();
    await expect(button('exercises.archive')).toBeVisible();
    await expectLowControls(page, 'dialog-exercise');

    await page.goto('/routines');
    await row(account.routine.name).click();
    await expect(button('routines.archive')).toBeVisible();
    await expectLowControls(page, 'dialog-routine');
    await leaveField(page);
    await button('routines.archive').click(); // it is in a plan
    await expectHeading(page, t('routines.inPlansTitle'));
    await expectLowControls(page, 'dialog-blocking-records');

    await page.goto('/plans');
    await button('plans.edit').click();
    await expect(button('plans.archive')).toBeVisible();
    await expectLowControls(page, 'dialog-plan');
    await leaveField(page);
    await button('plans.archive').click();
    await expectHeading(page, t('plans.archiveActive.title'));
    await expectLowControls(page, 'dialog-archive-active-plan');

    const openInHistory = async () => {
      await page.goto('/history');
      await page.locator('app-history').getByRole('button', { name: account.routine.name }).click();
    };
    await openInHistory();
    await button('history.edit').click();
    await expectHeading(page, t('history.editor.title'));
    await expectLowControls(page, 'dialog-edit-session');
    await openInHistory();
    await button('history.delete').click();
    await expectHeading(page, t('history.deleteDialog.title'));
    await expectLowControls(page, 'dialog-delete-session');

    // Task 131, AC-14: the latest activity.
    await page.goto('/history');
    await page.locator('app-history').getByRole('button', { name: /Ride/ }).first().click();
    await expect(button('history.delete')).toBeVisible();
    await expectLowControls(page, 'dialog-activity-details');
    await button('history.delete').click();
    await expectHeading(page, t('activities.deleteDialog.title'));
    await expectLowControls(page, 'dialog-delete-activity');

    // The week card's session is yesterday's: on a Monday, in the week before.
    await page.goto('/');
    if (new Date().getDay() === 1) {
      await button('home.week.previous').click();
    }
    await page.locator('app-week-card').getByRole('button', { name: account.routine.name }).click();
    await expect(button('history.close')).toBeVisible();
    await expect(button('history.edit')).toBeVisible();
    await expectLowControls(page, 'dialog-entry-details');

    // Task 122, AC-14
    await page.goto('/');
    await button('home.details').click();
    await expect(page.getByRole('dialog').getByRole('button', { name: t('home.startSuggested') })).toBeVisible();
    await expectLowControls(page, 'dialog-next-training');

    await page.goto('/measures');
    for (const [key, name] of [
      ['measures.ftp.add', 'dialog-add-ftp'],
      ['measures.body.add', 'dialog-add-measures'],
      ['measures.weight.add', 'dialog-add-weight'],
    ]) {
      await button(key).click();
      await expect(button('measures.form.save')).toBeVisible();
      await expectLowControls(page, name);
      if (key !== 'measures.weight.add') {
        await page.keyboard.press('Escape');
        await expect(button('measures.form.save')).toBeHidden();
      }
    }
    await page.locator('input[inputmode="decimal"]').fill('80');
    await button('measures.form.cancel').click();
    await expectHeading(page, t('discardChanges.title'));
    await expectLowControls(page, 'dialog-discard-changes');
    await page.goto('/measures');
    await page.locator('button[data-tile="weight"]').click();
    await expectHeading(page, t('measures.weight.recent'));
    await expectLowControls(page, 'dialog-entries');
    await page.getByRole('listitem').getByRole('button').first().click();
    await expectHeading(page, t('measures.deleteDialog.title'));
    await expectLowControls(page, 'dialog-delete-entry');
    await send(page, 'PATCH', '/api/settings/body-details', { heightCm: 178.5 });
    await page.goto('/measures');
    await page.locator('button[data-tile="bmi"]').click();
    await expectHeading(page, t('measures.bmi.dialogTitle'));
    await expectLowControls(page, 'dialog-bmi');

    await page.goto('/settings');
    await page
      .getByRole('button', { name: t('settings.strava.title') })
      .first()
      .click();
    await button('settings.strava.archive.delete').click();
    await expectHeading(page, t('settings.strava.archive.deleteDialog.title'));
    await expectLowControls(page, 'dialog-delete-strava-archive');
    await page.keyboard.press('Escape');
    await button('settings.deleteAccount.open').click();
    await expectHeading(page, t('settings.deleteAccount.dialogTitle'));
    await expectLowControls(page, 'dialog-delete-account');

    // As the API answers a build too old for it.
    await page.route('**/api/exercises*', (route) => route.fulfill({ status: 426 }));
    await page.goto('/exercises');
    await expectHeading(page, t('newVersion.title'));
    await expectLowControls(page, 'dialog-new-version');
  });
}

// AC-7
test('logging a set leaves its row as high as it was', async ({ page, user }) => {
  await logIn(page, user);
  const account = await fillAccount(page);
  await saveSessionInProgress(page, account);
  await page.goto('/session');
  // Beside the wide sidebar the card is too narrow for the steppers in one line; in portrait there is no such button.
  const narrowSidebar = page.getByRole('button', { name: 'Narrow sidebar' });
  const row = page
    .getByRole('article', { name: account.exercises.partlyLogged.name })
    .getByRole('list', { name: 'Sets' })
    .getByRole('listitem')
    .nth(1);

  await expect(row.getByRole('button', { name: 'Log set 2' })).toBeVisible();
  if (await narrowSidebar.isVisible()) {
    await narrowSidebar.click();
  }
  expect((await row.boundingBox())!.height).toBeCloseTo(56, 0);
  await row.getByRole('button', { name: 'Log set 2' }).click();
  await expect(row.getByRole('button', { name: 'Undo set 2' })).toBeVisible();
  expect((await row.boundingBox())!.height).toBeCloseTo(56, 0);
});

interface Control {
  kind: 'button' | 'select' | 'input';
  name: string;
  height: number;
  width: number;
  hasOnlyIcon: boolean;
  fontSize: number;
}

/** Every visible button of radinf-ui, select and input of one line in that part of the page. */
function visibleControls(page: Page, within = 'body'): Promise<Control[]> {
  return page.evaluate((within) => {
    const selectors = {
      button: 'rad-button button',
      select: 'rad-form-input-select button, select',
      input: 'input:not([type="checkbox"], [type="radio"], [type="file"])',
    };
    return (['button', 'select', 'input'] as const).flatMap((kind) =>
      [...document.querySelector(within)!.querySelectorAll<HTMLElement>(selectors[kind])]
        .filter((element) => element.checkVisibility({ visibilityProperty: true }))
        .map((element) => {
          const { height, width } = element.getBoundingClientRect();
          const text = element.textContent.trim();
          return {
            kind,
            name: text || element.getAttribute('aria-label') || element.getAttribute('type') || '',
            height,
            width,
            hasOnlyIcon: kind === 'button' && !text,
            fontSize: parseFloat(getComputedStyle(element).fontSize),
          };
        }),
    );
  }, within);
}

/** Runs the check on the iPad and on a phone, takes a picture of each, and leaves the page on the iPad. */
async function onEveryViewport(page: Page, name: string, check: () => Promise<void>) {
  const ipad = page.viewportSize()!;
  for (const [device, viewport] of Object.entries({ ipad, phone })) {
    await test.step(`${name}, ${device}`, async () => {
      await page.setViewportSize(viewport);
      const path = test.info().outputPath(`${name}-${device}.png`);
      await page.screenshot({ path, animations: 'disabled' });
      await test.info().attach(`${name}-${device}`, { path, contentType: 'image/png' });
      await check();
    });
  }
  await page.setViewportSize(ipad);
}

/** Checks the whole page, what is behind an open dialog too, unless told which part. */
async function expectLowControls(page: Page, name: string, within?: string) {
  await onEveryViewport(page, name, async () => {
    const controls = await visibleControls(page, within);
    expect(controls.filter(({ kind }) => kind === 'button').length).toBeGreaterThan(0);
    const isControlHeight = (size: number) => Math.abs(size - controlHeight) < 0.5;
    const wrong = controls.filter(
      ({ kind, height, width, hasOnlyIcon, fontSize }) =>
        !isControlHeight(height) ||
        (hasOnlyIcon && !isControlHeight(width)) ||
        (kind === 'input' && fontSize !== inputFontSize),
    );
    expect(wrong).toEqual([]);
  });
}

/**
 * Takes the focus out of a dialog's field before a tap. In a dialog scrolled to its end, WebKit drops the bottom padding
 * from what scrolls once the field loses the focus: the buttons move 24 px between press and release, and a tap on the
 * middle of a 44 px one misses it (spec 98).
 */
async function leaveField(page: Page) {
  await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur());
}

async function expectHeading(page: Page, name: string) {
  await expect(page.getByRole('heading', { name, exact: true })).toBeVisible();
}

/** The app's own texts: `t('session.logSet', { number: 1 })`. */
function translatorOf(language: Language) {
  return (key: string, values: Record<string, string | number> = {}) => {
    const text = key
      .split('.')
      .reduce<unknown>(
        (texts, part) => (texts as Record<string, unknown> | undefined)?.[part],
        language === 'en' ? englishTexts : polishTexts,
      );
    if (typeof text !== 'string') {
      throw new Error(`No text ${key} in ${language}.`);
    }
    return text.replace(/{{\s*(\w+)\s*}}/g, (_, name: string) => String(values[name]));
  };
}

/** Finds a button by the key of its text. */
function buttonsOf(page: Page, language: Language) {
  const t = translatorOf(language);
  return (key: string, values?: Record<string, string | number>) =>
    page.getByRole('button', { name: t(key, values), exact: true });
}

/** The look before login, kept on the device. */
async function useDeviceLook(page: Page, { language, theme }: Look) {
  await page.addInitScript(
    ([language, theme]) => {
      localStorage.setItem('workouterr.language', language);
      localStorage.setItem('workouterr.theme', theme);
    },
    [language, theme],
  );
}

/** The look after login, kept on the account; the next page load shows it. */
function saveLook(page: Page, look: Look) {
  return send(page, 'PATCH', '/api/settings', look);
}

async function send(page: Page, method: string, path: string, data?: object) {
  const response = await page.request.fetch(path, {
    method,
    data,
    // The API's CSRF guard wants the app's own Origin, which a browser sends by itself.
    headers: { Origin: appUrl },
  });
  expect(response.ok(), `${method} ${path}`).toBe(true);
  return response;
}

/** The exercises of the test's session, by the state each is in. */
type SessionExercises = Record<
  'partlyLogged' | 'notLogged' | 'skipped' | 'replaced' | 'swapped' | 'extra',
  ExerciseResponse
>;

/** Gives every page something to show: a routine in the active plan, a finished session, activities and measures. */
async function fillAccount(page: Page) {
  const all = ListExercisesResponse.parse(await (await page.request.get('/api/exercises')).json());
  const benchPress = all.find(({ name }) => name === 'Bench press')!;
  const [skipped, replaced, swapped, extra] = all.filter(
    ({ id, metrics }) => metrics === 'WEIGHT_REPS' && id !== benchPress.id,
  );
  const exercises: SessionExercises = {
    partlyLogged: benchPress,
    notLogged: all.find(({ name }) => name === 'Push-up')!,
    skipped,
    replaced,
    swapped,
    extra,
  };
  const routine = await createRoutine(page, {
    name: 'Push day',
    entries: [
      { exerciseId: exercises.partlyLogged.id, sets: 3, restSeconds: 600, repLadder: [8, 10, 12] },
      { exerciseId: exercises.notLogged.id, sets: 3, restSeconds: 15 },
      { exerciseId: exercises.skipped.id, sets: 2, restSeconds: 60, repLadder: [8] },
      { exerciseId: exercises.replaced.id, sets: 2, restSeconds: 60, repLadder: [8] },
    ],
  });
  await send(page, 'POST', '/api/plans', { name: 'Other plan', entries: [{ routineId: routine.id }] });
  const answer = await send(page, 'POST', '/api/plans', { name: 'Active plan', entries: [{ routineId: routine.id }] });
  await send(page, 'PUT', '/api/plans/active', { planId: CreatePlanResponse.parse(await answer.json()).id });
  await replaceActivityArchive(page, [
    { name: 'Ride', startedAt: new Date(Date.now() - 2 * day) },
    { name: 'Old ride', startedAt: new Date(Date.now() - 400 * day) }, // the charts offer the years there are
  ]);
  await saveFinishedSession(page, routine.id, new Date(Date.now() - day), [
    { exerciseId: benchPress.id, sets: [{ weight: 40, reps: 8 }] },
  ]);
  const date = new Date().toISOString().slice(0, 10);
  await send(page, 'POST', '/api/body/weights', { date, weightKg: 82.5 } satisfies AddBodyWeightRequest);
  await send(page, 'POST', '/api/body/measures', { date, waistCm: 86 } satisfies AddBodyMeasuresRequest);
  await send(page, 'POST', '/api/body/ftp', { date, watts: 265, weightKg: 82.5 } satisfies AddFtpResultRequest);
  return { routine, exercises };
}

/**
 * Saves a session in progress through the API, in place of the one there is: an exercise in each state, or with
 * `oneSetLeft` one set to log and an extra exercise already done. Logged `hoursAgo`, 3 or more look forgotten.
 */
async function saveSessionInProgress(
  page: Page,
  { routine, exercises }: { routine: RoutineResponse; exercises: SessionExercises },
  { hoursAgo = 0, oneSetLeft = false } = {},
) {
  // Off the session page, which saves its last change as it goes.
  await page.goto('/settings');
  await expect(async () => {
    const answer = await page.request.get('/api/sessions/in-progress');
    if (answer.status() === 200) {
      const { id, version } = GetInProgressSessionResponse.parse(await answer.json());
      await send(page, 'DELETE', `/api/sessions/${id}?version=${version}`);
    }
  }).toPass();

  const loggedAt = new Date(Date.now() - hoursAgo * 60 * minute - minute);
  const setsOf = (logged: number, toLog: number) =>
    Array.from({ length: logged + toLog }, (_, index) => ({
      id: randomUUID(),
      weight: 40,
      reps: 8,
      loggedAt: index < logged ? loggedAt.toISOString() : null,
    }));
  const target = { targetWeight: 40, targetReps: 8 };
  const inRoutine = (exercise: ExerciseResponse) => ({
    id: randomUUID(),
    exerciseId: exercise.id,
    kind: 'ROUTINE' as const,
    routineEntryId: routine.entries.find(({ exerciseId }) => exerciseId === exercise.id)!.id,
  });
  const extra = { id: randomUUID(), exerciseId: exercises.extra.id, kind: 'EXTRA' as const, ...target };
  const sessionExercises: SessionExerciseRequest[] = oneSetLeft
    ? [
        { ...inRoutine(exercises.partlyLogged), ...target, sets: setsOf(0, 1) },
        { ...extra, sets: setsOf(1, 0) },
      ]
    : [
        { ...inRoutine(exercises.partlyLogged), ...target, sets: setsOf(1, 2) },
        {
          ...inRoutine(exercises.notLogged),
          targetReps: 8,
          sets: setsOf(0, 3).map(({ id, reps }) => ({ id, reps })),
        },
        { ...inRoutine(exercises.skipped), ...target, sets: [] },
        {
          ...inRoutine(exercises.replaced),
          exerciseId: exercises.swapped.id,
          kind: 'SWAPPED',
          ...target,
          sets: setsOf(1, 1),
        },
        { ...extra, sets: setsOf(1, 1) },
      ];
  await send(page, 'PUT', `/api/sessions/${randomUUID()}`, {
    version: 0,
    startedAt: new Date(loggedAt.getTime() - 10 * minute).toISOString(),
    timeZone: 'Europe/Warsaw',
    routineId: routine.id,
    exercises: sessionExercises,
  } satisfies SessionRequest);
}
