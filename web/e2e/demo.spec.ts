import type { Locator, Page } from '@playwright/test';
import type { ActivityDetailsResponse, ActivitySummaryResponse, SessionSummaryResponse } from '@workouterr/api-client';
import {
  boxRow,
  chartBox,
  drawnColours,
  drawnTrend,
  expectBoxInsideCard,
  expectNoSidewaysScroll,
  phone,
  resizeTo,
  tapChart,
} from './charts';
import { expect, openFromSidebar, test } from './fixtures';
import { hiddenWidth } from './frame';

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
  const weeks = page.getByRole('region', { name: 'Sessions and activities' });
  await expect(weeks.getByRole('button', { name: /^Gym session/ }).first()).toBeVisible();
  await expect(weeks.getByRole('button', { name: /Evening run/ }).first()).toBeVisible();
  await page.getByRole('radio', { name: 'Activities' }).check();
  await expect(weeks.getByRole('button', { name: /^Gym session/ })).toHaveCount(0);

  await weeks
    .getByRole('button', { name: /Ride by the river/ })
    .first()
    .click();
  const ride = page.getByRole('dialog', { name: 'Ride by the river' });
  for (const text of ['Ride', '35.8 km', '165 m', '134 bpm', '158 bpm', '830 kcal']) {
    await expect(ride.getByText(text, { exact: true })).toBeVisible();
  }
  await expect(ride.getByRole('button')).toHaveText(['Close']);
  await ride.getByRole('button', { name: 'Close' }).click();

  // Task 78, AC-29: from the months before the sessions too. Scrolled to the end, all of them.
  await expect(async () => {
    await weeks.evaluate((list) => (list.scrollTop = list.scrollHeight));
    await expect(weeks.getByRole('button')).toHaveCount(63, { timeout: 100 });
  }).toPass();
  await expect(weeks.getByRole('button', { name: /Forest ride/ }).last()).toBeVisible();
});

