import { Component } from '@angular/core';
import { TranslocoDirective } from '@jsverse/transloco';

// The frame of the pages before login (log in, register): the navy brand panel beside a centred column for the page's
// own content.
@Component({
  imports: [TranslocoDirective],
  selector: 'app-auth-layout',
  templateUrl: './auth-layout.html',
})
export class AuthLayout {}
