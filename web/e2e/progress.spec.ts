import type { Locator, Page } from '@playwright/test';
import {
  boxRow,
  chartBox,
  chartTotal,
  drawnColours,
  drawnLabels,
  drawnTrend,
  expectBoxInsideCard,
  expectHeaderInsideCard,
  expectLineColours,
  expectNoSidewaysScroll,
  phone,
  pickOption,
  resizeTo,
  hoverChart,
  hoverFirstBox,
  leaveChart,
  tapChart,
} from './charts';
import {
  chooseLanguage,
  createExercise,
  createPlan,
  createRoutine,
  expandSettingsCard,
  expect,
  expectOpenedForBodyDetails,
  findExercise,
  importActivityArchive,
  logIn,
  makeActivePlan,
  openFromSidebar,
  replaceActivityArchive,
  saveFinishedSession,
  test,
  type TestUser,
  typeInto,
} from './fixtures';

// Plan task 74's "done when": a user with finished sessions of two exercises turns "Show in progress" on for both, sees
// two lines and the real values after a tap (the volume, the change and what was lifted since task 103), and turns one off again. Once in English and the light theme, once in
// Polish and the dark one.

interface Words {
  exercises: string;
  /** In the sidebar; the page's own title is `progress`. */
  link: string;
  progress: string;
  option: string;
  save: string;
  card: string;
}

// Early enough in the day that the session's local date is never in doubt.
function daysAgo(days: number) {
  const date = new Date();
  date.setDate(date.getDate() - days);
  date.setHours(9, 0, 0, 0);
  return date;
}

const threeSets = (weight: number, reps: number) => Array.from({ length: 3 }, () => ({ weight, reps }));

// Two sessions a week apart: the squat goes from 1080 to 1440 kg, the bench press from 900 to 787.5 kg.
async function saveTwoSessions(page: Page) {
  const [squat, bench] = [await findExercise(page, 'Back squat'), await findExercise(page, 'Bench press')];
  const routine = await createRoutine(page, {
    name: 'Push',
    entries: [{ exerciseId: squat.id, sets: 3, repLadder: [6, 8, 10] }],
  });
  for (const [days, squatSets, benchSets] of [
    [8, threeSets(60, 6), threeSets(50, 6)],
    [1, threeSets(60, 8), threeSets(52.5, 5)],
  ] as const) {
    await saveFinishedSession(page, routine.id, daysAgo(days), [
      { exerciseId: squat.id, sets: [...squatSets] },
      { exerciseId: bench.id, sets: [...benchSets] },
    ]);
  }
}

// In the exercise's form, from the Exercises page.
async function setOption(page: Page, words: Words, exercise: string, on: boolean) {
  await page.getByRole('listitem').getByRole('button', { name: exercise }).click();
  const dialog = page.getByRole('dialog', { name: exercise });
  await dialog.getByRole('switch', { name: words.option }).setChecked(on);
  await dialog.getByRole('button', { name: words.save }).click();
  await expect(dialog).toBeHidden();
}

test('charts the volume of the chosen exercises, in English and the light theme', async ({ page, user }) => {
  const words: Words = {
    exercises: 'Exercises',
    link: 'Charts',
    progress: 'Progress',
    option: 'Show in progress',
    save: 'Save',
    card: 'Exercises volume',
  };
  await page.emulateMedia({ colorScheme: 'light' });
  await logIn(page, user);
  await saveTwoSessions(page);

  // Nothing is chosen yet: the card leads to the exercises. Above it only what the sessions'
  // loads make (task 91): no records (task 76).
  await openFromSidebar(page, words.link);
  const card = page.getByRole('region', { name: words.card });
  await expect(card).toBeVisible();
  await expect(page.getByRole('heading', { level: 2 })).toHaveText(['Fitness and form', words.card]);
  await card.getByRole('link', { name: 'Go to Exercises' }).click();
  await expect(page.getByRole('heading', { name: words.exercises, level: 1 })).toBeVisible();
  await setOption(page, words, 'Back squat', true);
  await setOption(page, words, 'Bench press', true);

  await openFromSidebar(page, words.link);
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'light');
  await expect(card.getByRole('listitem')).toHaveText(['Back squat', 'Bench press']);
  await expect.poll(() => drawnColours(page, words.card)).toContain('rgb(184, 50, 95)');
  expect(await drawnColours(page, words.card)).toContain('rgb(60, 65, 174)');
  await expect(chartBox(page, words.card)).toHaveCount(0);

  for (const viewport of [page.viewportSize()!, phone]) {
    await resizeTo(page, viewport, words.card);
    // Task 79, AC-9: with a mouse.
    await hoverChart(page, 'first', words.card);
    await expect(boxRow(page, 'Back squat', words.card)).toContainText(/1,080 kg\s*0\.0%\s*60 kg × 6 reps × 3 sets/);
    await expectBoxInsideCard(page, words.card);
    await hoverFirstBox(page, words.card);
    await expect(boxRow(page, 'Back squat', words.card)).toContainText(/1,080 kg\s*0\.0%\s*60 kg × 6 reps × 3 sets/);
    await hoverChart(page, 'last', words.card);
    await expect(boxRow(page, 'Back squat', words.card)).toContainText(/1,440 kg\s*\+33\.3%\s*60 kg × 8 reps × 3 sets/);
    await expectBoxInsideCard(page, words.card);
    await leaveChart(page, words.card);
    await expect(chartBox(page, words.card)).toHaveCount(0);
    // With a finger.
    await tapChart(page, 'first', words.card);
    await expect(boxRow(page, 'Back squat', words.card)).toContainText(/1,080 kg\s*0\.0%\s*60 kg × 6 reps × 3 sets/);
    await expectBoxInsideCard(page, words.card);
    await tapChart(page, 'last', words.card);
    await expect(boxRow(page, 'Back squat', words.card)).toContainText(/1,440 kg\s*\+33\.3%\s*60 kg × 8 reps × 3 sets/);
    await expect(boxRow(page, 'Bench press', words.card)).toContainText(
      /788 kg\s*-12\.5%\s*52\.5 kg × 5 reps × 3 sets/,
    );
    await expectBoxInsideCard(page, words.card);
    // The marked date again.
    await tapChart(page, 'last', words.card);
    await expect(chartBox(page, words.card)).toHaveCount(0);
  }
  await tapChart(page, 'last', words.card);
  await card.getByRole('radio', { name: '1 year' }).check();
  await expect(chartBox(page, words.card)).toHaveCount(0);

  await page.goto('/exercises');
  await setOption(page, words, 'Back squat', false);
  await page.goto('/progress');
  await expect(card.getByRole('listitem')).toHaveText(['Bench press']);
});