// Plan task 75's "done when": the template's rides are on one distance chart and its walks and runs on the other, with
// the km of the tapped month or week.
// Task 78's: they open on 1 year with a line of months, and 3 months has the weeks.
// Task 76's: the total of all rides, weight × sets on the volume chart, and the equal tiles of the Measures page.
for (const words of [
  {
    title: 'in English and the light theme',
    language: 'English',
    colorScheme: 'light',
    home: 'Home',
    total: 'All rides',
    kilometers: /\d km/,
    threeMonths: '3 months',
    // Of a point that isn't the current week or month.
    month: /^[A-Z][a-z]+ \d{4}$/,
    week: /–/,
    sessions: {
      card: 'Sessions volume',
      plan: 'Full body, three days a week',
      select: 'Training plan',
      all: 'All plans',
      value: /\d kg\s*Full body [AB]/,
    },
    volume: { card: 'Exercises volume', value: /\d kg\s*[+-]?\d+\.\d%[^%]*\d kg × [\d, ]+ reps/ },
    measures: {
      card: 'Latest',
      weightChart: 'Weight over time',
      measuresChart: 'Measures over time',
      lines: ['Chest', 'Arm', 'Waist', 'Leg'],
      tiles: [/^FTP\s*260 W\s*3\.15 W\/kg/, /^Weight\s*\d+\.\d kg/, /^BMI\s*24\.\d\s*Normal weight/],
    },
    years: 'Bike distance by year',
    year: 'Year',
    // The colour is the ride's and the walk's, in the theme.
    bike: { card: 'Bike distances', legend: ['All rides', 'Ride'], line: 'Ride', colour: 'rgb(27, 92, 159)' },
    onFoot: {
      card: 'Walking and running distances',
      legend: ['Walk', 'Run'],
      line: 'Run',
      colour: 'rgb(184, 50, 95)',
    },
  },
  {
    title: 'in Polish and the dark theme',
    language: 'Polski',
    colorScheme: 'dark',
    home: 'Start',
    total: 'Wszystkie jazdy',
    kilometers: /\d km/,
    threeMonths: '3 miesiące',
    month: /^\p{Ll}+ \d{4}$/u,
    week: /–/,
    sessions: {
      card: 'Objętość treningów',
      plan: 'Całe ciało, trzy dni w tygodniu',
      select: 'Plan treningowy',
      all: 'Wszystkie plany',
      value: /\d kg\s*Całe ciało [AB]/,
    },
    volume: { card: 'Objętość ćwiczeń', value: /\d kg\s*[+-]?\d+,\d%[^%]*\d kg × [\d, ]+ powt\./ },
    measures: {
      card: 'Ostatnie wyniki',
      weightChart: 'Waga w czasie',
      measuresChart: 'Pomiary w czasie',
      lines: ['Klatka piersiowa', 'Ramię', 'Talia', 'Noga'],
      tiles: [/^FTP\s*260 W\s*3,15 W\/kg/, /^Waga\s*\d+,\d kg/, /^BMI\s*24,\d\s*Waga prawidłowa/],
    },
    years: 'Dystans rowerowy według lat',
    year: 'Rok',
    bike: {
      card: 'Dystanse rowerowe',
      legend: ['Wszystkie jazdy', 'Jazda'],
      line: 'Jazda',
      colour: 'rgb(66, 112, 204)',
    },
    onFoot: {
      card: 'Dystanse spacerów i biegów',
      legend: ['Spacer', 'Bieganie'],
      line: 'Bieganie',
      colour: 'rgb(210, 77, 117)',
    },
  },
] as const) {
  test(`the demo charts its lifts, its rides, and its walks and runs, ${words.title}`, async ({ page }) => {
    await page.emulateMedia({ colorScheme: words.colorScheme });
    await page.goto('/login');
    await page.getByRole('button', { name: 'Try the demo' }).click();
    const dialog = page.getByRole('dialog');
    await dialog.getByRole('radio', { name: words.language }).check();
    await dialog.getByRole('button', { name: 'Start the demo' }).click();
    await expect(page.getByRole('heading', { name: words.home, exact: true })).toBeVisible();

    await page.goto('/progress');
    await expect(page.locator('html')).toHaveAttribute('data-theme', words.colorScheme);
    for (const { card, legend, colour } of [words.bike, words.onFoot]) {
      await expect(page.getByRole('region', { name: card }).getByRole('listitem')).toHaveText([...legend]);
      await expect.poll(() => drawnColours(page, card)).toContain(colour);
    }

    // The points of one line, from the screen readers' table: the date and the km of each with a distance.
    const pointsOf = async (card: string, line: string) =>
      (
        await page
          .getByRole('region', { name: card })
          .locator('tbody tr')
          .evaluateAll((rows) => rows.map((row) => [...row.children].map((cell) => cell.textContent!.trim())))
      ).filter(([name, , distance]) => name === line && !distance.startsWith('0 '));
    for (const { card, line } of [words.bike, words.onFoot]) {
      const months = await pointsOf(card, line);
      expect(months.filter(([, date]) => words.month.test(date)).length).toBeGreaterThanOrEqual(11);
    }

    // Task 129, AC-23: one line, its plan's, with a point for each of its sessions.
    const sessions = page.getByRole('region', { name: words.sessions.card });
    await expect(sessions.getByRole('listitem')).toHaveText([words.sessions.plan, 'Trend']);
    await expect(sessions.locator('tbody tr')).toHaveCount(12);
    // Task 130, AC-19
    await expect(drawnTrend(page, words.sessions.card)).toHaveCount(1);
    await sessions.getByRole('combobox', { name: words.sessions.select }).click();
    await expect(page.getByRole('option')).toHaveText([words.sessions.all, words.sessions.plan]);
    await page.getByRole('option', { name: words.sessions.plan }).click();
    await expect(sessions.locator('tbody tr')).toHaveCount(12);

    // Task 87, AC-18: a demo's rides are of the past year, so of this calendar year alone late in December.
    const yearCells = page.getByRole('region', { name: words.years }).locator('tbody tr td:nth-child(2)');
    await expect(yearCells.last()).toHaveText(String(new Date().getFullYear()));
    expect([1, 2]).toContain(await yearCells.count());

    // Task 92, AC-22: the walk of over a year ago makes the previous year one to pick on any day.
    const thisYear = new Date().getFullYear();
    const yearSelect = page.getByRole('region', { name: words.onFoot.card }).getByRole('combobox');
    await yearSelect.click();
    // Reading the texts doesn't wait for the list to open.
    await expect(page.getByRole('option', { name: String(thisYear), exact: true })).toBeVisible();
    const years = await page.getByRole('option').allTextContents();
    expect(years.map((year) => year.trim()).slice(0, 3)).toEqual([words.year, String(thisYear), String(thisYear - 1)]);
    // Another year only for a demo made in the first weeks of one.
    expect([3, 4]).toContain(years.length);
    await page.getByRole('option', { name: String(thisYear - 1), exact: true }).click();
    await expect
      .poll(async () => {
        const walks = await pointsOf(words.onFoot.card, words.onFoot.legend[0]);
        return walks.length > 0 && walks.every(([, date]) => date.endsWith(String(thisYear - 1)));
      })
      .toBe(true);
    await yearSelect.click();
    await page.getByRole('option', { name: words.year, exact: true }).click();
    await expect.poll(async () => (await pointsOf(words.onFoot.card, words.onFoot.line)).length).toBeGreaterThan(10);

    const ipad = page.viewportSize()!;
    for (const viewport of [ipad, phone]) {
      for (const { card: volume, value } of [words.sessions, words.volume]) {
        await resizeTo(page, viewport, volume);
        await tapChart(page, 'last', volume);
        await expect(chartBox(page, volume).locator('[data-row]').first()).toContainText(value);
        await expectBoxInsideCard(page, volume);
        await tapChart(page, 'last', volume);
      }

      for (const { card, line } of [words.bike, words.onFoot]) {
        await resizeTo(page, viewport, card);
        await tapChart(page, 'first', card);
        await expect(boxRow(page, line, card)).toContainText(words.kilometers);
        await expect(boxRow(page, words.total, card)).toHaveCount(card === words.bike.card ? 1 : 0);
        await expect(chartBox(page, card)).not.toContainText('%');
        await expectBoxInsideCard(page, card);
        await expectNoSidewaysScroll(page, card);
        await tapChart(page, 'first', card);
        await expect(chartBox(page, card)).toHaveCount(0);
      }
    }

    for (const { card, line } of [words.bike, words.onFoot]) {
      const region = page.getByRole('region', { name: card });
      await region.getByRole('radio', { name: words.threeMonths }).check();
      // Every full week has a ride and a run.
      await expect
        .poll(async () => (await pointsOf(card, line)).filter(([, date]) => words.week.test(date)).length)
        .toBeGreaterThanOrEqual(12);
    }

    await page.goto('/measures');
    // Task 78, AC-10: the FTP's own chart, with the four results of the year.
    await expect(page.getByRole('region', { name: 'FTP', exact: true }).locator('tbody tr')).toHaveCount(4);
    // Task 93, AC-20
    for (const card of ['FTP', words.measures.weightChart]) {
      const region = page.getByRole('region', { name: card, exact: true });
      await expect(region.getByRole('listitem').last()).toHaveText('Trend');
      await expect(drawnTrend(page, card)).toHaveCount(1);
    }
    // Task 107, AC-16
    const measuresChart = page.getByRole('region', { name: words.measures.measuresChart });
    await expect(measuresChart.getByRole('listitem')).toHaveText(words.measures.lines);
    for (const line of words.measures.lines) {
      await expect(measuresChart.locator('tbody tr', { hasText: line }).first()).toBeAttached();
    }
    await expect(drawnTrend(page, words.measures.measuresChart)).toHaveCount(0);
    const tiles = page.getByRole('region', { name: words.measures.card }).locator('[data-tile]');
    for (const viewport of [ipad, phone]) {
      await resizeTo(page, viewport, words.measures.weightChart);
      await expect(tiles).toHaveCount(3);
      for (const [index, name] of words.measures.tiles.entries()) {
        await expect(tiles.nth(index)).toHaveText(name);
      }
      await expectNoSidewaysScroll(page, words.measures.card);
    }
  });
}

