import { expect, type Page } from '@playwright/test';

// Steps shared by the tests of the pages with a chart (Measures, Progress). A page with several names the card.

export const phone = { width: 390, height: 844 };

// The drawing of the card with this title; without one, the page's only drawing.
function drawingOf(page: Page, card?: string) {
  return (card === undefined ? page : page.getByRole('region', { name: card })).locator('app-lines-chart');
}

// The box at the tapped date, hidden from screen readers and so from roles, and its row of one line.
export function chartBox(page: Page, card?: string) {
  return drawingOf(page, card).getByTestId('chart-box');
}
export function boxRow(page: Page, line: string, card?: string) {
  // The whole name: "Ride" is in "All rides" too.
  return chartBox(page, card)
    .locator('[data-row]')
    .filter({ has: page.getByText(line, { exact: true }) });
}

export async function expectBoxInsideCard(page: Page, card: string) {
  const edges = await page.getByRole('region', { name: card }).boundingBox();
  const box = await chartBox(page, card).boundingBox();
  expect(box!.x).toBeGreaterThanOrEqual(edges!.x);
  expect(box!.x + box!.width).toBeLessThanOrEqual(edges!.x + edges!.width);
  expect(box!.y).toBeGreaterThanOrEqual(edges!.y);
  expect(box!.y + box!.height).toBeLessThanOrEqual(edges!.y + edges!.height);
  // Nor over the legend, under the drawing.
  const drawing = await drawingOf(page, card).boundingBox();
  expect(box!.y + box!.height).toBeLessThanOrEqual(drawing!.y + drawing!.height);
}

// Nothing of the card is wider than its place. The page scrolls in an element of its own, so <html> alone would not tell.
export async function expectNoSidewaysScroll(page: Page, card: string) {
  const overflows = await page.getByRole('region', { name: card }).evaluate((region) => {
    const widths: number[] = [];
    for (let element: Element | null = region; element; element = element.parentElement) {
      widths.push(element.scrollWidth - element.clientWidth);
    }
    return widths;
  });
  expect(Math.max(...overflows)).toBe(0);
}

// The drawing follows the size of the page.
export async function resizeTo(page: Page, viewport: { width: number; height: number }, card?: string) {
  await page.setViewportSize(viewport);
  await expect
    .poll(async () => {
      const drawing = drawingOf(page, card);
      const [place, drawn] = [await drawing.boundingBox(), await drawing.locator('svg').first().boundingBox()];
      return Math.abs(place!.width - drawn!.width);
    })
    .toBeLessThan(1);
}

// Taps the drawing at its left or right end, where the first and the last date are.
export async function tapChart(page: Page, end: 'first' | 'last', card?: string) {
  const drawing = drawingOf(page, card);
  await drawing.scrollIntoViewIfNeeded();
  const { width, height } = (await drawing.boundingBox())!;
  await drawing.click({ position: { x: end === 'first' ? 45 : width - 20, y: height / 3 } });
}

// The colours of the drawn lines and markers.
export function drawnColours(page: Page, card?: string) {
  return drawingOf(page, card)
    .locator('[data-testid="drawn-lines"] svg path')
    .evaluateAll((paths) => paths.map((path) => getComputedStyle(path).stroke));
}