test('works in Polish, with decimal commas, in the dark theme', async ({ page, user }) => {
  const words: Words = {
    exercises: 'Ćwiczenia',
    link: 'Wykresy',
    progress: 'Postęp',
    option: 'Pokazuj w postępach',
    save: 'Zapisz',
    card: 'Objętość ćwiczeń',
  };
  await page.emulateMedia({ colorScheme: 'dark' });
  await logIn(page, user);
  await saveTwoSessions(page);
  await chooseLanguage(page, 'Polski', 'Ustawienia');
  // `openFromSidebar` finds the menu button by its English name: the addresses open the pages here.
  await page.goto('/exercises');
  await expect(page.getByRole('heading', { name: words.exercises, level: 1 })).toBeVisible();
  await setOption(page, words, 'Back squat', true);
  await setOption(page, words, 'Bench press', true);

  await page.goto('/progress');
  await expect(page.getByRole('heading', { name: words.progress, level: 1 })).toBeVisible();
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
  const card = page.getByRole('region', { name: words.card });
  await expect(card.getByRole('listitem')).toHaveText(['Back squat', 'Bench press']);
  await expect.poll(() => drawnColours(page, words.card)).toContain('rgb(210, 77, 117)');

  for (const viewport of [page.viewportSize()!, phone]) {
    await resizeTo(page, viewport, words.card);
    await tapChart(page, 'last', words.card);
    await expect(boxRow(page, 'Back squat', words.card)).toContainText(
      /1440 kg\s*\+33,3%\s*60 kg × 8 powt\. × 3 serie/,
    );
    await expect(boxRow(page, 'Bench press', words.card)).toContainText(
      /788 kg\s*-12,5%\s*52,5 kg × 5 powt\. × 3 serie/,
    );
    await expectBoxInsideCard(page, words.card);
    await tapChart(page, 'last', words.card);
    await expect(chartBox(page, words.card)).toHaveCount(0);
  }

  await page.goto('/exercises');
  await setOption(page, words, 'Bench press', false);
  await page.goto('/progress');
  await expect(card.getByRole('listitem')).toHaveText(['Back squat']);
});

// AC-26; task 103, AC-16: the box at its tallest and widest, a row per line, each with what was lifted under it, after a date
// but for the last session's. One exercise had other reps in each of its ten sets, the longest text there is.
test('the box holds six lines with long names inside the drawing', async ({ page, user }) => {
  const names = [
    'Martwy ciąg rumuński ze sztangą na podwyższeniu',
    'Przysiad bułgarski z hantlami na ławce poziomej',
    'Wiosłowanie sztangą w opadzie tułowia podchwytem',
    'Wyciskanie hantli na ławce skośnej dodatniej',
    'Wyciskanie sztangi nad głowę w staniu rozkrocznym',
    'Zakroki ze sztangą na plecach naprzemiennie',
  ];
  await logIn(page, user);
  const exercises = [];
  for (const name of names) {
    exercises.push(
      await createExercise(page, {
        name,
        metrics: 'WEIGHT_REPS',
        muscleGroups: ['LEGS'],
        weightStep: 2.5,
        showInProgress: true,
      }),
    );
  }
  const routine = await createRoutine(page, {
    name: 'Push',
    entries: [{ exerciseId: (await findExercise(page, 'Bench press')).id, sets: 3, repLadder: [6, 8, 10] }],
  });
  const ids = exercises.map(({ id }) => id);
  const done = (weight: number, exerciseIds: string[]) =>
    exerciseIds.map((exerciseId) => ({
      exerciseId,
      sets: Array.from({ length: 10 }, (_, index) => ({ weight, reps: exerciseId === ids[2] ? 38 - index : 33 })),
    }));
  await saveFinishedSession(page, routine.id, daysAgo(15), done(137, ids));
  await saveFinishedSession(page, routine.id, daysAgo(8), done(374.5, ids));
  await saveFinishedSession(page, routine.id, daysAgo(1), done(374.5, ids.slice(5)));
  const archived = await page.request.post(`/api/exercises/${ids[0]}/archive`, {
    headers: { Origin: new URL(page.url()).origin },
  });
  expect(archived.ok()).toBe(true);
  await chooseLanguage(page, 'Polski', 'Ustawienia');
  await page.goto('/progress');
  const card = 'Objętość ćwiczeń';
  const region = page.getByRole('region', { name: card });
  await expect(region.getByTestId('drawn-lines').locator('svg')).toBeVisible();
  // The legend has every name whole.
  await expect(region.getByRole('listitem')).toHaveText([`${names[0]} (zarchiwizowane)`, ...names.slice(1)]);

  for (const viewport of [page.viewportSize()!, phone]) {
    await resizeTo(page, viewport, card);
    await tapChart(page, 'last', card);
    await expect(chartBox(page, card).locator('[data-row]')).toHaveCount(6);
    await expect(chartBox(page, card).locator('[data-part="date"]')).toHaveCount(5);
    await expect(boxRow(page, names[1], card)).toContainText(
      /123\s585 kg\s*\+173,4%[^%]*374,5 kg × 33 powt\. × 10 serii/,
    );
    await expect(boxRow(page, names[2], card)).toContainText('374,5 kg × 38, 37, 36, 35, 34, 33, 32, 31, 30, 29 powt.');
    await expectBoxInsideCard(page, card);
    await expectNoSidewaysScroll(page, card);
    await tapChart(page, 'last', card);
    await expect(chartBox(page, card)).toHaveCount(0);
  }
});

