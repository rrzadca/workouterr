import { Component } from '@angular/core';
import { RouterLink } from '@angular/router';
import { TranslocoDirective } from '@jsverse/transloco';

// The privacy policy and the terms, linked by their titles: on the login page and in Settings, the two places
// everyone reaches, logged in or not (project scope, Non-functional requirements → Privacy). They open in the same
// tab; the legal page's own link goes back to the app.
@Component({
  imports: [RouterLink, TranslocoDirective],
  selector: 'app-legal-links',
  templateUrl: './legal-links.html',
})
export class LegalLinks {}
