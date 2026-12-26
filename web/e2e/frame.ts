import type { Page } from '@playwright/test';

// What the pages after login are framed by (task 97): the top bar, the footer, and what scrolls between them. Found by how
// the page behaves, not by its elements' names, so a page framed another way fails instead of being skipped.

/** Scrolls all that scrolls on the page, the window too, to its start or its end, and measures the frame there. */
export function scrollAllTo(page: Page, end: 'start' | 'end') {
  return page.evaluate((end) => {
    const main = document.querySelector('main')!;
    const scrollers = [document.scrollingElement!, main, ...main.querySelectorAll('*')].filter(
      (element) =>
        element === document.scrollingElement || ['auto', 'scroll'].includes(getComputedStyle(element).overflowY),
    );
    for (const scroller of scrollers) {
      scroller.scrollTop = end === 'start' ? 0 : scroller.scrollHeight;
    }
    const edgesOf = (element: Element) => {
      const { top, bottom } = element.getBoundingClientRect();
      return { top, bottom };
    };
    const bar = document.querySelector('h1')!.parentElement!;
    const long = scrollers.filter((scroller) => scroller.scrollHeight > scroller.clientHeight);
    // Without those inside another one, such as the live session's exercise list in the page's own box.
    const outermost = long.filter((scroller) => !long.some((other) => other !== scroller && other.contains(scroller)));
    return {
      screenHeight: innerHeight,
      bar: edgesOf(bar),
      footer: edgesOf(document.querySelector('app-page-footer')!),
      scrolling: outermost.map((scroller) => {
        const content = [...scroller.children].map(edgesOf).filter(({ top, bottom }) => bottom > top);
        return {
          ...edgesOf(scroller),
          holdsBar: scroller.contains(bar),
          scrolledBy: scroller.scrollTop,
          contentTop: Math.min(...content.map(({ top }) => top)),
          contentBottom: Math.max(...content.map(({ bottom }) => bottom)),
        };
      }),
    };
  }, end);
}

/** How much wider than its place the page is, 0 when it fits: the most any box that scrolls, or the window, hides. */
export function hiddenWidth(page: Page) {
  return page.evaluate(() => {
    const main = document.querySelector('main')!;
    const scrollers = [main, ...main.querySelectorAll('*')].filter((element) =>
      ['auto', 'scroll'].includes(getComputedStyle(element).overflowX),
    );
    return Math.max(
      ...[document.documentElement, ...scrollers].map((element) => element.scrollWidth - element.clientWidth),
    );
  });
}
