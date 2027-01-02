import { afterRenderEffect, type ElementRef, type Signal } from '@angular/core';

// Takes the user to one card of Settings, for a visit that is about that card: scrolls it to the top of the page's box and
// focuses its title (`tabindex="-1"`), so a screen reader starts there too. Once, as soon as the card is on the page. Called
// in the card's constructor.
export function showCard(title: Signal<ElementRef<HTMLElement> | undefined>, isVisitAbout: () => boolean) {
  let isShown = false;
  afterRenderEffect(() => {
    if (isShown || !isVisitAbout()) {
      return;
    }
    const element = title()?.nativeElement;
    if (element) {
      isShown = true;
      element.closest('rad-card')?.scrollIntoView({ block: 'start' });
      // The scroll above leaves the card's gap (`scroll-mt`), which the focus's own wouldn't.
      element.focus({ preventScroll: true });
    }
  });
}
