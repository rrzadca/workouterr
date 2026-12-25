import type { Locator, Page } from '@playwright/test';
import type { UpdateSettingsRequest } from '@workouterr/api-client';
import { createRoutine, expect, findExercise, logIn, startRoutine, test, type TestUser } from './fixtures';

// The buttons in the pages' top bars (task 90). Their sizes need a real browser: the unit tests' one lays nothing out.
// The iPad is held as the Playwright project says, so each test here sees one of its two orientations.

const phoneUpright = { width: 375, height: 667 }; // the narrowest iPhone still supported (SE)
const phoneSideways = { width: phoneUpright.height, height: phoneUpright.width };

const languages = ['en', 'pl'] as const;
type Language = (typeof languages)[number];

const listPages = [
  {
    path: '/exercises',
    title: { en: 'Exercises', pl: 'Ćwiczenia' },
    addButton: { en: 'New exercise', pl: 'Nowe ćwiczenie' },
  },
  {
    path: '/routines',
    title: { en: 'Routines', pl: 'Rutyny' },
    addButton: { en: 'New routine', pl: 'Nowa rutyna' },
  },
  {
    path: '/plans',
    title: { en: 'Training plans', pl: 'Plany treningowe' },
    addButton: { en: 'New plan', pl: 'Nowy plan' },
  },
];
type ListPage = (typeof listPages)[number];

const sessionButtons = {
  en: ['Discard', 'Finish session'],
  pl: ['Odrzuć', 'Zakończ trening'],
};

const smallControlHeight = 44;

for (const listPage of listPages) {
  test(`the top bar of ${listPage.title.en} has smaller controls with space around them`, async ({ page, user }) => {
    const ipad = page.viewportSize()!;
    await logIn(page, user);

    for (const language of languages) {
      await saveSettings(page, { language });
      for (const viewport of [ipad, phoneUpright, phoneSideways]) {
        await test.step(`${language}, ${viewport.width} × ${viewport.height}`, async () => {
          await page.setViewportSize(viewport);
          const { bar, title, addButton, viewSwitch } = await openListPage(page, listPage, language);

          const button = await boxOf(addButton);
          expect(button.height).toBeCloseTo(smallControlHeight, 0);

          const choices = await viewSwitch.locator('label').all();
          expect(choices).toHaveLength(2);
          for (const choice of choices) {
            expect((await boxOf(choice)).height).toBeGreaterThanOrEqual(smallControlHeight);
            expect(await fontSizeOf(choice)).toBe(await fontSizeOf(addButton));
          }

          if (viewport === ipad) {
            const barBox = await boxOf(bar);
            expect(barBox.height).toBeCloseTo(60, 0);
            expect(button.y - barBox.y).toBeGreaterThanOrEqual(7);
            expect(barBox.y + barBox.height - (button.y + button.height)).toBeGreaterThanOrEqual(7);
            await expectOneLine(title);
          }

          if (viewport === phoneUpright) {
            const titleBox = await boxOf(title);
            const switchBox = await boxOf(viewSwitch);
            // The first row: the title's middle is level with the button's. The second: the switch, wholly below both.
            expect(titleBox.y + titleBox.height / 2).toBeCloseTo(button.y + button.height / 2, 0);
            expect(switchBox.y).toBeGreaterThanOrEqual(button.y + button.height);
            for (const box of [titleBox, button, switchBox]) {
              expect(box.x).toBeGreaterThanOrEqual(0);
              expect(box.x + box.width).toBeLessThanOrEqual(viewport.width);
            }
            // `main` is what scrolls, not the window.
            const overflow = await page.locator('main').evaluate((main) => main.scrollWidth - main.clientWidth);
            expect(overflow).toBeLessThanOrEqual(0);
          }
        });
      }
    }
  });
}

test('a tap near the top edge of "Archived" shows the archive', async ({ page, user }) => {
  await logIn(page, user);
  const { viewSwitch } = await openListPage(page, listPages[2], 'en');
  const archived = await boxOf(viewSwitch.locator('label').filter({ hasText: 'Archived' }));

  // 3 px inside a 44 px high target, measured from its middle, so a lower one is missed.
  const middle = archived.y + archived.height / 2;
  await page.touchscreen.tap(archived.x + archived.width / 2, middle - smallControlHeight / 2 + 3);

  await expect(page.getByText('The archive is empty.')).toBeVisible();
});

