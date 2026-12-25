import { Component, inject, signal } from '@angular/core';
import { Router } from '@angular/router';
import { TranslocoDirective } from '@jsverse/transloco';
import { RadButton } from '@rrzadca/radinf-ui/button';
import { RadIcon } from '@rrzadca/radinf-ui/icon';
import { PageFooter } from '../../layout/page-footer/page-footer';

// Where the guards send the app when the API can't be reached (or answers with a server error) before it knows who is
// logged in: "Try again" asks again.
@Component({
  imports: [PageFooter, RadButton, RadIcon, TranslocoDirective],
  selector: 'app-unreachable',
  templateUrl: './unreachable.html',
})
export class Unreachable {
  private readonly router = inject(Router);

  protected readonly retrying = signal(false);

  // Starts over from the home page: its guard asks the API again and goes on to the login page or home, or back here.
  protected async tryAgain() {
    this.retrying.set(true);
    try {
      await this.router.navigateByUrl('/');
    } finally {
      this.retrying.set(false);
    }
  }
}