// Task 129, AC-21, the plan task's "done when"
test('charts the weight lifted in a session of the plan, as its details have it', async ({ page, user }) => {
  await logIn(page, user);
  const benchPress = await findExercise(page, 'Bench press');
  const routine = await createRoutine(page, {
    name: 'Push day',
    entries: [{ exerciseId: benchPress.id, sets: 1, restSeconds: 60, repLadder: [8, 10, 12] }],
  });
  await makeActivePlan(page, routine.id);
  await page.goto('/progress');
  await expect(page.getByRole('region', { name: 'Exercises volume' })).toBeVisible();
  await expect(page.getByRole('region', { name: 'Sessions volume' })).toHaveCount(0);

  await page.goto('/');
  await page.getByRole('button', { name: 'Start session' }).click();
  const exercise = page.getByRole('article', { name: 'Bench press' });
  // Below 1000 kg the details and the chart write it the same.
  await typeInto(exercise.getByRole('textbox', { name: 'Set 1, weight', exact: true }), '41.25');
  await typeInto(exercise.getByRole('textbox', { name: 'Set 1, reps', exact: true }), '10');
  await exercise.getByRole('button', { name: 'Log set 1' }).click();
  await page.getByRole('dialog', { name: 'Bench press: note and mark' }).getByRole('button', { name: 'Done' }).click();
  await page.getByRole('dialog', { name: 'All sets done' }).getByRole('button', { name: 'Finish session' }).click();
  await expect(page.getByRole('heading', { name: 'Home' })).toBeVisible();

  await openFromSidebar(page, 'History');
  await page
    .getByRole('region', { name: 'Sessions and activities' })
    .getByRole('button', { name: /^Gym session/ })
    .click();
  const details = page.getByRole('dialog', { name: 'Push day' });
  await expect(details.getByText('Weight lifted: 412.5 kg')).toBeVisible();
  await details.getByRole('button', { name: 'Close' }).click();

  await openFromSidebar(page, 'Charts');
  const card = 'Sessions volume';
  await expect(page.getByRole('region', { name: card }).getByRole('listitem')).toHaveText(['Strength']);
  await tapChart(page, 'last', card);
  await expect(boxRow(page, 'Strength', card)).toContainText(/412\.5 kg\s*Push day/);
});

// Task 130, AC-17, the plan task's "done when"
test('shows one training plan of the sessions volume, and all again, each with its trend', async ({ page, user }) => {
  await logIn(page, user);
  const benchPress = await findExercise(page, 'Bench press');
  for (const [name, lastDay, weights] of [
    ['Summer', 2, [30, 40, 50]],
    ['Winter', 1, [60, 65, 70]],
  ] as const) {
    const routine = await createRoutine(page, {
      name: `${name} day`,
      entries: [{ exerciseId: benchPress.id, sets: 1, repLadder: [8, 10, 12] }],
    });
    const plan = await createPlan(page, name, [routine.id]);
    for (const [index, weight] of weights.entries()) {
      const sets = [{ weight, reps: 10 }];
      const startedAt = daysAgo(lastDay + 7 * (2 - index));
      await saveFinishedSession(page, routine.id, startedAt, [{ exerciseId: benchPress.id, sets }], plan.entries[0].id);
    }
  }
  await page.goto('/progress');
  const card = 'Sessions volume';
  const region = page.getByRole('region', { name: card });
  const legend = region.getByRole('listitem');
  const expectBoth = async () => {
    await expect(legend).toHaveText(['Summer', 'Winter', 'Trend: Summer', 'Trend: Winter']);
    await expect(region.getByText('Trend: Summer, from 300 kg to 500 kg.')).toHaveCount(1);
    await expect(region.getByText('Trend: Winter, from 600 kg to 700 kg.')).toHaveCount(1);
    await expect(drawnTrend(page, card)).toHaveCount(2);
    await tapChart(page, 'last', card);
    await expect(chartBox(page, card).locator('[data-row]')).toHaveCount(2);
  };

  await expectBoth();
  const winterColour = await drawnTrend(page, card).last().getAttribute('stroke');
  // With the box open, which closes.
  await pickOption(page, card, 'Training plan', 'Winter');
  await expect(chartBox(page, card)).toHaveCount(0);
  await expect(legend).toHaveText(['Winter', 'Trend']);
  await expect(region.getByText('Trend: from 600 kg to 700 kg.')).toHaveCount(1);
  await expect(drawnTrend(page, card)).toHaveCount(1);
  await expect(drawnTrend(page, card)).toHaveAttribute('stroke', winterColour!);
  await expect(region.locator('tbody tr')).toHaveCount(3);
  await tapChart(page, 'last', card);
  await expect(chartBox(page, card).locator('[data-row]')).toHaveCount(1);
  await expect(boxRow(page, 'Winter', card)).toContainText(/700 kg\s*Winter day/);

  await pickOption(page, card, 'Training plan', 'All plans');
  await expectBoth();
});