// Task 99, AC-16, and task 110, AC-15, for the year before: the numbers are added up here from the demo's own data, as what
// is in either year depends on the day.
for (const look of [
  {
    title: 'in English and the light theme',
    language: 'English',
    locale: 'en',
    colorScheme: 'light',
    card: 'This year',
    parts: ['Bike rides', 'Hikes', 'Walks', 'Weight training'],
    hour: 'h',
    previous: 'Previous year',
    next: 'Next year',
  },
  {
    title: 'in Polish and the dark theme',
    language: 'Polski',
    locale: 'pl',
    colorScheme: 'dark',
    card: 'Ten rok',
    parts: ['Jazda na rowerze', 'Wędrówki', 'Spacery', 'Trening siłowy'],
    hour: 'godz.',
    previous: 'Poprzedni rok',
    next: 'Następny rok',
  },
] as const) {
  test(`the demo's start page sums up its year and the one before, ${look.title}`, async ({ page }) => {
    await page.emulateMedia({ colorScheme: look.colorScheme });
    await page.goto('/login');
    await page.getByRole('button', { name: 'Try the demo' }).click();
    const dialog = page.getByRole('dialog');
    await dialog.getByRole('radio', { name: look.language }).check();
    await dialog.getByRole('button', { name: 'Start the demo' }).click();

    const thisYear = new Date().getFullYear();
    const cardOf = (title: string) => page.getByRole('region', { name: title, exact: true });
    const write = (value: number, digits = 0) =>
      new Intl.NumberFormat(look.locale, { maximumFractionDigits: digits }).format(value);
    const clean = (text: string) => text.replace(/\s+/g, ' ').trim();
    const expectNumbersOf = async (card: Locator, calendarYear: number) => {
      await expect(card.locator('dt')).toHaveText([...look.parts]);
      // The names are there before the numbers, and reading the texts below doesn't wait.
      await expect(card.locator('[data-part="value"]')).toHaveCount(7);
      const year = await yearOf(page, calendarYear);
      const [hours, minutes] = [Math.floor(year.walkMinutes / 60), year.walkMinutes % 60];
      const expected = [
        `${write(year.rideKilometers, 1)} km`,
        `${write(year.rideElevationGain)} m`,
        '0 km',
        '0 m',
        `${write(year.walkKilometers, 1)} km`,
        hours > 0 ? `${hours} ${look.hour} ${minutes} min` : `${minutes} min`,
        String(year.weightTrainings),
      ];
      expect((await card.locator('[data-part="value"]').allTextContents()).map(clean)).toEqual(expected.map(clean));
    };
    const ipad = page.viewportSize()!;
    const expectToFit = async (card: Locator) => {
      for (const viewport of [ipad, phone]) {
        await page.setViewportSize(viewport);
        await card.scrollIntoViewIfNeeded();
        expect(await hiddenWidth(page)).toBe(0);
        // Whole: no text is wider than its part, and the title isn't cut off by the buttons.
        const tooWide = await card
          .locator('h2, dl > div')
          .evaluateAll((parts) => parts.filter((part) => part.scrollWidth > part.clientWidth).length);
        expect(tooWide).toBe(0);
        // Side by side, the parts' first numbers stand in line, also when a name takes two lines (Polish, iPad portrait).
        const firstNumbers = await card
          .locator('dl > div')
          .evaluateAll((parts) => parts.map((part) => part.querySelector('dd')!.getBoundingClientRect().top));
        expect(new Set(firstNumbers).size).toBe(viewport === phone ? 2 : 1);
        // The header is one line: the buttons stand in one row, with the title's middle inside it.
        const header = await card.evaluate((element) => {
          const title = element.querySelector('h2')!.getBoundingClientRect();
          const buttons = [...element.querySelectorAll('button')].map((button) => button.getBoundingClientRect());
          return {
            titleMiddle: (title.top + title.bottom) / 2,
            tops: buttons.map(({ top }) => Math.round(top)),
            bottom: Math.min(...buttons.map(({ bottom }) => bottom)),
          };
        });
        expect(new Set(header.tops).size).toBe(1);
        expect(header.titleMiddle).toBeGreaterThan(header.tops[0]);
        expect(header.titleMiddle).toBeLessThan(header.bottom);
      }
      await page.setViewportSize(ipad);
    };

    const current = cardOf(look.card);
    await expect(current).toBeVisible();
    await expect(page.locator('html')).toHaveAttribute('data-theme', look.colorScheme);
    await expectNumbersOf(current, thisYear);
    await expect(current.getByRole('button', { name: look.next })).toBeDisabled();
    await expectToFit(current);

    await current.getByRole('button', { name: look.previous }).click();
    const earlier = cardOf(String(thisYear - 1));
    await expectNumbersOf(earlier, thisYear - 1);
    await expect(earlier.getByRole('button', { name: look.next })).toBeEnabled();
    await expectToFit(earlier);

    await earlier.getByRole('button', { name: look.card }).click();
    await expectNumbersOf(current, thisYear);
  });
}