test('the buttons in the live session’s top bar are smaller and wholly on screen', async ({ page, user }) => {
  const ipad = page.viewportSize()!;
  await startSession(page, user);

  for (const language of languages) {
    await saveSettings(page, { language });
    await openSession(page, language);
    for (const viewport of [ipad, phoneUpright, phoneSideways]) {
      await test.step(`${language}, ${viewport.width} × ${viewport.height}`, async () => {
        await page.setViewportSize(viewport);
        for (const name of sessionButtons[language]) {
          const button = page.getByRole('button', { name, exact: true });
          await expect(button).toBeInViewport({ ratio: 1 });
          expect((await boxOf(button)).height).toBeCloseTo(smallControlHeight, 0);
        }
      });
    }
  }
});

// Outside the top bars nothing shrinks: the size is set on the bars' buttons, not in the shared tokens.
test('a routine’s Start button keeps its size', async ({ page, user }) => {
  await logIn(page, user);
  await createPushDay(page);
  await openListPage(page, listPages[1], 'en');

  expect((await boxOf(page.getByRole('button', { name: 'Start', exact: true }))).height).toBeCloseTo(56, 0);
});

// For the owner to look at: whether the bars look right is a matter of taste. The pictures are in `test-results/`.
test('pictures of the top bars, in both themes and languages', async ({ page, user }, testInfo) => {
  const ipad = page.viewportSize()!;
  await startSession(page, user);

  for (const theme of ['light', 'dark'] as const) {
    for (const language of languages) {
      await saveSettings(page, { theme, language });
      for (const [device, viewport] of Object.entries({ ipad, phone: phoneUpright })) {
        await page.setViewportSize(viewport);
        const takePicture = async (pageName: string) => {
          await expect(page.locator('html')).toHaveAttribute('data-theme', theme);
          const name = `${pageName}-${device}-${theme}-${language}.png`;
          const path = testInfo.outputPath(name);
          await page.screenshot({
            path,
            clip: { x: 0, y: 0, width: viewport.width, height: 180 },
            animations: 'disabled', // the add button fades in from its disabled look once the list has loaded
          });
          await testInfo.attach(name, { path, contentType: 'image/png' });
        };
        for (const listPage of listPages) {
          await openListPage(page, listPage, language);
          await takePicture(listPage.path.slice(1));
        }
        await openSession(page, language);
        await takePicture('session');
      }
    }
  }
});

/** Saves settings on the account, through the API; the next page load shows them. */
async function saveSettings(page: Page, settings: UpdateSettingsRequest) {
  const response = await page.request.patch('/api/settings', {
    data: settings,
    headers: { Origin: new URL(page.url()).origin },
  });
  expect(response.ok()).toBe(true);
}

/** Loads the page and waits until it shows in the language; returns its top bar and the controls in it. */
async function openListPage(page: Page, listPage: ListPage, language: Language) {
  await page.goto(listPage.path);
  const title = page.getByRole('heading', { level: 1, name: listPage.title[language], exact: true });
  await expect(title).toBeVisible();
  const bar = title.locator('..');
  const addButton = bar.getByRole('button', { name: listPage.addButton[language], exact: true });
  await expect(addButton).toBeEnabled();
  return { bar, title, addButton, viewSwitch: bar.getByRole('radiogroup') };
}

async function openSession(page: Page, language: Language) {
  await page.goto('/session');
  await expect(page.getByRole('button', { name: sessionButtons[language][1], exact: true })).toBeVisible();
}

async function createPushDay(page: Page) {
  const benchPress = await findExercise(page, 'Bench press');
  await createRoutine(page, {
    name: 'Push day',
    entries: [{ exerciseId: benchPress.id, sets: 2, restSeconds: 60, repLadder: [8, 10, 12] }],
  });
}

/** Logs in and starts a session, saved on the server, so a new page load finds it. */
async function startSession(page: Page, user: TestUser) {
  await logIn(page, user);
  await createPushDay(page);
  await startRoutine(page, 'Push day');
  await expect
    .poll(async () => (await page.request.get('/api/sessions/in-progress')).status(), { message: 'session saved' })
    .toBe(200);
}

async function boxOf(element: Locator) {
  const box = await element.boundingBox();
  if (!box) {
    throw new Error('The element is not on the page.');
  }
  return box;
}

function fontSizeOf(element: Locator) {
  return element.evaluate((node) => getComputedStyle(node).fontSize);
}

async function expectOneLine(text: Locator) {
  const lineHeight = await text.evaluate((node) => parseFloat(getComputedStyle(node).lineHeight));
  expect((await boxOf(text)).height).toBeLessThan(lineHeight * 1.5);
}