// Task 129, AC-22, and task 130, AC-18: names as long as they can be, in the language with the longer "(archived)".
test('the box of the sessions volume holds two plans with long names inside the drawing', async ({ page, user }) => {
  const longName = (start: string) => `${start} ${'siła i wytrzymałość na zimę '.repeat(5)}`.slice(0, 99) + 'X';
  await logIn(page, user);
  const benchPress = await findExercise(page, 'Bench press');
  const plans = [];
  for (const [name, days] of [
    ['Jesień', 8],
    ['Zima', 1],
  ] as const) {
    const routine = await createRoutine(page, {
      name: longName(`Trening ${name}`),
      entries: [{ exerciseId: benchPress.id, sets: 3, repLadder: [8, 10, 12] }],
    });
    const plan = await createPlan(page, longName(name), [routine.id]);
    const sets = Array.from({ length: 10 }, () => ({ weight: 374.25, reps: 33 }));
    // Three, for a trend.
    for (const weeksBefore of [2, 1, 0]) {
      const startedAt = daysAgo(days + 14 * weeksBefore);
      await saveFinishedSession(page, routine.id, startedAt, [{ exerciseId: benchPress.id, sets }], plan.entries[0].id);
    }
    plans.push(plan);
  }
  const archived = await page.request.post(`/api/plans/${plans[0].id}/archive`, {
    headers: { Origin: new URL(page.url()).origin },
  });
  expect(archived.ok()).toBe(true);
  await chooseLanguage(page, 'Polski', 'Ustawienia');
  await page.goto('/progress');
  const card = 'Objętość treningów';
  const region = page.getByRole('region', { name: card });
  await expect(region.getByTestId('drawn-lines').locator('svg')).toBeVisible();
  const names = [`${longName('Jesień')} (zarchiwizowane)`, longName('Zima')];
  await expect(region.getByRole('listitem')).toHaveText([...names, ...names.map((name) => `Trend: ${name}`)]);
  await expect(region.getByRole('combobox')).toHaveCount(2);

  for (const viewport of [page.viewportSize()!, phone]) {
    await resizeTo(page, viewport, card);
    await tapChart(page, 'last', card);
    await expect(chartBox(page, card).locator('[data-row]')).toHaveCount(2);
    await expect(chartBox(page, card).locator('[data-part="date"]')).toHaveCount(1);
    await expect(boxRow(page, longName('Zima'), card)).toContainText(/123\s502,5 kg\s*Trening Zima/);
    await expectBoxInsideCard(page, card);
    await expectHeaderInsideCard(page, card);
    await expectNoSidewaysScroll(page, card);
    await tapChart(page, 'last', card);
    await expect(chartBox(page, card)).toHaveCount(0);

    for (const name of names) {
      await pickOption(page, card, 'Plan treningowy', name);
      await expect(region.getByRole('listitem')).toHaveText([name, 'Trend']);
      await expectHeaderInsideCard(page, card);
      await expectNoSidewaysScroll(page, card);
    }
    await pickOption(page, card, 'Plan treningowy', 'Wszystkie plany');
  }
});

// Task 76, AC-12: the bike chart's box at its tallest, every kind of ride and the total of them all, in the language with
// the longer names.
test('the box holds all six kinds of rides and their total inside the drawing', async ({ page, user }) => {
  await logIn(page, user);
  await importActivityArchive(
    page,
    ['Ride', 'Gravel Ride', 'Mountain Bike Ride', 'E-Mountain Bike Ride', 'Virtual Ride', 'E-Bike Ride'].flatMap(
      (sport) => [8, 1].map((days) => ({ name: sport, sport, startedAt: daysAgo(days) })),
    ),
  );
  await chooseLanguage(page, 'Polski', 'Ustawienia');
  await page.goto('/progress');
  const card = 'Dystanse rowerowe';
  // Weeks, so the two days of rides are never in one point.
  await page.getByRole('region', { name: card }).getByRole('radio', { name: '3 miesiące' }).check();
  await expect(page.getByRole('region', { name: card }).getByTestId('drawn-lines').locator('svg')).toBeVisible();

  for (const viewport of [page.viewportSize()!, phone]) {
    await resizeTo(page, viewport, card);
    await tapChart(page, 'first', card);
    await expect(chartBox(page, card).locator('[data-row]')).toHaveCount(7);
    // 34.709 km each, added up in metres.
    await expect(chartBox(page, card).locator('[data-row]').first()).toContainText(/Wszystkie jazdy\s*208,3 km/);
    await expect(boxRow(page, 'Jazda na e-MTB', card)).toContainText('34,7 km');
    await expectBoxInsideCard(page, card);
    await expectNoSidewaysScroll(page, card);
    await tapChart(page, 'first', card);
    await expect(chartBox(page, card)).toHaveCount(0);
  }
});

// Task 109, AC-6 and AC-7
for (const words of [
  {
    title: 'in English and the light theme',
    colorScheme: 'light',
    language: 'English',
    settings: 'Settings',
    card: 'Bike distances',
    weeks: '3 months',
    allRides: 'All rides',
    lines: ['Ride', 'Gravel Ride', 'Mountain Bike Ride', 'E-Mountain Bike Ride', 'Virtual Ride', 'E-Bike Ride'],
  },
  {
    title: 'in Polish and the dark theme',
    colorScheme: 'dark',
    language: 'Polski',
    settings: 'Ustawienia',
    card: 'Dystanse rowerowe',
    weeks: '3 miesiące',
    allRides: 'Wszystkie jazdy',
    lines: [
      'Jazda',
      'Jazda gravelowa',
      'Jazda na rowerze górskim',
      'Jazda na e-MTB',
      'Jazda wirtualna',
      'Jazda na rowerze elektrycznym',
    ],
  },
] as const) {
  test(`the rides' colours can be told apart, ${words.title}`, async ({ page, user }) => {
    await page.emulateMedia({ colorScheme: words.colorScheme });
    await logIn(page, user);
    await importActivityArchive(
      page,
      ['Ride', 'Gravel Ride', 'Mountain Bike Ride', 'E-Mountain Bike Ride', 'Virtual Ride', 'E-Bike Ride'].flatMap(
        (sport) => [8, 1].map((days) => ({ name: sport, sport, startedAt: daysAgo(days) })),
      ),
    );
    await chooseLanguage(page, words.language, words.settings);
    await page.goto('/progress');
    await expect(page.locator('html')).toHaveAttribute('data-theme', words.colorScheme);
    const card = page.getByRole('region', { name: words.card });
    // Weeks, so the two days of rides are never in one point, which would draw no line.
    await card.getByRole('radio', { name: words.weeks }).check();
    await expect(card.getByTestId('drawn-lines').locator('svg')).toBeVisible();

    for (const viewport of [page.viewportSize()!, phone]) {
      await resizeTo(page, viewport, words.card);
      // The lines of the weeks may still be on their way.
      await expect.poll(() => drawnColours(page, words.card)).not.toEqual([]);
      await expectLineColours(page, words.card, [...words.lines], words.allRides);
    }
  });
}

