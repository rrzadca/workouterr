import { Component, input } from '@angular/core';
import { TranslocoDirective } from '@jsverse/transloco';
import { PageFooter } from '../page-footer/page-footer';

// The frame of the pages before the app (login, password, email change, consent): the navy brand panel beside a centred
// column for the page's own content, with the footer under it.
@Component({
  imports: [PageFooter, TranslocoDirective],
  selector: 'app-auth-layout',
  templateUrl: './auth-layout.html',
})
export class AuthLayout {
  // The footer's, for a page where leaving would lose something.
  readonly legalLinksInNewTab = input(false);
}
