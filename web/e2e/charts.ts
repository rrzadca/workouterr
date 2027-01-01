import { expect, type Locator, type Page } from '@playwright/test';
import { expectColoursApart } from './colours';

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

// Picks an option of one of the card's selects, which opens over the page: a year, or the name itself for none; or a plan.
export async function pickOption(page: Page, card: string, selectName: string, option: string) {
  await page.getByRole('region', { name: card }).getByRole('combobox', { name: selectName }).click();
  await page.getByRole('option', { name: option, exact: true }).click();
}

// The total in the card's header, or the place kept for it; not there on a chart without one.
export function chartTotal(page: Page, card: string) {
  return page.getByRole('region', { name: card }).getByTestId('chart-total');
}

// The title, the total if the chart has one, the periods' switch and what stands beside them (every select, unless given; null for nothing), all whole
// and none over another.
export async function expectHeaderInsideCard(
  page: Page,
  card: string,
  beside: Locator | null = page.getByRole('region', { name: card }).getByRole('combobox'),
) {
  const region = page.getByRole('region', { name: card });
  const edges = (await region.boundingBox())!;
  const parts = await Promise.all(
    [
      region.getByRole('heading', { level: 2 }),
      ...(await chartTotal(page, card).all()),
      region.getByRole('radiogroup'),
      ...((await beside?.all()) ?? []),
    ].map(async (part) => (await part.boundingBox())!),
  );
  for (const [index, part] of parts.entries()) {
    expect(part.x).toBeGreaterThanOrEqual(edges.x);
    expect(part.x + part.width).toBeLessThanOrEqual(edges.x + edges.width);
    for (const other of parts.slice(index + 1)) {
      const isApart =
        part.x + part.width <= other.x ||
        other.x + other.width <= part.x ||
        part.y + part.height <= other.y ||
        other.y + other.height <= part.y;
      expect(isApart).toBe(true);
    }
  }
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

// The drawing follows the size of the page. The mouse, still where the last click or tap was, goes to the corner first: if
// scrolling brings a chart under it, WebKit on Linux counts that as a hover, and the tap that follows closes the box it
// opened. Not in `tapChart`: after a tap the mouse is on the drawing, and taking it away would close the tapped box.
export async function resizeTo(page: Page, viewport: { width: number; height: number }, card?: string) {
  await page.mouse.move(0, 0);
  await page.setViewportSize(viewport);
  await expect
    .poll(async () => {
      const drawing = drawingOf(page, card);
      const [place, drawn] = [await drawing.boundingBox(), await drawing.locator('svg').first().boundingBox()];
      return Math.abs(place!.width - drawn!.width);
    })
    .toBeLessThan(1);
}

// On the drawing, at its left or right end, where the first and the last date are.
async function placeOnChart(page: Page, end: 'first' | 'last', card?: string) {
  const drawing = drawingOf(page, card);
  await drawing.scrollIntoViewIfNeeded();
  const { width, height } = (await drawing.boundingBox())!;
  return { drawing, position: { x: end === 'first' ? 45 : width - 20, y: height / 3 } };
}

// With a finger: Playwright's `click` is a mouse's, which does nothing here.
export async function tapChart(page: Page, end: 'first' | 'last', card?: string) {
  const { drawing, position } = await placeOnChart(page, end, card);
  await drawing.tap({ position });
}

// With a mouse, which stays there until `leaveChart`.
export async function hoverChart(page: Page, end: 'first' | 'last', card?: string) {
  const { drawing, position } = await placeOnChart(page, end, card);
  await drawing.hover({ position });
}

// The mouse goes onto the box open at the first date, at its edge beside the line, so that date is still the nearest.
export async function hoverFirstBox(page: Page, card?: string) {
  const { x, y, height } = (await chartBox(page, card).boundingBox())!;
  await page.mouse.move(x + 5, y + height / 2);
}

// The mouse goes up from the drawing, onto the rest of the card.
export async function leaveChart(page: Page, card?: string) {
  const { x, y } = (await drawingOf(page, card).boundingBox())!;
  await page.mouse.move(x + 5, y - 10);
}

// The labels of the drawing's axes, the values' and the dates'.
export function drawnLabels(page: Page, card?: string) {
  return drawingOf(page, card).locator('[data-testid="drawn-lines"] svg text').allTextContents();
}

// The colours of the drawn lines and markers.
export function drawnColours(page: Page, card?: string) {
  return drawingOf(page, card)
    .locator('[data-testid="drawn-lines"] svg path')
    .evaluateAll((paths) => paths.map((path) => getComputedStyle(path).stroke));
}

// The colour beside each line's name in the legend, and the card's own behind them.
async function legendColours(page: Page, card: string) {
  const region = page.getByRole('region', { name: card });
  const colours = await region
    .getByRole('listitem')
    .evaluateAll((items) =>
      items.map((item) => [
        item.textContent.trim(),
        getComputedStyle(item.querySelector('app-line-marker svg path')!).fill,
      ]),
    );
  const cardColour = await region.locator('rad-card').evaluate((element) => getComputedStyle(element).backgroundColor);
  return { colours: Object.fromEntries(colours) as Record<string, string>, cardColour };
}

// Task 109: the lines (all of the legend but the bars) are drawn in their colours of the legend, and those can be told
// apart, by a colour-blind user too.
export async function expectLineColours(page: Page, card: string, lines: string[], bars?: string) {
  const { colours, cardColour } = await legendColours(page, card);
  expect(Object.keys(colours)).toEqual(bars === undefined ? lines : [bars, ...lines]);
  const lineColours = Object.fromEntries(lines.map((line) => [line, colours[line]]));
  const drawn = await drawnColours(page, card);
  for (const [line, colour] of Object.entries(lineColours)) {
    expect(drawn, line).toContain(colour);
  }
  expectColoursApart(lineColours, cardColour);
}

// The dashed line of a trend, on a chart where nothing else is dashed.
export function drawnTrend(page: Page, card: string) {
  return drawingOf(page, card).locator('[data-testid="drawn-lines"] svg path[stroke-dasharray]');
}