// Task 87, AC-17: two rides the year before last, none last year and one this year, of 34.709 km each. Not from a demo,
// whose rides can all be in one year.
for (const words of [
  {
    title: 'in English and the light theme',
    language: null,
    colorScheme: 'light',
    card: 'Bike distance by year',
    total: 'All rides',
    kilometers: { first: '69.4 km', last: '34.7 km' },
  },
  {
    title: 'in Polish and the dark theme',
    language: { name: 'Polski', settings: 'Ustawienia' },
    colorScheme: 'dark',
    card: 'Dystans rowerowy według lat',
    total: 'Wszystkie jazdy',
    kilometers: { first: '69,4 km', last: '34,7 km' },
  },
] as const) {
  test(`charts the rides of each year, ${words.title}`, async ({ page, user }) => {
    const { card, total, kilometers } = words;
    const thisYear = new Date().getFullYear();
    // At noon UTC, so on the same date on this device.
    const ride = (year: number, month: number) => ({ name: 'Ride', startedAt: new Date(Date.UTC(year, month, 1, 12)) });
    await page.emulateMedia({ colorScheme: words.colorScheme });
    await logIn(page, user);
    await importActivityArchive(page, [ride(thisYear - 2, 3), ride(thisYear - 2, 6), ride(thisYear, 0)]);
    if (words.language) {
      await chooseLanguage(page, words.language.name, words.language.settings);
    }

    await page.goto('/progress');
    await expect(page.locator('html')).toHaveAttribute('data-theme', words.colorScheme);
    const region = page.getByRole('region', { name: card });
    await expect(region.getByRole('listitem')).toHaveText([total]);
    await expect(region.getByRole('radio')).toHaveCount(0);
    const years = [thisYear - 2, thisYear - 1, thisYear].map(String);
    await expect(region.locator('tbody tr td:nth-child(2)')).toHaveText(years);
    await expect(region.locator('tbody tr td:nth-child(3)')).toHaveText([kilometers.first, '0 km', kilometers.last]);

    for (const viewport of [page.viewportSize()!, phone]) {
      await resizeTo(page, viewport, card);
      await expect.poll(() => drawnLabels(page, card)).toEqual(expect.arrayContaining(['0 km', ...years]));
      for (const [end, year] of [
        ['first', years[0]],
        ['last', years[2]],
      ] as const) {
        await tapChart(page, end, card);
        await expect(chartBox(page, card).locator('[data-part="heading"]')).toHaveText(year);
        await expect(boxRow(page, total, card)).toContainText(kilometers[end]);
        await expectBoxInsideCard(page, card);
        await expectNoSidewaysScroll(page, card);
        await tapChart(page, end, card);
        await expect(chartBox(page, card)).toHaveCount(0);
      }
    }
  });
}

// Task 93, AC-19: one, two and three rides in the last three whole years, so 34.7, 69.4 and 104.1 km, which are on one line.
// This year's ride isn't on it. With a year less there are two whole years, too few.
for (const words of [
  {
    title: 'in English and the light theme',
    language: { name: 'English', settings: 'Settings' },
    colorScheme: 'light',
    card: 'Bike distance by year',
    total: 'All rides',
    sentence: 'Trend: from 34.7 km to 104.1 km.',
    colour: 'rgb(87, 98, 105)',
  },
  {
    title: 'in Polish and the dark theme',
    language: { name: 'Polski', settings: 'Ustawienia' },
    colorScheme: 'dark',
    card: 'Dystans rowerowy według lat',
    total: 'Wszystkie jazdy',
    sentence: 'Trend: od 34,7 km do 104,1 km.',
    colour: 'rgb(147, 166, 174)',
  },
] as const) {
  test(`the rides of each year have a trend, ${words.title}`, async ({ page, user }) => {
    const { card, total, sentence, colour } = words;
    const thisYear = new Date().getFullYear();
    const rides = (year: number, count: number) =>
      Array.from({ length: count }, (_, month) => ({
        name: 'Ride',
        startedAt: new Date(Date.UTC(year, month, 1, 12)),
      }));
    const lastTwoYearsAndThis = [...rides(thisYear - 2, 2), ...rides(thisYear - 1, 3), ...rides(thisYear, 1)];
    await page.emulateMedia({ colorScheme: words.colorScheme });
    await logIn(page, user);
    await replaceActivityArchive(page, [...rides(thisYear - 3, 1), ...lastTwoYearsAndThis]);
    await chooseLanguage(page, words.language.name, words.language.settings);

    await page.goto('/progress');
    await expect(page.locator('html')).toHaveAttribute('data-theme', words.colorScheme);
    const region = page.getByRole('region', { name: card });
    for (const viewport of [page.viewportSize()!, phone]) {
      await resizeTo(page, viewport, card);
      await expect(region.getByRole('listitem')).toHaveText([total, 'Trend']);
      await expect(region.getByText(sentence)).toHaveCount(1);
      await expect(drawnTrend(page, card)).toHaveCount(1);
      await expect(drawnTrend(page, card)).toHaveCSS('stroke', colour);
      await expect(region.locator('tbody tr')).toHaveCount(4);
      await tapChart(page, 'last', card);
      await expect(chartBox(page, card).locator('[data-row]')).toHaveCount(1);
      await tapChart(page, 'last', card);
      await expectNoSidewaysScroll(page, card);
    }

    await replaceActivityArchive(page, lastTwoYearsAndThis);
    await page.reload();
    await expect(region.locator('tbody tr')).toHaveCount(3);
    await expect(region.getByRole('listitem')).toHaveText([total]);
    await expect(region).not.toContainText('Trend');
    await expect.poll(() => drawnLabels(page, card)).toContain('0 km');
    await expect(drawnTrend(page, card)).toHaveCount(0);
  });
}

