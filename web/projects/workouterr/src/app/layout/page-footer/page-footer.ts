import { Component, input } from '@angular/core';
import { RouterLink } from '@angular/router';
import { TranslocoDirective } from '@jsverse/transloco';

// The end of every page (project scope, Non-functional requirements → Footer): the privacy policy and the terms, by
// their titles, and the copyright line with the owner's name. The frames place it: the shell, `AuthLayout`, and the
// legal and unreachable pages; a page that scrolls in its own box places it itself (`ownFooter` in `app.routes.ts`).
// `mt-auto` takes it to the bottom of a page shorter than the screen, in a parent that is a flex column.
@Component({
  host: { class: 'mt-auto block shrink-0' },
  imports: [RouterLink, TranslocoDirective],
  selector: 'app-page-footer',
  templateUrl: './page-footer.html',
})
export class PageFooter {
  protected readonly year = new Date().getFullYear();
  // A name, the same in every language. Plain text until https://radinf.pl answers; then a link to it, in a new tab.
  protected readonly ownerName = 'radinf.pl';

  // For a page where leaving would lose something: a value being typed, a tick.
  readonly legalLinksInNewTab = input(false);
  // Undefined leaves the attribute out, and the router opens the page in this tab.
  protected legalLinkTarget() {
    return this.legalLinksInNewTab() ? '_blank' : undefined;
  }
}