// What the page's user did in a calendar year, from the API's lists, by the rules of the card.
async function yearOf(page: Page, year: number) {
  const range = `from=${year}-01-01&to=${year}-12-31`;
  const list = async <Item>(path: string) => {
    const response = await page.request.get(path);
    expect(response.ok()).toBe(true);
    return (await response.json()) as Item;
  };
  const activities = await list<ActivitySummaryResponse[]>(`/api/activities?${range}`);
  const sessions = await list<SessionSummaryResponse[]>(`/api/sessions?${range}`);
  const ofSports = (...sports: string[]) => activities.filter(({ sportType }) => sports.includes(sportType ?? ''));
  const rides = ofSports('Ride', 'GravelRide', 'MountainBikeRide', 'EMountainBikeRide', 'VirtualRide', 'EBikeRide');
  const walks = ofSports('Walk');
  // The list doesn't have the elevation gain.
  const rideDetails = await Promise.all(rides.map(({ id }) => list<ActivityDetailsResponse>(`/api/activities/${id}`)));
  const sum = (values: (number | null)[]) => values.reduce<number>((total, value) => total + (value ?? 0), 0);
  const kilometers = (meters: number) => Math.round(meters / 100) / 10;
  return {
    rideKilometers: kilometers(sum(rides.map(({ distanceMeters }) => distanceMeters))),
    rideElevationGain: Math.round(sum(rideDetails.map(({ elevationGainMeters }) => elevationGainMeters))),
    walkKilometers: kilometers(sum(walks.map(({ distanceMeters }) => distanceMeters))),
    walkMinutes: Math.round(sum(walks.map(({ movingTimeSeconds }) => movingTimeSeconds)) / 60),
    weightTrainings: sessions.length + ofSports('WeightTraining').length,
  };
}