// Task 91, AC-28, without the fatigue since task 102 (AC-10): a day with a session and a ride, then the ride's load from its heart rate once Settings has a resting
// one. Cleared again on the iPad, so the phone starts the same. The loads by hand: a gym hour is 37, the ride of 5548 s
// 121 by its sport, and 140 at 140 bpm between 50 and 190.
for (const words of [
  {
    title: 'in English and the light theme',
    language: 'English',
    colorScheme: 'light',
    settings: 'Settings',
    card: 'Fitness and form',
    lines: ['Fitness', 'Form'],
    hint: 'Add your resting heart rate in Settings for a better estimate.',
    details: 'Body details',
    restingHeartRate: 'Resting heart rate (bpm)',
    save: 'Save',
  },
  {
    title: 'in Polish and the dark theme',
    language: 'Polski',
    colorScheme: 'dark',
    settings: 'Ustawienia',
    card: 'Kondycja i forma',
    lines: ['Kondycja', 'Forma'],
    hint: 'Dodaj tętno spoczynkowe w Ustawieniach, żeby szacunek był dokładniejszy.',
    details: 'Dane o ciele',
    restingHeartRate: 'Tętno spoczynkowe (ud./min)',
    save: 'Zapisz',
  },
] as const) {
  test(`charts fitness and form, ${words.title}`, async ({ page, user }) => {
    const { card, lines } = words;
    await page.emulateMedia({ colorScheme: words.colorScheme });
    await logIn(page, user);
    const noon = daysAgo(8);
    noon.setHours(12);
    await importActivityArchive(page, [{ name: 'Forest ride', startedAt: noon }]);
    const squat = await findExercise(page, 'Back squat');
    const routine = await createRoutine(page, {
      name: 'Push',
      entries: [{ exerciseId: squat.id, sets: 3, repLadder: [6, 8, 10] }],
    });
    await saveFinishedSession(page, routine.id, daysAgo(8), [{ exerciseId: squat.id, sets: threeSets(60, 6) }]);
    const maximum = await page.request.patch('/api/settings/body-details', {
      data: { maxHeartRate: 190 },
      headers: { Origin: new URL(page.url()).origin },
    });
    expect(maximum.ok()).toBe(true);
    await chooseLanguage(page, words.language, words.settings);

    const region = page.getByRole('region', { name: card });
    const hint = region.getByRole('link', { name: words.hint });
    const details = page.locator('app-body-details-card');
    const restingHeartRate = details.getByLabel(words.restingHeartRate);
    async function saveRestingHeartRate(typed: string) {
      await restingHeartRate.fill(typed);
      const saved = page.waitForResponse(/body-details/);
      await details.getByRole('button', { name: words.save }).click();
      expect((await saved).ok()).toBe(true);
    }
    async function expectFirstDay(numbers: string[], loads: [string, string][]) {
      await tapChart(page, 'first', card);
      for (const [index, line] of lines.entries()) {
        await expect(boxRow(page, line, card).locator('[data-part="value"]')).toHaveText(numbers[index]);
      }
      const trainings = chartBox(page, card).locator('[data-day-row]');
      await expect(trainings).toHaveCount(loads.length);
      for (const [index, [name, load]] of loads.entries()) {
        await expect(trainings.nth(index).locator('[data-part]')).toHaveText([name, load]);
      }
      await expectBoxInsideCard(page, card);
      await expectNoSidewaysScroll(page, card);
      await tapChart(page, 'first', card);
      await expect(chartBox(page, card)).toHaveCount(0);
    }

    for (const viewport of [page.viewportSize()!, phone]) {
      await page.goto('/progress');
      await expect(page.locator('html')).toHaveAttribute('data-theme', words.colorScheme);
      await expect(page.getByRole('heading', { level: 2 }).first()).toHaveText(card);
      await expect(region.getByRole('listitem')).toHaveText([...lines]);
      await resizeTo(page, viewport, card);
      await expectFirstDay(
        ['4', '-19'],
        [
          ['Push', '37'],
          ['Forest ride', '121'],
        ],
      );

      await hint.click();
      // Task 134, AC-12
      await expectOpenedForBodyDetails(page, words.details);
      await saveRestingHeartRate('50');
      await page.goto('/progress');
      await resizeTo(page, viewport, card);
      await expect(hint).toHaveCount(0);
      await expectFirstDay(
        ['4', '-21'],
        [
          ['Push', '37'],
          ['Forest ride', '140'],
        ],
      );

      await page.goto('/settings');
      await expandSettingsCard(details);
      await expect(restingHeartRate).toHaveValue('50');
      await saveRestingHeartRate('');
    }
  });
}

