import { execFileSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { test as base, expect, type Locator, type Page } from '@playwright/test';
import {
  CreateExerciseResponse,
  CreatePlanResponse,
  CreateRoutineResponse,
  type ExerciseRequest,
  ListExercisesResponse,
  type RoutineRequest,
  type SessionRequest,
} from '@workouterr/api-client';
import { e2eEmailSettings } from './email';

export { expect };

// Every test user's password: the end-to-end database is thrown away after the run.
export const e2ePassword = 'e2e-password-not-secret';

export interface TestUser {
  email: string;
  password: string;
}

/** Where the map's tiles are (task 126). */
export const tileServer = 'https://tile.openstreetmap.org';
/** The pages `giveTiles` answers for. */
export const pagesWithFakedTiles = new WeakSet<Page>();

// Every test gets a user of its own, made by the API's CLI as on the server, so tests never share a session in
// progress or a history.
export const test = base.extend<{ user: TestUser; noRealTiles: void }>({
  // OpenStreetMap's servers are never asked by a test: one that tries fails. This only watches, as a route here would take
  // every request of every test through Playwright. `giveRecording` (e2e/recordings.ts), without which there is no map,
  // refuses the tiles, unless `giveTiles` answers in the server's place.
  noRealTiles: [
    async ({ context, page }, use) => {
      const asked: string[] = [];
      context.on('request', (request) => {
        if (request.url().startsWith(tileServer) && !pagesWithFakedTiles.has(page)) {
          asked.push(request.url());
        }
      });
      await use();
      expect(asked, 'Tiles asked of the real server: fake them with `giveTiles`.').toEqual([]);
    },
    { auto: true },
  ],
  // Playwright reads a fixture's dependencies from its first parameter, which must be a destructuring pattern.
  // eslint-disable-next-line no-empty-pattern
  user: async ({}, use) => {
    const user = { email: `e2e-${randomUUID()}@example.com`, password: e2ePassword };
    // The CLI reads the password from stdin when it is piped.
    runApiCommand(['user', 'create', user.email], `${user.password}\n`);
    await use(user);
  },
});

/**
 * Runs one of the API's CLI commands against the end-to-end database, as the owner does on the server; throws when it
 * exits with an error. The API was built by scripts/e2e.sh.
 */
export function runApiCommand(args: string[], input = '') {
  // The built program itself: `dotnet run` would first evaluate the project, which nearly every test would wait for.
  execFileSync('dotnet', ['bin/Debug/net10.0/Workouterr.Api.dll', ...args], {
    cwd: '../api/src/Workouterr.Api', // where the API finds its appsettings.json
    input,
    env: {
      ...process.env,
      ConnectionStrings__Workouterr: process.env['WORKOUTERR_E2E_DATABASE'],
      ...e2eEmailSettings,
    },
    stdio: ['pipe', 'ignore', 'inherit'],
  });
}

/**
 * Logs in through the login page and waits for the start page. A new account first accepts the terms on the consent
 * page (e2e/consent.spec.ts tests it); a later login goes straight to the start page.
 */
export async function logIn(page: Page, user: TestUser) {
  await page.goto('/login');
  await page.getByLabel('Email').fill(user.email);
  await page.getByLabel('Password').fill(user.password);
  await page.getByRole('button', { name: 'Log in' }).click();
  const home = page.getByRole('heading', { name: 'Home' });
  const consent = page.getByRole('heading', { name: 'Before you start' });
  await expect(home.or(consent)).toBeVisible();
  if (await consent.isVisible()) {
    await page.getByRole('checkbox', { name: /^I accept the terms/ }).check();
    await page.getByRole('checkbox', { name: /^I consent/ }).check();
    await page.getByRole('button', { name: 'Continue' }).click();
  }
  await expect(home).toBeVisible();
}

/** The logged-in user's active exercise of that name (the starter exercises are in English). */
export async function findExercise(page: Page, name: string) {
  const response = await page.request.get('/api/exercises');
  expect(response.ok()).toBe(true);
  const exercise = ListExercisesResponse.parse(await response.json()).find((exercise) => exercise.name === name);
  if (!exercise) {
    throw new Error(`No exercise named ${name}.`);
  }
  return exercise;
}

/**
 * Creates an exercise through the API, with the login the page holds, and returns it: for one the starter set lacks
 * (a weight and time exercise).
 */
export async function createExercise(page: Page, exercise: ExerciseRequest) {
  const response = await page.request.post('/api/exercises', {
    data: exercise,
    headers: { Origin: new URL(page.url()).origin },
  });
  expect(response.ok()).toBe(true);
  return CreateExerciseResponse.parse(await response.json());
}

/**
 * Creates a routine through the API, with the login the page holds, and returns it: arranging it through the routine
 * editor would test the editor in every test that needs a routine.
 */
export async function createRoutine(page: Page, routine: RoutineRequest) {
  const response = await page.request.post('/api/routines', {
    data: routine,
    // The API's CSRF guard wants the app's own Origin, which a browser sends by itself.
    headers: { Origin: new URL(page.url()).origin },
  });
  expect(response.ok()).toBe(true);
  return CreateRoutineResponse.parse(await response.json());
}

/**
 * Creates a plan of these routines, in this order, through the API with the login the page holds, and returns it. It isn't
 * the active one: `makeActivePlan` does that too.
 */
export async function createPlan(page: Page, name: string, routineIds: string[]) {
  const response = await page.request.post('/api/plans', {
    data: { name, entries: routineIds.map((routineId) => ({ routineId })) },
    headers: { Origin: new URL(page.url()).origin },
  });
  expect(response.ok()).toBe(true);
  return CreatePlanResponse.parse(await response.json());
}

/** Creates a plan of this one routine and makes it the active one, which the start page suggests from. */
export async function makeActivePlan(page: Page, routineId: string) {
  const { id: planId } = await createPlan(page, 'Strength', [routineId]);
  const headers = { Origin: new URL(page.url()).origin };
  expect((await page.request.put('/api/plans/active', { headers, data: { planId } })).ok()).toBe(true);
}

/**
 * Saves a finished session of the routine, started at `startedAt` and an hour long, through the API with the login the
 * page holds: for a past week's history, which the session screen can only make today. It is dated in the browser's
 * time zone, as the session screen does. Its exercises, if any, are extras: any of the user's, with the sets logged.
 * With a plan's entry, which must be the routine's, it is done for that plan.
 */
export async function saveFinishedSession(
  page: Page,
  routineId: string,
  startedAt: Date,
  exercises: { exerciseId: string; sets: { weight: number; reps: number }[] }[] = [],
  planEntryId?: string,
) {
  const timeZone = await page.evaluate(() => Intl.DateTimeFormat().resolvedOptions().timeZone);
  const session: SessionRequest = {
    version: 0,
    startedAt: startedAt.toISOString(),
    timeZone,
    routineId,
    planEntryId,
    exercises: exercises.map(({ exerciseId, sets }) => ({
      id: randomUUID(),
      exerciseId,
      kind: 'EXTRA',
      targetWeight: sets[0].weight,
      targetReps: sets[0].reps,
      sets: sets.map((set) => ({ id: randomUUID(), ...set, loggedAt: startedAt.toISOString() })),
    })),
    finishedAt: new Date(startedAt.getTime() + 3_600_000).toISOString(),
  };
  const response = await page.request.put(`/api/sessions/${randomUUID()}`, {
    data: session,
    headers: { Origin: new URL(page.url()).origin },
  });
  expect(response.ok()).toBe(true);
}

/** Opens a page from the sidebar, which in portrait slides in from the menu button. */
export async function openFromSidebar(page: Page, name: string) {
  const viewport = page.viewportSize();
  if (viewport && viewport.width < viewport.height) {
    await page.getByRole('button', { name: 'Open menu' }).click();
  }
  await page.getByRole('link', { name }).click();
}

/** An activity of an imported archive; every one has the same distance, times and values not named here. */
interface ArchiveActivity {
  name: string;
  startedAt: Date;
  /** As an English archive names it; a ride by default. */
  sport?: string;
  /** None by default. */
  steps?: number;
}

// Strava's activities.csv in English with these activities: the columns the import keeps, the rest left out. Strava writes
// "Distance" and "Max Heart Rate" twice, first in the account's units (km), then in metres; the import reads the second.
// Built here rather than kept as a file, as a fixed date would drift into an ever earlier week.
function activityArchive(activities: ArchiveActivity[]) {
  // The file's dates are UTC: "Dec 19, 2026, 9:02:03 AM".
  const dateFormat = new Intl.DateTimeFormat('en-US', {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
    second: '2-digit',
    timeZone: 'UTC',
  });
  const columnsOf = (
    { name, startedAt, sport = 'Ride', steps }: ArchiveActivity,
    index: number,
  ): [string, string][] => [
    ['Activity ID', String(1_000_000_001 + index)],
    ['Activity Date', dateFormat.format(startedAt)],
    ['Activity Name', name],
    ['Activity Type', sport],
    ['Elapsed Time', '5797'],
    ['Distance', '34.71'],
    ['Max Heart Rate', '166.0'],
    ['Commute', 'false'],
    ['Moving Time', '5548.0'],
    ['Distance', '34709.0'],
    ['Elevation Gain', '235.0'],
    ['Max Heart Rate', '166.0'],
    ['Average Heart Rate', '140.0'],
    ['Calories', '1073.0'],
    ['Total Steps', steps?.toFixed(1) ?? ''],
  ];
  const row = (cells: string[]) => cells.map((cell) => `"${cell}"`).join(',');
  const rows = activities.map(columnsOf);
  const lines = [rows[0].map(([header]) => header), ...rows.map((columns) => columns.map(([, value]) => value))];
  return lines.map((cells) => `${row(cells)}\n`).join('');
}

/**
 * Chooses the app's language in Settings, by its name there, and waits until the account has it and the page's title is in
 * it. The page changes language before the API has saved it, so a test that loads another page at once would cancel that.
 */
export async function chooseLanguage(page: Page, language: 'English' | 'Polski', settingsTitle: string) {
  await page.goto('/settings');
  const choice = page.getByRole('radio', { name: language });
  await expect(choice).toBeVisible();
  // The language already chosen saves nothing.
  if (!(await choice.isChecked())) {
    const saving = page.waitForResponse(
      (response) => response.request().method() === 'PATCH' && new URL(response.url()).pathname === '/api/settings',
    );
    await choice.check();
    expect((await saving).ok()).toBe(true);
  }
  await expect(page.getByRole('heading', { name: settingsTitle })).toBeVisible();
}

/** Expands a collapsed card of Settings, found by its element. */
export async function expandSettingsCard(card: Locator) {
  await card.getByRole('button', { expanded: false }).click();
}

/**
 * Checks that Settings opened for its body details (task 134): that card is expanded and in view, its title focused, and the
 * page's top bar is still in place.
 */
export async function expectOpenedForBodyDetails(page: Page, title: string) {
  await expect(page).toHaveURL(/\/settings#body-details$/);
  const card = page.locator('app-body-details-card');
  const heading = card.getByRole('heading', { name: title });
  await expect(heading).toBeFocused();
  await expect(heading).toBeInViewport({ ratio: 1 });
  await expect(card.getByRole('button', { expanded: true })).toBeVisible();
  await expect(card.getByRole('textbox').first()).toBeInViewport({ ratio: 1 });
  expect((await page.locator('h1').locator('..').boundingBox())!.y).toBe(0);
}

/** Imports a Strava archive with these activities (at least one) through Settings, and waits for its result. */
export async function importActivityArchive(page: Page, activities: ArchiveActivity[]) {
  await openFromSidebar(page, 'Settings');
  await page.getByRole('button', { name: 'Strava' }).click();
  await page.locator('input[type="file"]').setInputFiles({
    name: 'activities.csv',
    mimeType: 'text/csv',
    buffer: Buffer.from(activityArchive(activities)),
  });
  await expect(page.getByTestId('strava-archive-last-import')).toContainText(`${activities.length} new`);
}

/** Puts an archive with these activities in place of the one imported before, whatever page and language are open. */
export async function replaceActivityArchive(page: Page, activities: ArchiveActivity[]) {
  const url = '/api/activities/strava-archive';
  // The API's CSRF guard wants the app's own Origin, which a browser sends by itself.
  const headers = { Origin: new URL(page.url()).origin };
  expect((await page.request.delete(url, { headers })).ok()).toBe(true);
  const imported = await page.request.post(url, {
    headers,
    multipart: {
      file: { name: 'activities.csv', mimeType: 'text/csv', buffer: Buffer.from(activityArchive(activities)) },
      timeZone: 'Europe/Warsaw',
    },
  });
  expect(imported.ok()).toBe(true);
}

/** Starts the routine from the routines page and waits for the session page. */
export async function startRoutine(page: Page, name: string) {
  await openFromSidebar(page, 'Routines');
  const routine = page.getByRole('listitem').filter({ hasText: name });
  await routine.getByRole('button', { name: 'Start', exact: true }).click();
  await expect(page).toHaveURL(/\/session$/);
}

/** Types a value into one of the session's steppers, which read it on Enter or when the field loses focus. */
export async function typeInto(field: Locator, value: string) {
  await field.fill(value);
  await field.press('Enter');
}
