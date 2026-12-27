import { phone } from './charts';
import { expect, logIn, test } from './fixtures';
import { scrollAllTo } from './frame';

// Task 110, AC-16: the year card is the last on the start page, so if it got lower while a year loads, or when it can't be
// loaded, a page scrolled to its end would move the buttons away from the finger.
test('the year buttons stay under the finger while a year loads and when it fails', async ({ page, user }) => {
  await logIn(page, user);
  const lastYear = String(new Date().getFullYear() - 1);
  const { width } = page.viewportSize()!;

  for (const viewportWidth of [width, phone.width]) {
    // Low enough for the page to scroll, or the test would prove nothing.
    await page.setViewportSize({ width: viewportWidth, height: 480 });
    // Each answer for an earlier year waits here, to look at the card before it.
    let answer: (refused: boolean) => void = () => undefined;
    await page.route(/year-summary\?.*year=/, async (route) => {
      const refused = await new Promise<boolean>((resolve) => (answer = resolve));
      await (refused ? route.fulfill({ status: 500, json: {} }) : route.continue());
    });
    await page.goto('/');
    const current = page.getByRole('region', { name: 'This year', exact: true });
    await expect(current.locator('[data-part="value"]')).toHaveCount(7);
    const { scrolling } = await scrollAllTo(page, 'end');
    expect(Math.max(0, ...scrolling.map(({ scrolledBy }) => scrolledBy))).toBeGreaterThan(50);
    const previous = page.getByRole('button', { name: 'Previous year' });
    await expect(previous).toBeInViewport({ ratio: 1 });
    // The card's height too: a higher card wouldn't move the buttons, but the page would still jump.
    const measure = async () => ({
      button: await previous.boundingBox(),
      cardHeight: (await page.locator('app-year-card section').boundingBox())!.height,
    });
    const before = await measure();

    const asked = page.waitForRequest(/year-summary\?.*year=/);
    await previous.click();
    await asked;
    const earlier = page.getByRole('region', { name: lastYear, exact: true });
    await expect(earlier).toHaveAttribute('aria-busy', 'true');
    await expect(earlier.locator('[data-part="value"]')).toHaveCount(0);
    expect(await measure()).toEqual(before);

    answer(true);
    await expect(earlier.getByRole('alert')).toHaveText("Couldn't load the year's numbers.");
    expect(await measure()).toEqual(before);

    const askedAgain = page.waitForRequest(/year-summary\?.*year=/);
    await earlier.getByRole('button', { name: 'Try again' }).click();
    await askedAgain;
    await expect(earlier).toHaveAttribute('aria-busy', 'true');
    answer(false);
    await expect(earlier.locator('[data-part="value"]')).toHaveCount(7);
    expect(await measure()).toEqual(before);
    await page.unroute(/year-summary\?.*year=/);
  }
});