// Task 92, AC-21: a session, a ride and a walk of 34.709 km each two years ago and this year, and none in between.
// Task 94, AC-10: the period each chart opens on, and the current year first in the select.
// Task 96, AC-6: the fitness has All in place of the select, which the volume and the distances keep.
for (const words of [
  {
    title: 'in English and the light theme',
    language: 'English',
    colorScheme: 'light',
    settings: 'Settings',
    select: 'Year',
    threeMonths: '3 months',
    oneYear: '1 year',
    all: 'All',
    noneIn: (year: string) => `Nothing in ${year}.`,
    fitness: 'Fitness and form',
    volume: { card: 'Exercises volume', value: /1,080 kg\s*0\.0%[^%]*60 kg × 6 reps × 3 sets/ },
    distances: [
      { card: 'Bike distances', line: 'Ride' },
      { card: 'Walking and running distances', line: 'Walk' },
    ],
    kilometers: '34.7 km',
    yearly: 'Bike distance by year',
  },
  {
    title: 'in Polish and the dark theme',
    language: 'Polski',
    colorScheme: 'dark',
    settings: 'Ustawienia',
    select: 'Rok',
    threeMonths: '3 miesiące',
    oneYear: '1 rok',
    all: 'Wszystko',
    noneIn: (year: string) => `Brak wpisów w ${year} roku.`,
    fitness: 'Kondycja i forma',
    volume: { card: 'Objętość ćwiczeń', value: /1080 kg\s*0,0%[^%]*60 kg × 6 powt\. × 3 serie/ },
    distances: [
      { card: 'Dystanse rowerowe', line: 'Jazda' },
      { card: 'Dystanse spacerów i biegów', line: 'Spacer' },
    ],
    kilometers: '34,7 km',
    yearly: 'Dystans rowerowy według lat',
  },
] as const) {
  const thisYear = new Date().getFullYear();
  const [first, empty, current] = [thisYear - 2, thisYear - 1, thisYear].map(String);

  async function trainTwoYearsApart(page: Page, user: TestUser) {
    // At noon UTC, so on the same date on this device.
    const starts = [new Date(Date.UTC(thisYear - 2, 3, 1, 12)), new Date(Date.UTC(thisYear, 0, 1, 12))];
    await page.emulateMedia({ colorScheme: words.colorScheme });
    await logIn(page, user);
    await importActivityArchive(
      page,
      starts.flatMap((startedAt) => ['Ride', 'Walk'].map((sport) => ({ name: sport, sport, startedAt }))),
    );
    const squat = await createExercise(page, {
      name: 'Squat',
      metrics: 'WEIGHT_REPS',
      muscleGroups: ['LEGS'],
      weightStep: 2.5,
      showInProgress: true,
    });
    const routine = await createRoutine(page, {
      name: 'Legs',
      entries: [{ exerciseId: squat.id, sets: 3, repLadder: [6, 8, 10] }],
    });
    for (const startedAt of starts) {
      await saveFinishedSession(page, routine.id, startedAt, [{ exerciseId: squat.id, sets: threeSets(60, 6) }]);
    }
    await chooseLanguage(page, words.language, words.settings);
  }

  async function expectFirstBoxIn(page: Page, card: string, year: string) {
    await tapChart(page, 'first', card);
    await expect(chartBox(page, card).locator('[data-part="heading"]')).toContainText(year);
    await expectBoxInsideCard(page, card);
    await expectNoSidewaysScroll(page, card);
  }

  test(`shows a picked year on each chart but the fitness, ${words.title}`, async ({ page, user }) => {
    const { select, volume, distances, kilometers } = words;
    const region = (card: string) => page.getByRole('region', { name: card });
    await trainTwoYearsApart(page, user);

    for (const viewport of [page.viewportSize()!, phone]) {
      await page.setViewportSize(viewport);
      await page.goto('/progress');
      await expect(page.locator('html')).toHaveAttribute('data-theme', words.colorScheme);
      await expect(region(words.yearly).getByRole('listitem')).toHaveCount(1);
      await expect(region(words.yearly).getByRole('combobox')).toHaveCount(0);

      for (const { card, line, value, firstPeriod } of [
        { card: volume.card, line: 'Squat', value: volume.value, firstPeriod: words.threeMonths },
        ...distances.map((distance) => ({ ...distance, value: kilometers, firstPeriod: words.oneYear })),
      ]) {
        const oneYear = region(card).getByRole('radio', { name: words.oneYear });
        const opened = region(card).getByRole('radio', { name: firstPeriod });
        await expect(region(card).getByRole('radio')).toHaveCount(2);
        await expect(opened).toBeChecked();
        await region(card).getByRole('combobox', { name: select }).click();
        await expect(page.getByRole('option')).toHaveText([select, current, empty, first]);
        await page.getByRole('option', { name: first, exact: true }).click();
        await expect(opened).not.toBeChecked();
        await expect(region(card).locator('tbody tr').first()).toContainText(first);
        await resizeTo(page, viewport, card);
        await expectHeaderInsideCard(page, card);
        await expectFirstBoxIn(page, card, first);
        await expect(boxRow(page, line, card)).toContainText(value);

        // With the box open, which closes.
        await pickOption(page, card, select, empty);
        await expect(region(card).getByText(words.noneIn(empty))).toBeVisible();
        await expect(chartBox(page, card)).toHaveCount(0);
        await expect(region(card).getByRole('listitem').filter({ hasText: line }).first()).toBeVisible();
        await expectNoSidewaysScroll(page, card);

        await pickOption(page, card, select, current);
        await expect(region(card).locator('tbody tr').first()).toBeAttached();
        await resizeTo(page, viewport, card);
        await tapChart(page, 'first', card);
        await expect(boxRow(page, line, card)).toContainText(value);

        await oneYear.check();
        await expect(region(card).getByRole('combobox', { name: select })).toHaveText(select);
        await expect(chartBox(page, card)).toHaveCount(0);
      }
    }
  });

  test(`shows the older training on All of the fitness, ${words.title}`, async ({ page, user }) => {
    const card = words.fitness;
    const region = page.getByRole('region', { name: card });
    const rows = region.locator('tbody tr');
    await trainTwoYearsApart(page, user);

    for (const viewport of [page.viewportSize()!, phone]) {
      await page.setViewportSize(viewport);
      await page.goto('/progress');
      await expect(page.locator('html')).toHaveAttribute('data-theme', words.colorScheme);
      // The years are here, so a select would be too.
      await expect(page.getByRole('combobox', { name: words.select })).toHaveCount(3);
      await expect(region.getByRole('combobox')).toHaveCount(0);
      await expect(region.getByRole('radio')).toHaveCount(3);
      await expect(region.getByRole('radio', { name: words.threeMonths })).toBeChecked();
      await expectHeaderInsideCard(page, card, null);
      await expectNoSidewaysScroll(page, card);

      await region.getByRole('radio', { name: words.oneYear }).check();
      // The screen readers' table has at least 52 Sundays for each of the two lines, so the year has come.
      await expect.poll(() => rows.count()).toBeGreaterThanOrEqual(104);
      await expect(rows.filter({ hasText: first })).toHaveCount(0);

      await region.getByRole('radio', { name: words.all }).check();
      await expect(rows.first()).toContainText(first);
      await resizeTo(page, viewport, card);
      await expectFirstBoxIn(page, card, first);
    }
  });
}

// Plan task 106's "done when": the total of all rides follows the period and the year, in the header, which stays whole.
// Task 108: the total stands in the middle of the card, where the card is wide enough for three equal columns.
for (const words of [
  {
    title: 'in English and the light theme',
    language: 'English',
    colorScheme: 'light',
    settings: 'Settings',
    card: 'Bike distances',
    subtitle: 'The total of each week, or of each month over a longer period.',
    label: 'All rides',
    select: 'Year',
    noneIn: (year: string) => `Nothing in ${year}.`,
    oneRide: '34.7 km',
    twoRides: '69.4 km',
    fiveDigits: '12,345.6 km',
  },
  {
    title: 'in Polish and the dark theme',
    language: 'Polski',
    colorScheme: 'dark',
    settings: 'Ustawienia',
    card: 'Dystanse rowerowe',
    subtitle: 'Suma z każdego tygodnia, a dla dłuższego okresu z każdego miesiąca.',
    label: 'Wszystkie jazdy',
    select: 'Rok',
    noneIn: (year: string) => `Brak wpisów w ${year} roku.`,
    oneRide: '34,7 km',
    twoRides: '69,4 km',
    fiveDigits: '12 345,6 km',
  },
] as const) {
  test(`has the total of all rides in the days shown, ${words.title}`, async ({ page, user }) => {
    const { card, subtitle, label, select, oneRide, twoRides, fiveDigits } = words;
    const thisYear = new Date().getFullYear();
    const [first, empty] = [thisYear - 2, thisYear - 1].map(String);
    const region = page.getByRole('region', { name: card });
    const total = chartTotal(page, card);
    // In the card, as the page can scroll.
    const placeOf = async (part: Locator) => {
      const [edges, box] = [(await region.boundingBox())!, (await part.boundingBox())!];
      return { x: box.x - edges.x, y: box.y - edges.y, width: box.width, height: box.height };
    };
    const heading = region.getByRole('heading', { level: 2 });
    const places = () =>
      Promise.all([heading, total, region.getByRole('radiogroup'), region.getByRole('combobox')].map(placeOf));
    // Of the text itself, as its element can be higher than one line.
    const linesOf = (part: Locator) =>
      part.evaluate((element) => {
        const text = document.createRange();
        text.selectNodeContents(element);
        return new Set([...text.getClientRects()].map((line) => Math.round(line.top))).size;
      });
    const expectWithinPixel = (actual: number, expected: number) =>
      expect(Math.abs(actual - expected)).toBeLessThanOrEqual(1);
    // Task 108, AC-1 to AC-5.
    const expectThreeColumns = async (isSelectUnderSwitch: boolean) => {
      const [title, number, periods, years] = await places();
      const header = await placeOf(total.locator('..'));
      const text = await placeOf(total.getByRole('definition'));
      const under = await placeOf(region.getByText(subtitle));
      const cardWidth = (await region.boundingBox())!.width;
      const rightEdge = header.x + header.width;

      expectWithinPixel(title.x, header.x);
      expectWithinPixel(number.x, header.x + header.width / 3);
      expectWithinPixel(number.width, header.width / 3);
      expectWithinPixel(number.x + number.width / 2, cardWidth / 2);
      expectWithinPixel(text.x + text.width / 2, cardWidth / 2);
      await expect(total).toHaveCSS('text-align', 'center');
      expectWithinPixel(years.x + years.width, rightEdge);
      if (isSelectUnderSwitch) {
        expectWithinPixel(periods.x + periods.width, rightEdge);
        expect(years.y).toBeGreaterThanOrEqual(periods.y + periods.height);
      } else {
        expect(years.x).toBeGreaterThanOrEqual(periods.x + periods.width);
        expect(years.y).toBeLessThan(periods.y + periods.height);
      }

      expect(await linesOf(heading)).toBe(1);
      const radios = await Promise.all((await region.getByRole('radio').all()).map(placeOf));
      expect(new Set(radios.map(({ y }) => Math.round(y))).size).toBe(1);
      expectWithinPixel(under.x, header.x);
      expect(under.y).toBeGreaterThanOrEqual(title.y + title.height);
      expect(under.x + under.width).toBeLessThanOrEqual(number.x + 1);
    };
    const expectWholeHeader = async () => {
      await expectHeaderInsideCard(page, card);
      await expectNoSidewaysScroll(page, card);
    };

    await page.emulateMedia({ colorScheme: words.colorScheme });
    await logIn(page, user);
    await importActivityArchive(
      page,
      // At noon UTC, so on the same date on this device. The first two are in no "1 year".
      [
        new Date(Date.UTC(thisYear - 2, 3, 1, 12)),
        new Date(Date.UTC(thisYear - 2, 7, 1, 12)),
        new Date(Date.UTC(thisYear, 0, 1, 12)),
      ].map((startedAt) => ({ name: 'Ride', sport: 'Ride', startedAt })),
    );
    await chooseLanguage(page, words.language, words.settings);

    const ipad = page.viewportSize()!;
    const computer = { width: 1440, height: 900 };
    for (const viewport of [ipad, phone, computer]) {
      await page.setViewportSize(viewport);
      await page.goto('/progress');
      await expect(page.locator('html')).toHaveAttribute('data-theme', words.colorScheme);
      await expect(total.getByRole('term')).toHaveText(label);
      await expect(total.getByRole('definition')).toHaveText(oneRide);
      await expectWholeHeader();

      const isWide = viewport !== phone && viewport.width > viewport.height;
      const atFirst = await places();
      if (isWide) {
        await expectThreeColumns(viewport === ipad);
      } else {
        const [title, number, periods, years] = atFirst;
        const header = await placeOf(total.locator('..'));
        const under = await placeOf(region.getByText(subtitle));
        expect(number.y).toBeCloseTo(title.y, 0);
        expect(number.x).toBeGreaterThanOrEqual(title.x + title.width);
        expectWithinPixel(number.x + number.width, header.x + header.width);
        await expect(total).toHaveCSS('text-align', 'right');
        expect(under.y).toBeGreaterThanOrEqual(number.y + number.height);
        expect(periods.y).toBeGreaterThanOrEqual(under.y + under.height);
        expect(years.y).toBeGreaterThanOrEqual(under.y + under.height);
      }

      await pickOption(page, card, select, first);
      await expect(total.getByRole('definition')).toHaveText(twoRides);
      await expectWholeHeader();
      expect(await places()).toEqual(atFirst);

      await pickOption(page, card, select, empty);
      await expect(region.getByText(words.noneIn(empty))).toBeVisible();
      await expect(total).toHaveText('');
      await expectWholeHeader();
      expect(await places()).toEqual(atFirst);

      await pickOption(page, card, select, select);
      await expect(total.getByRole('definition')).toHaveText(oneRide);

      // Task 108, AC-6: more kilometres than a test can ride.
      if (viewport === ipad && isWide) {
        const distances = /\/api\/progress\/distances\/bike\?/;
        await page.route(distances, async (route) => {
          const response = await route.fetch();
          await route.fulfill({ response, json: { ...(await response.json()), totalKilometers: 12_345.6 } });
        });
        await page.reload();
        await expect(total.getByRole('definition')).toHaveText(fiveDigits);
        expect(await linesOf(total.getByRole('definition'))).toBe(1);
        expect(await total.evaluate((place) => place.scrollWidth - place.clientWidth)).toBe(0);
        await expectThreeColumns(true);
        await expectWholeHeader();
        await page.unroute(distances);
      }
    }
  });
}
